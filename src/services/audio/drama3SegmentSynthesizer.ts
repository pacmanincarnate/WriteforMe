/**
 * @module services/audio/drama3SegmentSynthesizer
 * Live Reader multi-character Drama-3 segment synthesis: reuses Wave 1 cached Master
 * Voices, probes the active drama model, dispatches segment payloads with retry and
 * recalibration, masters the result, and falls back to per-turn Breeze 2.
 */

import {
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    DEFAULT_SERVICE_URLS,
    migrateAudioDramaSettings,
    type AudioDramaSettings
} from '@/config';
import {
    applyHighPass75Hz,
    applyRaisedCosineFades,
    computeRmsDb,
    computeSpeakersVoiceSignatureHash,
    encodeFloat32PcmToWavBlob,
    getLiveStoryForAudio,
    levelSamplesToLufs
} from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { studioCacheStore } from '@/services/storage';
import { activateAudioCppWave, enqueueAudioCppTask, liveAudioCppWaveState } from './audiocppQueue';
import { decodeAudioBlobToSamples, decodeWavBlobDirect, encodeFloat32PcmToMp3Blob } from './codec';
import { synthesizeBreeze2FallbackTurns } from './drama3BreezeFallback';
import { logDrama3RequestDispatch } from './drama3RequestLog';
import { logAudioStageError } from './logger';
import {
    buildDrama3Payload,
    ensureSpeakerMasterVoice,
    resolveSpeakersMasterMap,
    toDrama3HttpBody
} from './masterVoices';
import type { SynthesizeDrama3SegmentParams } from './synthesizerTypes';
export function hashLiveSegmentSig(str: string): string {
    let h = 2166136261;
    const s = String(str || '');
    for (let k = 0; k < s.length; k++) {
        h ^= s.charCodeAt(k);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

/**
 * Synthesizes a 1-to-2 minute multi-character Drama-3 scene segment for Live Reader playback,
 * reusing Wave 1 cached Master Voices when available and falling back to per-turn Breeze 2.
 */
export async function synthesizeDrama3SegmentChunk({
    chunk,
    chunkIndex = 0,
    totalChunks = 1,
    story,
    settings,
    signal = null
}: SynthesizeDrama3SegmentParams): Promise<string> {
    const startTime = performance.now();
    const effectiveSettings = migrateAudioDramaSettings(
        settings || DEFAULT_AUDIO_DRAMA_SETTINGS
    ) as Partial<AudioDramaSettings> & Record<string, unknown>;
    let bridgeUrl = String(
        effectiveSettings.studioBridgeUrl || DEFAULT_SERVICE_URLS.audioStudioBridge
    ).trim();
    if (!/^https?:\/\//i.test(bridgeUrl)) bridgeUrl = 'http://' + bridgeUrl;
    bridgeUrl = bridgeUrl.replace(/\/+$/, '');

    let audioCppUrl = String(
        effectiveSettings.audioCppUrl || DEFAULT_SERVICE_URLS.audioCpp
    ).trim();
    if (!/^https?:\/\//i.test(audioCppUrl)) audioCppUrl = 'http://' + audioCppUrl;
    audioCppUrl = audioCppUrl.replace(/\/+$/, '');

    const storyId = String(story?.id || story?.title || 'story').replace(/[^a-zA-Z0-9_-]/g, '_');
    const turns = Array.isArray(chunk?.turns) ? chunk.turns : [];
    const uniqueSpeakersForSig = Array.from(
        new Set(turns.map((t) => String(t.speakerKey || t.speaker || 'Narrator')))
    ).filter(Boolean);
    const liveStoryForSig = getLiveStoryForAudio(story);
    const voiceSig = computeSpeakersVoiceSignatureHash(
        uniqueSpeakersForSig,
        liveStoryForSig,
        effectiveSettings
    );
    const sig =
        turns
            .map(
                (t) =>
                    `${String(t.speakerKey || t.speaker || 'Narrator')}:${String(
                        t.drama3Text || t.spokenText || t.cleanText || ''
                    )}`
            )
            .join('|') + `||voices:${voiceSig}`;
    const cacheId = `${storyId}_live_${chunk?.chunkId || chunkIndex}_w${
        chunk?.wordCount || 0
    }_h${hashLiveSegmentSig(sig)}`;

    if (!effectiveSettings.bypassCache && !effectiveSettings.forceRerender) {
        try {
            const cached = await studioCacheStore.getRender(cacheId);
            if (cached && cached.audioBlob && cached.engine === 'drama3_multi') {
                const dec = await decodeAudioBlobToSamples(cached.audioBlob).catch(() => null);
                if (dec && dec.samples && dec.samples.length > 0 && computeRmsDb(dec.samples) > -55.0) {
                    console.log(
                        `[Audio Drama Live] Reusing cached Drama-3 Segment ${
                            chunkIndex + 1
                        }/${totalChunks} (${cacheId}).`
                    );
                    return URL.createObjectURL(cached.audioBlob);
                }
            }
        } catch {
            // Fall through to live synthesis on cache read failure
        }
    }

    const uniqueSpeakers = Array.from(
        new Set(turns.map((t) => String(t.speakerKey || t.speaker || 'Narrator')))
    ).filter(Boolean);
    const breezeModelId =
        typeof effectiveSettings.breezeModelId === 'string' &&
        effectiveSettings.breezeModelId &&
        effectiveSettings.breezeModelId !== 'breeze_director'
            ? effectiveSettings.breezeModelId
            : 'breeze-tts';

    return enqueueAudioCppTask(async () => {
        if (signal?.aborted) {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            throw abortErr;
        }

        const activateBridgeWave = (waveNum: number, timeoutMs = 60000): Promise<boolean> =>
            activateAudioCppWave(bridgeUrl, waveNum, signal, timeoutMs, effectiveSettings);

        const { anchorsMap } = await resolveSpeakersMasterMap(
            uniqueSpeakers,
            story,
            effectiveSettings,
            bridgeUrl,
            signal,
            () => activateBridgeWave(1, 30000)
        );

        await activateBridgeWave(2, 60000);
        let activeDramaId = liveAudioCppWaveState.dramaModelId;
        const probeFresh = Date.now() - liveAudioCppWaveState.checkedAt > 15000;
        if (!activeDramaId || probeFresh) {
            activeDramaId = null;
            const probeInit: RequestInit = { method: 'GET', ...(signal ? { signal } : {}) };
            const mRes = await fetchWithTimeout(`${bridgeUrl}/v1/models`, probeInit, 4000)
                .catch(() => fetchWithTimeout(`${audioCppUrl}/v1/models`, probeInit, 4000))
                .catch(() => null);
            if (mRes && mRes.ok) {
                const mJson = (await mRes.json().catch(() => null)) as {
                    data?: Array<{ id?: string; family?: string }>;
                } | null;
                const list = Array.isArray(mJson?.data)
                    ? mJson.data
                    : Array.isArray(mJson)
                      ? (mJson as Array<{ id?: string; family?: string }>)
                      : [];
                const targetId = String(effectiveSettings.dramaModelId || 'drama-3');
                const match =
                    list.find((m) => m?.id === targetId) ||
                    list.find((m) => m?.id === 'drama-3') ||
                    list.find((m) => m?.id === 'fish-drama3') ||
                    list.find((m) => m?.family === 'fish_drama3') ||
                    list.find(
                        (m) => typeof m?.id === 'string' && m.id.toLowerCase().includes('drama')
                    );
                if (match && match.id) activeDramaId = match.id;
            }
            liveAudioCppWaveState.dramaModelId = activeDramaId;
            liveAudioCppWaveState.checkedAt = Date.now();
        }

        let rawDramaBlob: Blob | null = null;
        let lastErr: Error | null = null;

        if (activeDramaId) {
            for (let attempt = 0; attempt < 2; attempt++) {
                const dramaPayload = buildDrama3Payload(
                    chunk,
                    anchorsMap,
                    effectiveSettings,
                    attempt,
                    activeDramaId
                );
                if (
                    dramaPayload.speaker_slots.length > 1 &&
                    dramaPayload.references_meta.length === 0
                ) {
                    lastErr = new Error(
                        `Missing valid voice references for [${(
                            dramaPayload.missing_ref_speakers || []
                        ).join(', ')}]`
                    );
                    logAudioStageError(
                        'drama3_request',
                        `Drama-3 Skipped: Live Segment ${chunkIndex + 1}/${totalChunks} missing voice reference(s)`,
                        lastErr,
                        {
                            chunkIndex: chunkIndex + 1,
                            totalChunks,
                            chunkId: chunk.chunkId || null,
                            speakerSlots: dramaPayload.speaker_slots,
                            missingRefSpeakers: dramaPayload.missing_ref_speakers
                        }
                    );
                    console.warn(
                        `[Audio Drama Live] Segment ${chunkIndex + 1}/${totalChunks} has ${
                            dramaPayload.speaker_slots.length
                        } speakers but lacks valid voice references; skipping single-voice Drama-3 tts and falling back to per-turn Breeze 2 synthesis.`
                    );
                    break;
                }
                const wireBody = toDrama3HttpBody(dramaPayload);
                logDrama3RequestDispatch({
                    source: 'live_reader',
                    route: 'bridge',
                    endpoint: `${bridgeUrl}/v1/audio/speech`,
                    chunk,
                    chunkIndex,
                    totalChunks,
                    attempt: attempt + 1,
                    dramaPayload,
                    wireBody: wireBody as Record<string, unknown>,
                    anchorsMap
                });
                console.log(
                    `[Audio Drama Live] Dispatching Segment ${chunkIndex + 1}/${totalChunks} to Drama-3 [${dramaPayload.model}] | ` +
                        `~${chunk.estimatedDurationSec || 60}s (${chunk.wordCount} words, ${turns.length} turns, split=${
                            chunk.splitReason || 'auto'
                        }) | Speakers (${dramaPayload.speaker_slots.length}): ${dramaPayload.speaker_slots.join(
                            ', '
                        )} | max_tokens=${dramaPayload.max_tokens}, attempt=${attempt + 1}`
                );
                try {
                    const postInit: RequestInit = {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(wireBody),
                        ...(signal ? { signal } : {})
                    };
                    let res = await fetchWithTimeout(
                        `${bridgeUrl}/v1/audio/speech`,
                        postInit,
                        600000
                    ).catch(() => null);

                    if (!res || res.status === 502 || res.status === 404) {
                        if (!res || res.status === 502) liveAudioCppWaveState.activeWave = 0;
                        logDrama3RequestDispatch({
                            source: 'live_reader',
                            route: 'direct_audiocpp',
                            endpoint: `${audioCppUrl}/v1/audio/speech`,
                            chunk,
                            chunkIndex,
                            totalChunks,
                            attempt: attempt + 1,
                            dramaPayload,
                            wireBody: wireBody as Record<string, unknown>,
                            anchorsMap
                        });
                        res = await fetchWithTimeout(
                            `${audioCppUrl}/v1/audio/speech`,
                            postInit,
                            600000
                        ).catch(() => null);
                    }

                    if (res && res.ok) {
                        rawDramaBlob = await res.blob();
                        break;
                    } else if (res) {
                        const errTxt = await res.text().catch(() => '');
                        lastErr = new Error(`Drama-3 HTTP ${res.status}: ${errTxt || res.statusText}`);
                        if (
                            res.status === 400 &&
                            /context_length|max_tokens/i.test(errTxt) &&
                            attempt === 0
                        ) {
                            console.warn(
                                `[Audio Drama Live] Retrying Segment ${chunkIndex + 1}/${totalChunks} with tighter max_tokens cap for server context window...`
                            );
                            continue;
                        }
                        if (
                            res.status >= 500 &&
                            /could not open WAV input/i.test(errTxt) &&
                            attempt === 0
                        ) {
                            console.warn(
                                `[Audio Drama Live] Missing reference WAV on disk for Segment ${
                                    chunkIndex + 1
                                }/${totalChunks}; checking & recalibrating missing speaker(s) in Wave 1...`
                            );
                            const liveStoryNow = getLiveStoryForAudio(story);
                            const segSpeakers = dramaPayload.speaker_slots || uniqueSpeakers;
                            const missingSegSpeakers: string[] = [];
                            for (const segSpk of segSpeakers) {
                                const curRec = (anchorsMap.get(segSpk) ||
                                    anchorsMap.get(segSpk + '_master')) as
                                    | { uploadKey?: string }
                                    | undefined;
                                let okOnDisk = false;
                                if (
                                    curRec?.uploadKey &&
                                    !(errTxt && errTxt.includes(curRec.uploadKey))
                                ) {
                                    const hRes = await fetchWithTimeout(
                                        `${bridgeUrl}/voices/${encodeURIComponent(
                                            curRec.uploadKey
                                        )}`,
                                        { method: 'HEAD', ...(signal ? { signal } : {}) },
                                        2000
                                    ).catch(() => null);
                                    okOnDisk = Boolean(hRes && hRes.ok);
                                }
                                if (!okOnDisk) missingSegSpeakers.push(segSpk);
                            }
                            if (missingSegSpeakers.length > 0) {
                                await activateBridgeWave(1, 30000);
                                for (const segSpk of missingSegSpeakers) {
                                    try {
                                        const rec = await ensureSpeakerMasterVoice(
                                            segSpk,
                                            liveStoryNow,
                                            { ...effectiveSettings, forceRecalibrate: true },
                                            bridgeUrl,
                                            signal
                                        );
                                        const lowerSpk = String(segSpk).trim().toLowerCase();
                                        anchorsMap.set(segSpk + '_master', rec);
                                        anchorsMap.set(segSpk, rec);
                                        if (lowerSpk) {
                                            anchorsMap.set(lowerSpk + '_master', rec);
                                            anchorsMap.set(lowerSpk, rec);
                                        }
                                    } catch {
                                        // Continue calibrating other missing speakers
                                    }
                                }
                                await activateBridgeWave(2, 60000);
                                continue;
                            }
                        }
                    } else {
                        lastErr = new Error(
                            `Could not reach Audio Studio Bridge (${bridgeUrl}) or Audio.cpp (${audioCppUrl}).`
                        );
                    }
                } catch (reqErr) {
                    if (
                        signal?.aborted ||
                        (reqErr instanceof Error && reqErr.name === 'AbortError')
                    ) {
                        throw reqErr;
                    }
                    lastErr = reqErr instanceof Error ? reqErr : new Error(String(reqErr));
                }
                break;
            }
        }

        if (rawDramaBlob) {
            const decoded = await decodeWavBlobDirect(rawDramaBlob);
            if (
                decoded &&
                decoded.samples &&
                decoded.samples.length > 0 &&
                computeRmsDb(decoded.samples) > -55.0
            ) {
                applyHighPass75Hz(decoded.samples, decoded.sampleRate);
                applyRaisedCosineFades(decoded.samples, decoded.sampleRate, 15);
                levelSamplesToLufs(decoded.samples, decoded.sampleRate, -18.0, -1.5);
                let masteredBlob: Blob;
                try {
                    masteredBlob = await encodeFloat32PcmToMp3Blob(
                        decoded.samples,
                        decoded.sampleRate,
                        128
                    );
                } catch {
                    masteredBlob = encodeFloat32PcmToWavBlob(decoded.samples, decoded.sampleRate);
                }
                try {
                    await studioCacheStore.putRender(cacheId, {
                        audioBlob: masteredBlob,
                        transcript: null,
                        engine: 'drama3_multi',
                        textHash: hashLiveSegmentSig(sig)
                    });
                } catch {
                    // Cache write failures are non-fatal for live playback
                }
                const elapsedSec = Math.max(0.05, (performance.now() - startTime) / 1000);
                const actualDurNum = decoded.samples.length / (decoded.sampleRate || 44100);
                const actualDur = actualDurNum.toFixed(1);
                const segRtX = (actualDurNum / elapsedSec).toFixed(2);
                const fmtLabel = masteredBlob.type === 'audio/mpeg' ? 'MP3' : 'WAV';
                console.log(
                    `[Audio Drama Live] Completed Drama-3 Segment ${
                        chunkIndex + 1
                    }/${totalChunks} (${actualDur}s audio, ${(masteredBlob.size / 1024).toFixed(
                        1
                    )} KB ${fmtLabel}) in ${elapsedSec.toFixed(1)}s (${segRtX}x realtime).`
                );
                return URL.createObjectURL(masteredBlob);
            }
            lastErr = new Error('Drama-3 returned silent or empty WAV output.');
        }

        console.warn(
            `[Audio Drama Live] Drama-3 unavailable for Segment ${
                chunkIndex + 1
            }/${totalChunks} (${
                lastErr?.message || 'no model'
            }); attempting Breeze 2 Wave 1 fallback...`
        );
        const fallbackUrl = await synthesizeBreeze2FallbackTurns({
            turns,
            anchorsMap,
            bridgeUrl,
            audioCppUrl,
            breezeModelId,
            story,
            signal,
            activateBridgeWave,
            chunk
        });
        if (fallbackUrl) return fallbackUrl;

        throw (
            lastErr ||
            new Error('Could not reach Audio.cpp Hybrid Studio for Drama-3 or Breeze 2 synthesis.')
        );
    }, bridgeUrl);
}
