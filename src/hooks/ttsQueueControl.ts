/**
 * @module hooks/ttsQueueControl
 * Queue-side playback controls extracted from useTtsPlayback: the chunk
 * watchdog, system-speech chunk narration, awaited-chunk telemetry, and
 * lookahead buffering.
 */

import { isMobileDevice } from '@/services/browser';
import {
    getTtsWindow,
    type PrimeLookaheadBufferFn,
    type RequestChunkAudioFn,
    type SpeakChunkWithSpeechSynthesisFn,
    type StartTtsWatchdogFn,
    type TtsPlaybackSharedState,
    type UpdateAwaitedChunkTelemetryFn
} from './ttsPlaybackTypes';
import type { SharedTtsQueueItem } from './useVoiceManagement';

export const createStartTtsWatchdog = (shared: TtsPlaybackSharedState): StartTtsWatchdogFn => {
    const {
        audioDramaSettingsRef, changeTtsVoiceFnRef, isAudioDramaModeActiveRef, readerSettingsRef,
        setTtsError, setTtsIsMiniPlayerVisible, setTtsQueueAndRef, setTtsStatusAndRef,
        setTtsStatusMessage, speakChunkWithSpeechSynthesisFnRef, ttsAbortControllersRef, ttsAwaitedChunkRef,
        ttsCurrentChunkIndexRef, ttsPendingRequestsRef, ttsQueueRef, ttsStatusRef,
        ttsWatchdogRef, ttsWorkerRef,
    } = shared;
    const startTtsWatchdog = (awaitedIdx: number) => {
        if (ttsWatchdogRef.current) {
            clearTimeout(ttsWatchdogRef.current);
            ttsWatchdogRef.current = null;
        }
        ttsAwaitedChunkRef.current = awaitedIdx;
        const awaitedChunk = ttsQueueRef.current && ttsQueueRef.current[awaitedIdx];
        const curBackend: string = audioDramaSettingsRef.current?.backend || 'hybrid';
        const isLocalHybridOrStudio =
            isAudioDramaModeActiveRef.current &&
            (curBackend === 'hybrid' ||
                curBackend === 'drama3_lines' ||
                curBackend === 'audiocpp');
        const isMultiTurnSeg =
            awaitedChunk?.engine === 'drama3_multi' ||
            (Array.isArray(awaitedChunk?.turns) && awaitedChunk.turns.length > 1);
        const timeoutMs = isMobileDevice()
            ? isMultiTurnSeg
                ? 120000
                : 25000
            : isLocalHybridOrStudio
              ? 600000
              : curBackend === 'breeze' || isMultiTurnSeg
                ? 180000
                : 45000;

        if (isMobileDevice()) {
            setTimeout(() => {
                if (
                    ttsStatusRef.current === 'generating' &&
                    ttsCurrentChunkIndexRef.current === awaitedIdx
                ) {
                    setTtsStatusMessage(
                        'Neural synthesis in progress \u2014 this can take 10-20s on mobile...'
                    );
                }
            }, 8000);
        }

        ttsWatchdogRef.current = setTimeout(() => {
            if (
                ttsStatusRef.current === 'generating' &&
                ttsCurrentChunkIndexRef.current === awaitedIdx
            ) {
                if (
                    isAudioDramaModeActiveRef.current &&
                    curBackend !== 'browser' &&
                    curBackend !== 'kokoro'
                ) {
                    console.error(
                        `Audio Drama backend timeout on chunk ${awaitedIdx} (${curBackend})`
                    );
                    const ctrl = ttsAbortControllersRef.current.get(awaitedIdx);
                    if (ctrl) {
                        try {
                            ctrl.abort();
                        } catch {
                            // Ignore abort failures
                        }
                        ttsAbortControllersRef.current.delete(awaitedIdx);
                    }
                    ttsPendingRequestsRef.current.delete(awaitedIdx);
                    setTtsQueueAndRef((prev) => {
                        const nextQ = [...prev];
                        if (nextQ[awaitedIdx]) {
                            nextQ[awaitedIdx] = { ...nextQ[awaitedIdx], status: 'error' };
                        }
                        return nextQ;
                    });
                    setTtsStatusAndRef('error');
                    setTtsError(
                        `Audio Drama synthesis timed out for ${(audioDramaSettingsRef.current?.backend || 'audiocpp').toUpperCase()}. Verify your backend server or API connection.`
                    );
                    return;
                }

                if (ttsWorkerRef.current) {
                    const pingTimeout = setTimeout(() => {
                        console.error(
                            `TTS Generation watchdog timeout on chunk ${awaitedIdx} (device: ${isMobileDevice() ? 'mobile' : 'desktop'})`
                        );

                        if (ttsWorkerRef.current) {
                            try {
                                ttsWorkerRef.current.terminate();
                            } catch {
                                // Ignore terminate failure
                            }
                            ttsWorkerRef.current = null;
                        }

                        ttsPendingRequestsRef.current.delete(awaitedIdx);
                        setTtsQueueAndRef((prev) => {
                            const nextQ = [...prev];
                            if (nextQ[awaitedIdx]) {
                                nextQ[awaitedIdx] = { ...nextQ[awaitedIdx], status: 'error' };
                            }
                            return nextQ;
                        });

                        if (isMobileDevice() && readerSettingsRef.current.ttsVoice !== 'system_native') {
                            changeTtsVoiceFnRef.current('system_native');
                            setTtsError('Switched to System Voice (neural engine unavailable on this device)');
                            setTtsStatusAndRef('error');
                            if (ttsQueueRef.current.length > 0 && ttsQueueRef.current[awaitedIdx]) {
                                speakChunkWithSpeechSynthesisFnRef.current(awaitedIdx);
                            } else {
                                setTtsIsMiniPlayerVisible(false);
                            }
                        } else {
                            setTtsStatusAndRef('error');
                            const msg = isMobileDevice()
                                ? "Neural speech generation timed out on mobile. Tap 'Switch to System Voice' for instant playback."
                                : 'Audio generation timed out. Your device may be low on memory.';
                            setTtsError(msg);
                        }
                    }, 3000);

                    const onPong = (e: MessageEvent<{ type?: string }>) => {
                        if (e.data?.type === 'pong') {
                            clearTimeout(pingTimeout);
                            startTtsWatchdog(awaitedIdx);
                        }
                    };
                    ttsWorkerRef.current.addEventListener('message', onPong, { once: true });
                    ttsWorkerRef.current.postMessage({ type: 'ping' });
                }
            }
        }, timeoutMs);
    };

    return startTtsWatchdog;
};

export const createSpeakChunkWithSpeechSynthesis = (shared: TtsPlaybackSharedState): SpeakChunkWithSpeechSynthesisFn => {
    const {
        advanceToNextAudioSceneFnRef, readerSettingsRef, selectedScene, selectedSequence,
        setAudioDramaActiveEmotion, setAudioDramaActiveSpeaker, setTtsCurrentChunkIndexAndRef, setTtsCurrentTime,
        setTtsDuration, setTtsError, setTtsStatusAndRef, speakChunkWithSpeechSynthesisFnRef,
        ttsPlayingSceneRef, ttsQueueRef, ttsSessionIdRef,
    } = shared;
    const speakChunkWithSpeechSynthesis = (chunkIdx: number) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            setTtsStatusAndRef('error');
            setTtsError('System speech synthesis is not supported on this browser.');
            return;
        }
        const win = getTtsWindow();
        const mySessionId = ttsSessionIdRef.current;
        try {
            window.speechSynthesis.cancel();
        } catch {
            // Ignore cancel failure
        }

        const q = ttsQueueRef.current;
        const chunk = q && q[chunkIdx];
        if (!chunk || !chunk.text) {
            setTtsStatusAndRef('ready');
            return;
        }

        const utterance = new SpeechSynthesisUtterance(chunk.text);
        const activeSpeed =
            readerSettingsRef.current?.ttsSpeed || win._ellipsisTtsPlaybackRate || 1.0;
        utterance.rate = Math.max(0.5, Math.min(2.0, Number(activeSpeed) || 1.0));

        try {
            const voices = window.speechSynthesis.getVoices();
            if (voices && voices.length > 0) {
                const pref =
                    voices.find(
                        (v) =>
                            (v.lang.startsWith('en') || v.lang.startsWith('en-US')) &&
                            (v.name.includes('Natural') ||
                                v.name.includes('Siri') ||
                                v.name.includes('Enhanced') ||
                                v.name.includes('Google'))
                    ) ||
                    voices.find((v) => v.lang.startsWith('en')) ||
                    voices[0];
                if (pref) utterance.voice = pref;
            }
        } catch {
            // Ignore voice lookup issues
        }

        utterance.onstart = () => {
            if (mySessionId !== ttsSessionIdRef.current) return;
            setTtsStatusAndRef('playing');
            setTtsError(null);
            setTtsCurrentChunkIndexAndRef(chunkIdx);
            setAudioDramaActiveSpeaker(chunk.speaker || null);
            setAudioDramaActiveEmotion(chunk.emotion || null);
            setTtsCurrentTime(0);
            setTtsDuration(Math.max(1, Math.round(String(chunk.text || '').length / 15)));
        };

        utterance.onend = () => {
            if (mySessionId !== ttsSessionIdRef.current) return;
            const nextIdx = chunkIdx + 1;
            if (nextIdx < ttsQueueRef.current.length) {
                setTtsCurrentChunkIndexAndRef(nextIdx);
                speakChunkWithSpeechSynthesisFnRef.current(nextIdx);
            } else {
                const activeSc = ttsPlayingSceneRef.current;
                advanceToNextAudioSceneFnRef.current(
                    activeSc ? activeSc.seqIdx : (selectedSequence ?? 0),
                    activeSc ? activeSc.sceneIdx : (selectedScene ?? 0),
                    'live'
                );
            }
        };

        utterance.onerror = (uErr) => {
            if (mySessionId !== ttsSessionIdRef.current) return;
            if (uErr.error === 'interrupted' || uErr.error === 'canceled') return;
            console.error('SpeechSynthesis utterance error:', uErr);
            setTtsStatusAndRef('error');
            setTtsError(`System speech error: ${uErr.error || 'unknown'}`);
        };

        window.speechSynthesis.speak(utterance);
    };

    return speakChunkWithSpeechSynthesis;
};

export const createUpdateAwaitedChunkTelemetry = (shared: TtsPlaybackSharedState): UpdateAwaitedChunkTelemetryFn => {
    const {
        audioDramaSettingsRef, isAudioDramaModeActiveRef, setAudioDramaActiveEmotion, setAudioDramaActiveSpeaker,
        setTtsStatusMessage, ttsQueueRef, ttsResolvedSourceRef,
    } = shared;
    const updateAwaitedChunkTelemetry = (
        chunkIdx: number,
        queueArr: SharedTtsQueueItem[] | null = null
    ) => {
        const q = queueArr || ttsQueueRef.current;
        const targetChunk = q && q[chunkIdx];
        if (!targetChunk) return;
        const curBackend =
            targetChunk.resolvedBackend ||
            ttsResolvedSourceRef.current?.backend ||
            audioDramaSettingsRef.current?.backend ||
            'hybrid';
        if (
            targetChunk.speaker ||
            targetChunk.engine === 'drama3_multi' ||
            isAudioDramaModeActiveRef.current ||
            curBackend === 'hybrid' ||
            curBackend === 'drama3_lines' ||
            curBackend === 'breeze' ||
            curBackend === 'audiocpp'
        ) {
            const backendLabel =
                curBackend === 'hybrid' || curBackend === 'audiocpp'
                    ? 'Drama-3'
                    : curBackend === 'drama3_lines'
                      ? 'Drama-3 Per-Line'
                      : curBackend === 'breeze'
                        ? 'Breeze 2'
                        : curBackend === 'kokoro' || curBackend === 'browser'
                          ? 'Kokoro'
                          : 'Device Voice';

            if (targetChunk.engine === 'drama3_multi' && Array.isArray(targetChunk.turns)) {
                const spkLabel = targetChunk.speaker || 'Narrator';
                const estSec =
                    targetChunk.estimatedDurationSec ||
                    Math.max(15, Math.round((targetChunk.wordCount || 60) / 2.1));
                const turnCount = targetChunk.turns.length;
                const metaLabel = `~${estSec}s \u2022 ${turnCount} ${turnCount === 1 ? 'line' : 'lines'}`;
                setAudioDramaActiveSpeaker(spkLabel);
                setAudioDramaActiveEmotion(metaLabel);
                setTtsStatusMessage(
                    `Generating Segment ${chunkIdx + 1}/${q.length} (${metaLabel}) \u2014 ${spkLabel} (${backendLabel})...`
                );
            } else {
                const spkLabel = targetChunk.speaker || null;
                setAudioDramaActiveSpeaker(spkLabel);
                setAudioDramaActiveEmotion(targetChunk.emotion || null);
                setTtsStatusMessage(
                    `Generating ${chunkIdx + 1}/${q.length}${spkLabel ? ` \u2014 ${spkLabel}` : ''} (${backendLabel})...`
                );
            }
        } else {
            setTtsStatusMessage(`Synthesizing chunk ${chunkIdx + 1} of ${q.length}...`);
        }
    };

    return updateAwaitedChunkTelemetry;
};

export const createPrimeLookaheadBuffer = (
    shared: TtsPlaybackSharedState,
    siblings: {
        requestChunkAudio: RequestChunkAudioFn;
    }
): PrimeLookaheadBufferFn => {
    const {
        isAudioDramaModeActiveRef, readerSettingsRef, ttsQueueRef, ttsResolvedSourceRef,
        requestChunkAudio,
    } = { ...shared, ...siblings };
    const primeLookaheadBuffer = (
        centerIdx: number,
        directQueue: SharedTtsQueueItem[] | null = null
    ) => {
        const resolvedBackend = ttsResolvedSourceRef.current?.backend;
        if (
            resolvedBackend === 'system' ||
            (readerSettingsRef.current?.ttsVoice === 'system_native' &&
                !isAudioDramaModeActiveRef.current &&
                resolvedBackend !== 'kokoro')
        ) {
            return;
        }
        if (isMobileDevice()) return;
        const q = directQueue || ttsQueueRef.current;
        if (!q || centerIdx + 1 >= q.length) return;

        requestChunkAudio(centerIdx + 1, q);
        if (q[centerIdx]?.engine !== 'drama3_multi' && centerIdx + 2 < q.length) {
            requestChunkAudio(centerIdx + 2, q);
        }
    };

    return primeLookaheadBuffer;
};
