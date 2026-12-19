/**
 * @module hooks/ttsPlaybackEngine
 * Per-chunk TTS synthesis engine extracted from useTtsPlayback: provider
 * fallback chain and audio request lifecycle.
 */

import { getHumanReadableTtsError } from '@/domain/audio';
import { synthesizeAudioDramaChunk } from '@/services/audio';
import {
    type GetOrCreateTtsWorkerFn,
    type RequestChunkAudioFn,
    type StartTtsWatchdogFn,
    type TtsPlaybackSharedState,
    type TtsResolvedSourceMeta,
    type UpdateAwaitedChunkTelemetryFn
} from './ttsPlaybackTypes';
import type { SharedTtsQueueItem } from './useVoiceManagement';

export const createRequestChunkAudio = (
    shared: TtsPlaybackSharedState,
    siblings: {
        startTtsWatchdog: StartTtsWatchdogFn;
        getOrCreateTtsWorker: GetOrCreateTtsWorkerFn;
        updateAwaitedChunkTelemetry: UpdateAwaitedChunkTelemetryFn;
    }
): RequestChunkAudioFn => {
    const {
        audioDramaSettings, audioDramaSettingsRef, clearTtsWatchdog, getLlmKeysRef,
        isAudioDramaModeActiveRef, playAudioChunkFnRef, readerSettingsRef, sessionTtsTierCapRef,
        setTtsError, setTtsQueueAndRef, setTtsResolvedSource, setTtsStatusAndRef,
        showToastRef, speakChunkWithSpeechSynthesisFnRef, story, storyRef,
        ttsAbortControllersRef, ttsAutoPlayNextRef, ttsCadenceTimerRef, ttsCurrentChunkIndexRef,
        ttsPendingRequestsRef, ttsQueueRef, ttsResolvedSourceRef, ttsSessionIdRef,
        ttsStatusRef, ttsWorkerRef, startTtsWatchdog, getOrCreateTtsWorker,
        updateAwaitedChunkTelemetry,
    } = { ...shared, ...siblings };
    const requestChunkAudio = (
        chunkIdx: number,
        directQueue: SharedTtsQueueItem[] | null = null,
        forceAutoPlay = false
    ) => {
        const q = directQueue || ttsQueueRef.current;
        if (!q || !q[chunkIdx]) return;
        const targetChunk = q[chunkIdx];

        if (
            forceAutoPlay ||
            (chunkIdx === ttsCurrentChunkIndexRef.current && ttsStatusRef.current === 'error')
        ) {
            setTtsError(null);
            setTtsStatusAndRef('generating');
            ttsAutoPlayNextRef.current = true;
        }

        if (targetChunk.audioUrl && !forceAutoPlay) {
            if (
                chunkIdx === ttsCurrentChunkIndexRef.current &&
                (ttsAutoPlayNextRef.current || ttsStatusRef.current === 'generating') &&
                !ttsCadenceTimerRef.current
            ) {
                ttsAutoPlayNextRef.current = false;
                playAudioChunkFnRef.current(chunkIdx, targetChunk.audioUrl);
            }
            return;
        }

        if (ttsPendingRequestsRef.current.has(chunkIdx)) {
            if (chunkIdx === ttsCurrentChunkIndexRef.current) {
                updateAwaitedChunkTelemetry(chunkIdx, q);
                startTtsWatchdog(chunkIdx);
            }
            return;
        }

        const reqSessionId = ttsSessionIdRef.current;
        const resolvedBackend =
            targetChunk.resolvedBackend ||
            ttsResolvedSourceRef.current?.backend ||
            audioDramaSettingsRef.current?.backend ||
            'hybrid';

        if (resolvedBackend === 'system') {
            speakChunkWithSpeechSynthesisFnRef.current(chunkIdx);
            return;
        }

        if (
            targetChunk.speaker ||
            isAudioDramaModeActiveRef.current ||
            resolvedBackend === 'hybrid' ||
            resolvedBackend === 'drama3_lines' ||
            resolvedBackend === 'audiocpp' ||
            resolvedBackend === 'breeze'
        ) {
            const abortCtrl = new AbortController();
            ttsAbortControllersRef.current.set(chunkIdx, abortCtrl);
            ttsPendingRequestsRef.current.add(chunkIdx);

            setTtsQueueAndRef((prev) => {
                const nextQ = [...prev];
                if (nextQ[chunkIdx]) nextQ[chunkIdx] = { ...nextQ[chunkIdx], status: 'loading' };
                return nextQ;
            });

            if (chunkIdx === ttsCurrentChunkIndexRef.current) {
                updateAwaitedChunkTelemetry(chunkIdx, q);
            }

            const activeStoryForTts = storyRef.current || story || null;
            const { apiKey, openRouterKey } = getLlmKeysRef.current();
            synthesizeAudioDramaChunk({
                chunk: targetChunk,
                chunkIndex: chunkIdx,
                totalChunks: q.length,
                backend: resolvedBackend,
                story: activeStoryForTts,
                settings: audioDramaSettingsRef.current || audioDramaSettings,
                mainApiKey: apiKey,
                mainOpenRouterKey: openRouterKey,
                kokoroWorkerRef: ttsWorkerRef,
                signal: abortCtrl.signal
            })
                .then((audioUrl) => {
                    if (reqSessionId !== ttsSessionIdRef.current || abortCtrl.signal.aborted) {
                        if (audioUrl) {
                            try {
                                URL.revokeObjectURL(audioUrl);
                            } catch {
                                // Ignore revoke failure
                            }
                        }
                        return;
                    }
                    clearTtsWatchdog(chunkIdx);
                    ttsAbortControllersRef.current.delete(chunkIdx);
                    ttsPendingRequestsRef.current.delete(chunkIdx);

                    setTtsQueueAndRef((prev) => {
                        const nextQ = [...prev];
                        if (nextQ[chunkIdx]) {
                            nextQ[chunkIdx] = {
                                ...nextQ[chunkIdx],
                                status: 'ready',
                                audioUrl
                            };
                        }
                        return nextQ;
                    });

                    if (
                        chunkIdx === ttsCurrentChunkIndexRef.current &&
                        (ttsAutoPlayNextRef.current || ttsStatusRef.current === 'generating') &&
                        !ttsCadenceTimerRef.current
                    ) {
                        ttsAutoPlayNextRef.current = false;
                        playAudioChunkFnRef.current(chunkIdx, audioUrl);
                    }
                })
                .catch(async (err) => {
                    const errName =
                        err && typeof err === 'object' ? (err as { name?: string }).name : undefined;
                    const errMsg = err instanceof Error ? err.message : String(err || '');
                    if (
                        reqSessionId !== ttsSessionIdRef.current ||
                        abortCtrl.signal.aborted ||
                        errName === 'AbortError' ||
                        /aborted/i.test(errMsg)
                    ) {
                        ttsAbortControllersRef.current.delete(chunkIdx);
                        ttsPendingRequestsRef.current.delete(chunkIdx);
                        return;
                    }
                    const curBackend = resolvedBackend;
                    console.warn(`[Audio TTS] ${curBackend} failed on chunk ${chunkIdx}:`, errMsg);

                    const BACKEND_TO_TIER: Record<string, number> = {
                        hybrid: 4,
                        audiocpp: 4,
                        drama3_lines: 3,
                        breeze: 2,
                        kokoro: 1,
                        browser: 1,
                        system: 0
                    };
                    const TIER_LABELS: Record<number, string> = {
                        4: 'Drama-3',
                        3: 'Drama-3 Per-Line',
                        2: 'Breeze 2',
                        1: 'Kokoro',
                        0: 'Device Voice'
                    };
                    const FALLBACK_CHAIN: Record<string, string | undefined> = {
                        hybrid: 'breeze',
                        audiocpp: 'breeze',
                        drama3_lines: 'breeze',
                        breeze: 'kokoro',
                        kokoro: 'system',
                        browser: 'system'
                    };

                    let fallbackBackend = FALLBACK_CHAIN[curBackend];
                    let fallbackSuccess = false;
                    let fallbackUrl: string | null = null;
                    let workingChunk: SharedTtsQueueItem = targetChunk;

                    while (fallbackBackend && !fallbackSuccess) {
                        if (reqSessionId !== ttsSessionIdRef.current || abortCtrl.signal.aborted) {
                            return;
                        }

                        const fbTier = BACKEND_TO_TIER[fallbackBackend] ?? 1;
                        const fbLabel = TIER_LABELS[fbTier] || fallbackBackend;
                        sessionTtsTierCapRef.current = Math.min(
                            sessionTtsTierCapRef.current ?? 4,
                            fbTier
                        );

                        const nextSrc: TtsResolvedSourceMeta = {
                            ...(ttsResolvedSourceRef.current || {
                                sceneKey: `${targetChunk.seqIdx ?? 0}-${targetChunk.sceneIdx ?? 0}`
                            }),
                            mode: 'live',
                            tier: fbTier,
                            backend: fallbackBackend,
                            engineLabel: fbLabel
                        };
                        ttsResolvedSourceRef.current = nextSrc;
                        setTtsResolvedSource(nextSrc);

                        const latestQ = ttsQueueRef.current || [];
                        if (
                            latestQ.some(
                                (c, i) =>
                                    i >= chunkIdx &&
                                    c?.engine === 'drama3_multi' &&
                                    Array.isArray(c.turns) &&
                                    c.turns.length > 0
                            )
                        ) {
                            const expandedQ: SharedTtsQueueItem[] = [];
                            latestQ.forEach((item, idx) => {
                                if (
                                    idx >= chunkIdx &&
                                    item?.engine === 'drama3_multi' &&
                                    Array.isArray(item.turns) &&
                                    item.turns.length > 0
                                ) {
                                    item.turns.forEach((turn, tIdx) => {
                                        const resolvedSpoken = String(
                                            turn.cleanText || turn.spokenText || turn.text || ''
                                        );
                                        const prevTurn = item.turns?.[tIdx - 1];
                                        expandedQ.push({
                                            ...turn,
                                            speaker: String(turn.speaker || 'Narrator'),
                                            spokenText: resolvedSpoken,
                                            text: String(turn.text || resolvedSpoken),
                                            rawSpoken: String(
                                                turn.rawSpoken || turn.drama3Text || resolvedSpoken
                                            ),
                                            breezeText: String(turn.breezeText || resolvedSpoken),
                                            seqIdx: item.seqIdx,
                                            sceneIdx: item.sceneIdx,
                                            resolvedTier: fbTier,
                                            resolvedBackend: fallbackBackend,
                                            status: 'idle',
                                            audioUrl: undefined,
                                            isContinuation:
                                                tIdx > 0 && turn.speaker === prevTurn?.speaker
                                        });
                                    });
                                } else if (idx >= chunkIdx) {
                                    expandedQ.push({
                                        ...item,
                                        resolvedTier: fbTier,
                                        resolvedBackend: fallbackBackend
                                    });
                                } else {
                                    expandedQ.push(item);
                                }
                            });
                            setTtsQueueAndRef(expandedQ);
                            workingChunk = expandedQ[chunkIdx] || workingChunk;
                        } else {
                            setTtsQueueAndRef((prev) =>
                                prev.map((item, idx) =>
                                    idx >= chunkIdx
                                        ? {
                                              ...item,
                                              resolvedTier: fbTier,
                                              resolvedBackend: fallbackBackend
                                          }
                                        : item
                                )
                            );
                            workingChunk = {
                                ...workingChunk,
                                resolvedTier: fbTier,
                                resolvedBackend: fallbackBackend
                            };
                        }

                        if (fallbackBackend === 'system') {
                            showToastRef.current(
                                `${TIER_LABELS[BACKEND_TO_TIER[curBackend] ?? 1]} unavailable — switched to Device Voice.`,
                                'info'
                            );
                            clearTtsWatchdog(chunkIdx);
                            ttsAbortControllersRef.current.delete(chunkIdx);
                            ttsPendingRequestsRef.current.delete(chunkIdx);
                            speakChunkWithSpeechSynthesisFnRef.current(chunkIdx);
                            return;
                        }

                        try {
                            showToastRef.current(
                                `${TIER_LABELS[BACKEND_TO_TIER[curBackend] ?? 2] || 'Audio server'} unavailable — using ${fbLabel}`,
                                'info'
                            );
                            const freshKeys = getLlmKeysRef.current();
                            fallbackUrl = await synthesizeAudioDramaChunk({
                                chunk: workingChunk,
                                chunkIndex: chunkIdx,
                                totalChunks: (ttsQueueRef.current || q).length,
                                backend: fallbackBackend,
                                story: storyRef.current || story || null,
                                settings: audioDramaSettingsRef.current || audioDramaSettings,
                                mainApiKey: freshKeys.apiKey,
                                mainOpenRouterKey: freshKeys.openRouterKey,
                                kokoroWorkerRef: ttsWorkerRef,
                                signal: abortCtrl.signal
                            });
                            if (fallbackUrl) {
                                fallbackSuccess = true;
                                break;
                            }
                        } catch (fbErr) {
                            console.warn(`[Audio TTS] Fallback to ${fallbackBackend} failed:`, fbErr);
                            fallbackBackend = FALLBACK_CHAIN[fallbackBackend];
                        }
                    }

                    if (fallbackSuccess && fallbackUrl) {
                        if (reqSessionId !== ttsSessionIdRef.current || abortCtrl.signal.aborted) {
                            try {
                                URL.revokeObjectURL(fallbackUrl);
                            } catch {
                                // Ignore revoke failure
                            }
                            return;
                        }
                        clearTtsWatchdog(chunkIdx);
                        ttsAbortControllersRef.current.delete(chunkIdx);
                        ttsPendingRequestsRef.current.delete(chunkIdx);
                        setTtsQueueAndRef((prev) => {
                            const nextQ = [...prev];
                            if (nextQ[chunkIdx]) {
                                nextQ[chunkIdx] = {
                                    ...nextQ[chunkIdx],
                                    status: 'ready',
                                    audioUrl: fallbackUrl
                                };
                            }
                            return nextQ;
                        });
                        if (
                            chunkIdx === ttsCurrentChunkIndexRef.current &&
                            (ttsAutoPlayNextRef.current || ttsStatusRef.current === 'generating') &&
                            !ttsCadenceTimerRef.current
                        ) {
                            ttsAutoPlayNextRef.current = false;
                            playAudioChunkFnRef.current(chunkIdx, fallbackUrl);
                        }
                        return;
                    }

                    clearTtsWatchdog(chunkIdx);
                    ttsAbortControllersRef.current.delete(chunkIdx);
                    ttsPendingRequestsRef.current.delete(chunkIdx);
                    const humanErr = getHumanReadableTtsError(err, curBackend, workingChunk);
                    setTtsQueueAndRef((prev) => {
                        const nextQ = [...prev];
                        if (nextQ[chunkIdx]) {
                            nextQ[chunkIdx] = { ...nextQ[chunkIdx], status: 'error' };
                        }
                        return nextQ;
                    });
                    if (chunkIdx === ttsCurrentChunkIndexRef.current) {
                        setTtsError(humanErr);
                        setTtsStatusAndRef('error');
                        showToastRef.current(humanErr.title, 'warning');
                    }
                });

            if (chunkIdx === ttsCurrentChunkIndexRef.current) {
                startTtsWatchdog(chunkIdx);
            }
            return;
        }

        const worker = getOrCreateTtsWorker();
        if (!worker) return;

        ttsPendingRequestsRef.current.add(chunkIdx);
        setTtsQueueAndRef((prev) => {
            const nextQ = [...prev];
            if (nextQ[chunkIdx]) nextQ[chunkIdx] = { ...nextQ[chunkIdx], status: 'loading' };
            return nextQ;
        });

        const selectedVoice = readerSettingsRef.current?.ttsVoice;
        const kokoroVoice =
            !selectedVoice || selectedVoice === 'system_native' ? 'af_heart' : selectedVoice;

        worker.postMessage({
            type: 'generate',
            payload: {
                chunkIndex: chunkIdx,
                text: targetChunk.text,
                voice: kokoroVoice,
                speed: readerSettingsRef.current?.ttsSpeed || 1.0
            }
        });

        if (chunkIdx === ttsCurrentChunkIndexRef.current) {
            startTtsWatchdog(chunkIdx);
        }
    };

    return requestChunkAudio;
};
