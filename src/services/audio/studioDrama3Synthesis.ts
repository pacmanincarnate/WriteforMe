/**
 * @module services/audio/studioDrama3Synthesis
 * Drama-3 multi-voice segment synthesis for the Audio Drama Studio: attempt cycle with
 * context-window retry, direct-daemon retry, and missing-reference recalibration.
 */

import { getLiveStoryForAudio } from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { liveAudioCppWaveState } from './audiocppQueue';
import { logDrama3RequestDispatch } from './drama3RequestLog';
import { logAudioStageError } from './logger';
import { buildDrama3Payload, ensureSpeakerMasterVoice, toDrama3HttpBody } from './masterVoices';
import type { Drama3SegmentResult, StudioDrama3SegmentInput } from './studioRenderTypes';

export async function synthesizeDrama3Segment(
    input: StudioDrama3SegmentInput
): Promise<Drama3SegmentResult | null> {
    const {
        ch,
        chunkIndex: i,
        totalChunks,
        story,
        effectiveSettings,
        bridgeUrl,
        audioCppUrl,
        signal,
        anchorsMap,
        uniqueSpeakers,
        activeDramaModelId,
        ensureBreezeWaveActive,
        ensureDramaWaveActive
    } = input;

    let synthBlob: Blob | null = null;
    let actualRenderedEngine: string | null = null;
    await ensureDramaWaveActive();
    for (let attempt = 0; attempt < 2; attempt++) {
        const dramaPayload = buildDrama3Payload(
            ch,
            anchorsMap,
            effectiveSettings,
            attempt,
            activeDramaModelId
        );
        if (
            dramaPayload.speaker_slots.length > 1 &&
            dramaPayload.references_meta.length === 0
        ) {
            logAudioStageError(
                'drama3_request',
                `Drama-3 Skipped: Segment ${i + 1}/${totalChunks} missing voice reference(s)`,
                new Error(
                    `Missing valid voice references for [${(
                        dramaPayload.missing_ref_speakers || []
                    ).join(', ')}]`
                ),
                {
                    chunkIndex: i + 1,
                    totalChunks: totalChunks,
                    chunkId: ch.id || ch.chunkId || null,
                    speakerSlots: dramaPayload.speaker_slots,
                    missingRefSpeakers: dramaPayload.missing_ref_speakers
                }
            );
            console.warn(
                `[Hybrid Studio] Segment ${i + 1}/${totalChunks} has ${
                    dramaPayload.speaker_slots.length
                } speakers but lacks valid voice references for [${(
                    dramaPayload.missing_ref_speakers || []
                ).join(
                    ', '
                )}]; skipping single-voice Drama-3 tts and falling back to per-turn Breeze 2 synthesis.`
            );
            break;
        }
        const wireBody = toDrama3HttpBody(dramaPayload);
        const segDispatchTime = performance.now();
        logDrama3RequestDispatch({
            source: 'studio_render',
            route: 'bridge',
            endpoint: `${bridgeUrl}/v1/audio/speech`,
            chunk: ch,
            chunkIndex: i,
            totalChunks: totalChunks,
            attempt: attempt + 1,
            dramaPayload,
            wireBody: wireBody as Record<string, unknown>,
            anchorsMap
        });
        console.log(
            `[Hybrid Studio] Dispatching Segment ${i + 1}/${totalChunks} (~${
                ch.estimatedDurationSec || 60
            }s, ${ch.wordCount} words, split=${
                ch.splitReason || 'auto'
            }) to Drama-3 (${dramaPayload.model}) | Speakers: ${
                dramaPayload.speaker_slots.length
            } | max_tokens=${dramaPayload.max_tokens}, Temp=${
                dramaPayload.temperature
            }, attempt=${attempt + 1}`
        );
        try {
            const postInit: RequestInit = {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(wireBody),
                ...(signal ? { signal } : {})
            };
            let res = await fetchWithTimeout(
                bridgeUrl + '/v1/audio/speech',
                postInit,
                900000
            ).catch(() => null);

            const shouldRetryDirect =
                !res || res.status === 502 || res.status === 404;
            if (shouldRetryDirect) {
                if (!res || res.status === 502) liveAudioCppWaveState.activeWave = 0;
                if (res) {
                    const errTxt = await res.text().catch(() => '');
                    console.warn(
                        `[Hybrid Studio] Bridge Drama-3 request returned status ${res.status}: ${errTxt}. Retrying directly on Audio.cpp daemon (${audioCppUrl})...`
                    );
                } else {
                    console.warn(
                        `[Hybrid Studio] Bridge unreachable at ${bridgeUrl}. Retrying directly on Audio.cpp daemon (${audioCppUrl})...`
                    );
                }
                logDrama3RequestDispatch({
                    source: 'studio_render',
                    route: 'direct_audiocpp',
                    endpoint: `${audioCppUrl}/v1/audio/speech`,
                    chunk: ch,
                    chunkIndex: i,
                    totalChunks: totalChunks,
                    attempt: attempt + 1,
                    dramaPayload,
                    wireBody: wireBody as Record<string, unknown>,
                    anchorsMap
                });
                res = await fetchWithTimeout(
                    audioCppUrl + '/v1/audio/speech',
                    postInit,
                    900000
                ).catch(() => null);
            }

            if (res && res.ok) {
                synthBlob = await res.blob();
                actualRenderedEngine = 'drama3_multi';
                const segWallSec = Math.max(
                    0.05,
                    (performance.now() - segDispatchTime) / 1000
                );
                let segAudioSec = Number(
                    res.headers?.get('X-Audio-Duration-Seconds') || 0
                );
                if (!(segAudioSec > 0) && synthBlob.size > 44) {
                    segAudioSec = (synthBlob.size - 44) / 88200;
                }
                const segRtX =
                    segAudioSec > 0 ? (segAudioSec / segWallSec).toFixed(2) : null;
                console.log(
                    `[Hybrid Studio] Drama-3 Segment ${i + 1}/${
                        totalChunks
                    } synthesized (${
                        segAudioSec > 0 ? segAudioSec.toFixed(1) + 's audio in ' : ''
                    }${segWallSec.toFixed(1)}s${
                        segRtX ? ` -> ${segRtX}x realtime` : ''
                    }, ${synthBlob.size} bytes).`
                );
                break;
            } else if (res) {
                const errTxt = await res.text().catch(() => '');
                console.warn(
                    `[Hybrid Studio] Drama-3 request returned status ${res.status}: ${errTxt}`
                );
                if (
                    res.status === 400 &&
                    /context_length|max_tokens/i.test(errTxt) &&
                    attempt === 0
                ) {
                    console.warn(
                        `[Hybrid Studio] Retrying Segment ${i + 1}/${
                            totalChunks
                        } with tighter max_tokens cap for server context window...`
                    );
                    continue;
                }
                if (
                    res.status >= 500 &&
                    /could not open WAV input/i.test(errTxt) &&
                    attempt === 0
                ) {
                    console.warn(
                        `[Hybrid Studio] Missing reference WAV on disk for Segment ${
                            i + 1
                        }/${
                            totalChunks
                        }; checking & recalibrating missing speaker(s) in Wave 1...`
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
                                {
                                    method: 'HEAD',
                                    ...(signal ? { signal } : {})
                                },
                                2000
                            ).catch(() => null);
                            okOnDisk = Boolean(hRes && hRes.ok);
                        }
                        if (!okOnDisk) missingSegSpeakers.push(segSpk);
                    }
                    if (missingSegSpeakers.length > 0) {
                        await ensureBreezeWaveActive();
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
                        await ensureDramaWaveActive();
                        continue;
                    }
                }
            }
        } catch (dramaErr) {
            console.warn(
                `[Hybrid Studio] Drama-3 Segment ${i + 1} synthesis exception:`,
                dramaErr
            );
        }
        break;
    }
    return synthBlob && actualRenderedEngine
        ? { blob: synthBlob, engine: actualRenderedEngine }
        : null;
}
