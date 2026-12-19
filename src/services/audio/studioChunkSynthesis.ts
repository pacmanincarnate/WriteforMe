/**
 * @module services/audio/studioChunkSynthesis
 * Wave 2 of the Audio Drama Studio render: Drama-3 model registry probe and per-chunk
 * synthesis with silent/stale cache validation, solo Breeze dispatch, and per-turn
 * fallback stitching.
 */

import type { AudioDramaSettings } from '@/config';
import {
    RAIN_SENTENCE,
    computeRmsDb,
    getDeterministicVoiceSeed,
    isValidVoiceRefPath
} from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { studioCacheStore } from '@/services/storage';
import { enqueueAudioCppTask, liveAudioCppWaveState } from './audiocppQueue';
import { decodeWavBlobDirect, stitchAudioBlobsWithPause } from './codec';
import { synthesizeDrama3Segment } from './studioDrama3Synthesis';
import type {
    Drama3ModelProbeResult,
    StudioChunkSynthesisInput,
    SynthesizedChunkEntry
} from './studioRenderTypes';

export async function probeDrama3ModelRegistry(input: {
    bridgeUrl: string;
    audioCppUrl: string;
    signal: AbortSignal | null;
    effectiveSettings: Partial<AudioDramaSettings> & Record<string, unknown>;
    ensureDramaWaveActive: () => Promise<boolean>;
}): Promise<Drama3ModelProbeResult> {
    const { bridgeUrl, audioCppUrl, signal, effectiveSettings, ensureDramaWaveActive } = input;
    let isDrama3Available = false;
    let activeDramaModelId: string | null = null;
    await enqueueAudioCppTask(async () => {
        await ensureDramaWaveActive();
        try {
            const reqInit: RequestInit = { method: 'GET', ...(signal ? { signal } : {}) };
            const modelsRes = await fetchWithTimeout(`${bridgeUrl}/v1/models`, reqInit, 4000)
                .catch(() => fetchWithTimeout(`${audioCppUrl}/v1/models`, reqInit, 4000))
                .catch(() => null);
            if (modelsRes && modelsRes.ok) {
                const modelsJson = (await modelsRes.json().catch(() => null)) as {
                    data?: Array<{ id?: string; family?: string }>;
                } | null;
                const modelList = Array.isArray(modelsJson?.data)
                    ? modelsJson.data
                    : Array.isArray(modelsJson)
                      ? (modelsJson as Array<{ id?: string; family?: string }>)
                      : [];
                const targetDramaId = String(effectiveSettings.dramaModelId || 'drama-3');

                const matchedDrama =
                    modelList.find((m) => m?.id && m.id === targetDramaId) ||
                    modelList.find((m) => m?.id === 'drama-3') ||
                    modelList.find((m) => m?.id === 'fish-drama3') ||
                    modelList.find((m) => m?.family === 'fish_drama3') ||
                    modelList.find(
                        (m) => typeof m?.id === 'string' && m.id.toLowerCase().includes('drama')
                    );

                if (matchedDrama && matchedDrama.id) {
                    isDrama3Available = true;
                    activeDramaModelId = matchedDrama.id;
                    console.log(
                        `[Hybrid Studio] Drama-3 dialogue model verified in backend registry: "${activeDramaModelId}"`
                    );
                } else {
                    console.warn(
                        `[Hybrid Studio] Drama-3 model not found in backend registry (target: "${targetDramaId}"). Available models:`,
                        modelList.map((m) => m?.id)
                    );
                }
            } else {
                console.warn(
                    `[Hybrid Studio] Could not probe backend model registry at ${bridgeUrl} or ${audioCppUrl}`
                );
            }
        } catch (probeErr) {
            console.warn('[Hybrid Studio] Model registry probe exception:', probeErr);
        }
    }, bridgeUrl);
    return { isDrama3Available, activeDramaModelId };
}

export async function synthesizeStudioChunk(
    input: StudioChunkSynthesisInput
): Promise<SynthesizedChunkEntry> {
    const {
        ch,
        chunkIndex: i,
        totalChunks,
        story,
        effectiveSettings,
        bridgeUrl,
        audioCppUrl,
        signal,
        bypassCache,
        isDrama3Available,
        activeDramaModelId,
        anchorsMap,
        uniqueSpeakers,
        onProgress,
        ensureBreezeWaveActive,
        ensureDramaWaveActive
    } = input;
    if (signal?.aborted) throw new Error('Aborted');
    const pct = 30 + Math.round((i / totalChunks) * 40);
    const chunkSpeaker =
        Array.isArray(ch.speakers) && ch.speakers.length > 0
            ? ch.speakers.join(', ')
            : String(ch.turns?.[0]?.speaker || 'Narrator');
    if (onProgress) {
        onProgress({
            wave: 2,
            step: 'chunk_synthesis',
            done: pct,
            total: 100,
            chunkCurrent: i + 1,
            chunkTotal: totalChunks,
            speaker: chunkSpeaker,
            message: `Synthesizing chunk ${i + 1}/${totalChunks}...`
        });
    }

    const isSolo =
        (ch.engine as string) === 'breeze_solo' ||
        (ch.type as string) === 'breeze_solo' ||
        !ch.turns ||
        ch.turns.length === 0;
    const cachedRender =
        bypassCache || !ch.id ? null : await studioCacheStore.getRender(ch.id);

    let isSilentCache = false;
    if (cachedRender && cachedRender.audioBlob) {
        if (cachedRender.engine === 'silence_fallback') {
            isSilentCache = true;
        } else {
            try {
                const decCheck = await decodeWavBlobDirect(cachedRender.audioBlob);
                const rmsCheck = computeRmsDb(decCheck?.samples);
                if (!decCheck?.samples || decCheck.samples.length === 0 || rmsCheck <= -55.0) {
                    isSilentCache = true;
                }
            } catch {
                isSilentCache = true;
            }
        }
    }

    const isStaleFallback =
        !isSolo &&
        isDrama3Available &&
        cachedRender &&
        (cachedRender.engine === 'breeze_solo' ||
            cachedRender.engine === 'moss_multi' ||
            !cachedRender.engine);
    if (cachedRender && cachedRender.audioBlob && !isStaleFallback && !isSilentCache) {
        console.log(
            `[Hybrid Studio] Using cached render for Chunk ${i + 1}/${totalChunks} (${
                ch.id
            }, engine: "${String(cachedRender.engine || 'unknown')}")`
        );
        return {
            chunk: ch,
            blob: cachedRender.audioBlob,
            transcript: cachedRender.transcript || null
        };
    }
    if (isSilentCache) {
        console.log(
            `[Hybrid Studio] Chunk ${i + 1}/${
                totalChunks
            } cached render is silent (from a prior failed run) — re-synthesizing...`
        );
    } else if (isStaleFallback) {
        console.log(
            `[Hybrid Studio] Chunk ${i + 1}/${
                totalChunks
            } has stale fallback cache — re-synthesizing with active Drama-3 engine ("${activeDramaModelId}").`
        );
    }
    let synthBlob: Blob | null = null;
    let actualRenderedEngine: string | null = null;
    const modelId =
        typeof effectiveSettings.breezeModelId === 'string' &&
        effectiveSettings.breezeModelId &&
        effectiveSettings.breezeModelId !== 'breeze_director'
            ? effectiveSettings.breezeModelId
            : 'breeze-tts';
    await enqueueAudioCppTask(async () => {
        if (signal?.aborted) throw new Error('Aborted');
        if (isSolo) {
            await ensureBreezeWaveActive();
            const primarySpk = String(
                ch.turns?.[0]?.speakerKey || ch.turns?.[0]?.speaker || 'NARRATOR'
            );
            const anchor = anchorsMap.get(primarySpk + '_master') || anchorsMap.get(primarySpk);
            const soloText = (ch.turns || [])
                .map((t) => String(t.breezeText || t.spokenText || t.cleanText || t.text || ''))
                .join(' ')
                .trim();
            const isRefValid = isValidVoiceRefPath(anchor?.refPath);

            const firstTurnDirs = ch.turns?.[0]?.actingDirections as string[] | undefined;
            const firstTurnDir = ch.turns?.[0]?.direction as string | undefined;
            const soloStyle =
                Array.isArray(firstTurnDirs) && firstTurnDirs.length > 0
                    ? `Speaking style: ${firstTurnDirs.join(', ')}.`
                    : firstTurnDir
                      ? `Speaking style: ${firstTurnDir}.`
                      : 'Speak clearly and naturally.';

            const soloPayload = {
                model: modelId,
                task: isRefValid ? 'clone' : 'tts',
                input: soloText,
                ...(isRefValid && anchor
                    ? {
                          voice_ref: anchor.refPath,
                          reference_text: anchor.referenceText || RAIN_SENTENCE
                      }
                    : {}),
                instruct: soloStyle,
                temperature: 0.35,
                seed: getDeterministicVoiceSeed(primarySpk, story) || ch.baseSeed || 42,
                response_format: 'wav'
            };

            console.log(
                `[Hybrid Studio] Dispatching Solo Chunk ${i + 1}/${
                    totalChunks
                } to Breeze 2 (${modelId}) | Speaker: "${primarySpk}" | Temp: 0.35`
            );
            try {
                const postInit: RequestInit = {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(soloPayload),
                    ...(signal ? { signal } : {})
                };
                let res = await fetchWithTimeout(
                    bridgeUrl + '/v1/audio/speech',
                    postInit,
                    60000
                ).catch(() => null);
                if (!res || !res.ok) {
                    if (!res || res.status === 502 || res.status === 503) {
                        liveAudioCppWaveState.activeWave = 0;
                    }
                    res = await fetchWithTimeout(
                        audioCppUrl + '/v1/audio/speech',
                        postInit,
                        60000
                    ).catch(() => null);
                }
                if (res && res.ok) {
                    synthBlob = await res.blob();
                    actualRenderedEngine = 'breeze_solo';
                }
            } catch {
                // Ignore solo error and allow fallback silence generation
            }
        } else {
            if (isDrama3Available) {
                const d3Result = await synthesizeDrama3Segment({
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
                });
                if (d3Result) {
                    synthBlob = d3Result.blob;
                    actualRenderedEngine = d3Result.engine;
                }
            }
            if (!synthBlob) {
                if (isDrama3Available) {
                    console.warn(
                        `[Hybrid Studio] Drama-3 synthesis yielded no audio for Segment ${
                            i + 1
                        }/${
                            totalChunks
                        }; engaging seamless fallback to Breeze 2 per-turn dialogue synthesis.`
                    );
                }
                await ensureBreezeWaveActive();
                try {
                    const turnBlobs: Blob[] = [];
                    for (const turn of ch.turns || []) {
                        const spk = String(turn.speakerKey || turn.speaker || 'NARRATOR');
                        const anchor = anchorsMap.get(spk + '_master') || anchorsMap.get(spk);
                        const turnText = String(
                            turn.breezeText || turn.spokenText || turn.cleanText || turn.text || ''
                        );
                        const isRefValid = isValidVoiceRefPath(anchor?.refPath);

                        const turnDirs = turn.actingDirections as string[] | undefined;
                        const turnDir = turn.direction as string | undefined;
                        const turnStyle =
                            Array.isArray(turnDirs) && turnDirs.length > 0
                                ? `Speaking style: ${turnDirs.join(', ')}.`
                                : turnDir
                                  ? `Speaking style: ${turnDir}.`
                                  : 'Speak clearly and naturally.';

                        const turnPayload = {
                            model: modelId,
                            task: isRefValid ? 'clone' : 'tts',
                            input: turnText,
                            ...(isRefValid && anchor
                                ? {
                                      voice_ref: anchor.refPath,
                                      reference_text: anchor.referenceText || RAIN_SENTENCE
                                  }
                                : {}),
                            instruct: turnStyle,
                            temperature: 0.35,
                            seed: getDeterministicVoiceSeed(spk, story) || ch.baseSeed || 42,
                            response_format: 'wav'
                        };
                        const turnPost: RequestInit = {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(turnPayload),
                            ...(signal ? { signal } : {})
                        };
                        let tRes = await fetchWithTimeout(
                            bridgeUrl + '/v1/audio/speech',
                            turnPost,
                            45000
                        ).catch(() => null);
                        if (!tRes || !tRes.ok) {
                            if (!tRes || tRes.status === 502 || tRes.status === 503) {
                                liveAudioCppWaveState.activeWave = 0;
                            }
                            tRes = await fetchWithTimeout(
                                audioCppUrl + '/v1/audio/speech',
                                turnPost,
                                45000
                            ).catch(() => null);
                        }
                        if (tRes && tRes.ok) {
                            turnBlobs.push(await tRes.blob());
                        }
                    }

                    if (turnBlobs.length === 1) {
                        synthBlob = turnBlobs[0];
                        actualRenderedEngine = 'breeze_solo';
                    } else if (turnBlobs.length > 1) {
                        synthBlob = await stitchAudioBlobsWithPause(turnBlobs, 0.15, null);
                        if (synthBlob) actualRenderedEngine = 'breeze_solo';
                    }
                } catch {
                    // Fall through to silence placeholder below
                }
            }
        }
    });

    if (synthBlob && actualRenderedEngine) {
        if (!bypassCache && ch.id) {
            await studioCacheStore.putRender(ch.id, {
                audioBlob: synthBlob,
                transcript: null,
                engine: actualRenderedEngine,
                textHash: ch.textHash,
                seqIdx: ch.seqIdx,
                sceneIdx: ch.sceneIdx
            });
        }
    } else if (!synthBlob) {
        // A silence placeholder here used to master into a scene of room tone that was
        // stored and exported as if it were finished. Chunks rendered so far stay cached.
        throw new Error(
            `The voice backend returned no audio for segment ${i + 1} of ${totalChunks}.`
        );
    }
    return { chunk: ch, blob: synthBlob, transcript: null };
}
