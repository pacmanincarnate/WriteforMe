/**
 * @module hooks/ttsTransport
 * Audio transport extracted from useTtsPlayback: chunk playback, full stop,
 * and chunk skipping.
 */

import { SILENT_WAV_DATA_URI } from '@/config';
import { getHumanReadableTtsError } from '@/domain/audio';
import { isMobileDevice } from '@/services/browser';
import {
    getTtsWindow,
    type PlayAudioChunkFn,
    type PrimeLookaheadBufferFn,
    type RequestChunkAudioFn,
    type SkipTtsChunkFn,
    type SpeakChunkWithSpeechSynthesisFn,
    type StartTtsWatchdogFn,
    type StopTtsPlaybackFn,
    type TtsPlaybackSharedState,
    type UpdateAwaitedChunkTelemetryFn
} from './ttsPlaybackTypes';

export const createPlayAudioChunk = (
    shared: TtsPlaybackSharedState,
    siblings: {
        startTtsWatchdog: StartTtsWatchdogFn;
        speakChunkWithSpeechSynthesis: SpeakChunkWithSpeechSynthesisFn;
        updateAwaitedChunkTelemetry: UpdateAwaitedChunkTelemetryFn;
        requestChunkAudio: RequestChunkAudioFn;
        primeLookaheadBuffer: PrimeLookaheadBufferFn;
    }
): PlayAudioChunkFn => {
    const {
        advanceToNextAudioSceneFnRef, audioDramaSettings, audioDramaSettingsRef, clearTtsWatchdog,
        isAudioDramaModeActiveRef, readerSettingsRef, selectedScene, selectedSequence,
        setAudioDramaActiveEmotion, setAudioDramaActiveSpeaker, setTtsCurrentChunkIndexAndRef, setTtsCurrentTime,
        setTtsDuration, setTtsError, setTtsStatusAndRef, showToastRef,
        ttsAudioRef, ttsAutoPlayNextRef, ttsCadenceTimerRef, ttsCurrentChunkIndexRef,
        ttsPendingRequestsRef, ttsPlayingSceneRef, ttsQueueRef, ttsResolvedSourceRef,
        startTtsWatchdog, speakChunkWithSpeechSynthesis, updateAwaitedChunkTelemetry, requestChunkAudio,
        primeLookaheadBuffer,
    } = { ...shared, ...siblings };
    const playAudioChunk = (chunkIdx: number, directUrl: string | null = null) => {
        if (ttsCadenceTimerRef.current) {
            clearTimeout(ttsCadenceTimerRef.current);
            ttsCadenceTimerRef.current = null;
        }
        const q = ttsQueueRef.current;
        if (!q || !q[chunkIdx]) return;
        const chunk = q[chunkIdx];

        if (
            chunk.resolvedBackend === 'system' ||
            ttsResolvedSourceRef.current?.backend === 'system' ||
            (readerSettingsRef.current?.ttsVoice === 'system_native' &&
                !isAudioDramaModeActiveRef.current &&
                !chunk?.speaker &&
                chunk.resolvedBackend !== 'kokoro')
        ) {
            speakChunkWithSpeechSynthesis(chunkIdx);
            return;
        }

        const urlToPlay = directUrl || (chunk && chunk.audioUrl);

        if (!urlToPlay) {
            setTtsStatusAndRef('generating');
            ttsAutoPlayNextRef.current = true;
            updateAwaitedChunkTelemetry(chunkIdx, q);
            if (ttsPendingRequestsRef.current.has(chunkIdx)) {
                startTtsWatchdog(chunkIdx);
                return;
            }
            requestChunkAudio(chunkIdx);
            return;
        }

        ttsAutoPlayNextRef.current = false;
        clearTtsWatchdog();
        if (ttsCurrentChunkIndexRef.current !== chunkIdx) {
            setTtsCurrentChunkIndexAndRef(chunkIdx);
        }

        if (chunk && chunk.engine === 'drama3_multi' && Array.isArray(chunk.turns)) {
            setAudioDramaActiveSpeaker(chunk.speaker || 'Narrator');
            setAudioDramaActiveEmotion(
                chunk.estimatedDurationSec
                    ? `~${chunk.estimatedDurationSec}s \u2022 ${chunk.turns.length} lines`
                    : null
            );
        } else if (chunk && chunk.speaker) {
            setAudioDramaActiveSpeaker(chunk.speaker);
            setAudioDramaActiveEmotion(chunk.emotion || null);
        } else {
            setAudioDramaActiveSpeaker(null);
            setAudioDramaActiveEmotion(null);
        }

        let audio = ttsAudioRef.current;
        if (!audio) {
            audio = new Audio();
            audio.preload = 'auto';
            ttsAudioRef.current = audio;
        }

        const win = getTtsWindow();
        audio.loop = false;
        const speedVal = readerSettingsRef.current?.ttsSpeed || win._ellipsisTtsPlaybackRate || 1.0;
        audio.playbackRate = Number(speedVal) || 1.0;
        audio.src = urlToPlay;

        audio.ontimeupdate = () => {
            setTtsCurrentTime(audio.currentTime);
            if (Number.isFinite(audio.duration) && audio.duration > 0) {
                setTtsDuration(audio.duration);
            }
        };

        audio.onloadedmetadata = () => {
            if (Number.isFinite(audio.duration) && audio.duration > 0) {
                setTtsDuration(audio.duration);
            }
        };

        audio.onended = () => {
            if (isMobileDevice()) {
                audio.loop = true;
                audio.src = SILENT_WAV_DATA_URI;
                audio.play().catch(() => {});
            } else {
                try {
                    audio.pause();
                } catch {
                    // Ignore pause errors
                }
            }

            const latestQ = ttsQueueRef.current;
            const nextIdx = chunkIdx + 1;
            if (nextIdx < latestQ.length) {
                setTtsCurrentChunkIndexAndRef(nextIdx);
                ttsAutoPlayNextRef.current = true;

                const nextChunk = latestQ[nextIdx];
                if (
                    nextChunk &&
                    !nextChunk.audioUrl &&
                    !ttsPendingRequestsRef.current.has(nextIdx)
                ) {
                    requestChunkAudio(nextIdx, latestQ);
                }

                const isDrama = Boolean((chunk && chunk.speaker) || isAudioDramaModeActiveRef.current);
                if (ttsCadenceTimerRef.current) {
                    clearTimeout(ttsCadenceTimerRef.current);
                    ttsCadenceTimerRef.current = null;
                }

                if (isDrama) {
                    const activeAdSettings = audioDramaSettingsRef.current || audioDramaSettings;
                    const isNarrator = !chunk || !chunk.speaker || chunk.speaker.toLowerCase() === 'narrator';
                    const narratorPause = Number(activeAdSettings.narratorPauseMs);
                    const dialoguePause = Number(activeAdSettings.dialoguePauseMs);
                    const basePauseMs = isNarrator
                        ? Number.isFinite(narratorPause)
                            ? Math.max(0, narratorPause)
                            : 440
                        : Number.isFinite(dialoguePause)
                          ? Math.max(0, dialoguePause)
                          : 240;
                    const pauseMs = nextChunk?.isContinuation ? Math.min(120, basePauseMs) : basePauseMs;

                    ttsCadenceTimerRef.current = setTimeout(() => {
                        ttsCadenceTimerRef.current = null;
                        playAudioChunk(nextIdx);
                    }, pauseMs);
                } else {
                    playAudioChunk(nextIdx);
                }
            } else {
                ttsAutoPlayNextRef.current = false;
                const activeSc = ttsPlayingSceneRef.current;
                advanceToNextAudioSceneFnRef.current(
                    activeSc ? activeSc.seqIdx : (selectedSequence ?? 0),
                    activeSc ? activeSc.sceneIdx : (selectedScene ?? 0),
                    'live'
                );
            }
        };

        audio.onerror = (e) => {
            if (
                !audio.src ||
                audio.src === 'about:blank' ||
                audio.src === window.location.href
            ) {
                return;
            }
            console.error('Audio playback error on line', chunkIdx, e);
            const nextIdx = chunkIdx + 1;
            if (nextIdx < ttsQueueRef.current.length) {
                showToastRef.current(
                    `Playback issue on line ${chunkIdx + 1}. Continuing with next line...`,
                    'info'
                );
                setTimeout(() => {
                    setTtsCurrentChunkIndexAndRef(nextIdx);
                    playAudioChunk(nextIdx);
                }, 700);
            } else {
                const humanErr = getHumanReadableTtsError(
                    new Error('Playback stream error'),
                    ttsResolvedSourceRef.current?.backend ||
                        audioDramaSettingsRef.current?.backend ||
                        'hybrid',
                    chunk
                );
                setTtsStatusAndRef('error');
                setTtsError(humanErr);
            }
        };

        audio
            .play()
            .then(() => {
                win._ellipsisAudioUnlocked = true;
                setTtsStatusAndRef('playing');
                setTtsError(null);
                console.log(
                    `[Audio TTS] Playing Chunk ${chunkIdx + 1}/${q.length} (${chunk?.speaker || 'Narrator'}).`
                );
                primeLookaheadBuffer(chunkIdx, q);
            })
            .catch((playErr: unknown) => {
                console.warn('audio.play() paused/interrupted:', playErr);
                setTtsStatusAndRef('paused');
                const errName =
                    playErr && typeof playErr === 'object'
                        ? (playErr as { name?: string }).name
                        : undefined;
                if (errName === 'NotAllowedError') {
                    showToastRef.current('Tap Play to resume listening', 'info');
                }
            });
    };

    return playAudioChunk;
};

export const createStopTtsPlayback = (shared: TtsPlaybackSharedState): StopTtsPlaybackFn => {
    const {
        abortPendingTtsRequests, clearTtsWatchdog, currentMasterAudioBlobUrlRef, isFollowingAudioRef,
        isPlayingMasterSceneMp3Ref, setAudioDramaActiveEmotion, setAudioDramaActiveSpeaker, setIsAudioDramaModeActiveAndRef,
        setIsFollowingAudio, setIsPlayingMasterSceneMp3, setTtsCurrentChunkIndexAndRef, setTtsCurrentTime,
        setTtsDuration, setTtsError, setTtsIsMiniPlayerVisible, setTtsPlayingScene,
        setTtsQueueAndRef, setTtsResolvedSource, setTtsStatusAndRef, ttsAudioRef,
        ttsAutoPlayNextRef, ttsCadenceTimerRef, ttsPendingRequestsRef, ttsPlayingSceneRef,
        ttsQueueRef, ttsResolvedSourceRef, ttsSessionIdRef, ttsStatusRef,
        ttsWorkerRef,
    } = shared;
    const stopTtsPlayback = () => {
        ttsSessionIdRef.current += 1;
        abortPendingTtsRequests();

        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // Ignore cancel failure
            }
        }
        if (ttsCadenceTimerRef.current) {
            clearTimeout(ttsCadenceTimerRef.current);
            ttsCadenceTimerRef.current = null;
        }
        clearTtsWatchdog();
        if (currentMasterAudioBlobUrlRef.current) {
            try {
                URL.revokeObjectURL(currentMasterAudioBlobUrlRef.current);
            } catch {
                // Ignore revoke failure
            }
            currentMasterAudioBlobUrlRef.current = null;
        }
        setIsPlayingMasterSceneMp3(false);
        isPlayingMasterSceneMp3Ref.current = false;
        if (ttsAudioRef.current) {
            ttsAudioRef.current.loop = false;
            ttsAudioRef.current.pause();
            try {
                ttsAudioRef.current.removeAttribute('src');
                ttsAudioRef.current.load();
            } catch {
                // Ignore media reset failures
            }
        }
        if (ttsWorkerRef.current) {
            try {
                ttsWorkerRef.current.postMessage({ type: 'clear' });
            } catch {
                // Ignore worker clear failure
            }
        }
        ttsQueueRef.current.forEach((c) => {
            if (c.audioUrl) {
                try {
                    URL.revokeObjectURL(c.audioUrl);
                } catch {
                    // Ignore revoke failure
                }
            }
        });
        ttsPendingRequestsRef.current.clear();
        ttsAutoPlayNextRef.current = false;
        ttsPlayingSceneRef.current = null;
        setTtsPlayingScene(null);
        ttsResolvedSourceRef.current = null;
        setTtsResolvedSource(null);
        isFollowingAudioRef.current = true;
        setIsFollowingAudio(true);
        setTtsError(null);
        setTtsQueueAndRef([]);
        setTtsCurrentChunkIndexAndRef(0);
        setTtsCurrentTime(0);
        setTtsDuration(0);
        setTtsIsMiniPlayerVisible(false);
        setIsAudioDramaModeActiveAndRef(false);
        setAudioDramaActiveSpeaker(null);
        setAudioDramaActiveEmotion(null);
        if (
            ttsStatusRef.current === 'playing' ||
            ttsStatusRef.current === 'paused' ||
            ttsStatusRef.current === 'generating' ||
            ttsStatusRef.current === 'error'
        ) {
            setTtsStatusAndRef('ready');
        }
    };

    return stopTtsPlayback;
};

export const createSkipTtsChunk = (
    shared: TtsPlaybackSharedState,
    siblings: {
        speakChunkWithSpeechSynthesis: SpeakChunkWithSpeechSynthesisFn;
        playAudioChunk: PlayAudioChunkFn;
    }
): SkipTtsChunkFn => {
    const {
        abortPendingTtsRequests, clearTtsWatchdog, currentMasterAudioBlobUrlRef, isAudioDramaModeActiveRef,
        isPlayingMasterSceneMp3Ref, readerSettingsRef, setIsPlayingMasterSceneMp3, setTtsCurrentChunkIndexAndRef,
        setTtsCurrentTime, setTtsDuration, setTtsError, ttsAudioRef,
        ttsAutoPlayNextRef, ttsCadenceTimerRef, ttsCurrentChunkIndexRef, ttsQueueRef,
        ttsResolvedSourceRef, ttsWorkerRef, unlockBrowserAudioElement, speakChunkWithSpeechSynthesis,
        playAudioChunk,
    } = { ...shared, ...siblings };
    const skipTtsChunk = (delta: number) => {
        unlockBrowserAudioElement();
        if (ttsCadenceTimerRef.current) {
            clearTimeout(ttsCadenceTimerRef.current);
            ttsCadenceTimerRef.current = null;
        }
        const targetIdx = ttsCurrentChunkIndexRef.current + delta;
        if (targetIdx >= 0 && targetIdx < ttsQueueRef.current.length) {
            setTtsError(null);
            if (
                ttsResolvedSourceRef.current?.backend === 'system' ||
                (readerSettingsRef.current?.ttsVoice === 'system_native' &&
                    !isAudioDramaModeActiveRef.current)
            ) {
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    try {
                        window.speechSynthesis.cancel();
                    } catch {
                        // Ignore cancel failure
                    }
                }
                setTtsCurrentChunkIndexAndRef(targetIdx);
                setTtsCurrentTime(0);
                speakChunkWithSpeechSynthesis(targetIdx);
                return;
            }

            if (currentMasterAudioBlobUrlRef.current) {
                try {
                    URL.revokeObjectURL(currentMasterAudioBlobUrlRef.current);
                } catch {
                    // Ignore revoke failure
                }
                currentMasterAudioBlobUrlRef.current = null;
            }
            setIsPlayingMasterSceneMp3(false);
            isPlayingMasterSceneMp3Ref.current = false;
            if (ttsAudioRef.current) {
                ttsAudioRef.current.pause();
                if (!isMobileDevice()) {
                    try {
                        ttsAudioRef.current.removeAttribute('src');
                    } catch {
                        // Ignore removeAttribute failure
                    }
                }
            }
            if (ttsWorkerRef.current && !isAudioDramaModeActiveRef.current) {
                try {
                    ttsWorkerRef.current.postMessage({ type: 'clear' });
                } catch {
                    // Ignore worker clear failure
                }
            }
            clearTtsWatchdog();
            abortPendingTtsRequests(targetIdx);
            ttsAutoPlayNextRef.current = true;
            setTtsCurrentChunkIndexAndRef(targetIdx);
            setTtsCurrentTime(0);
            setTtsDuration(0);
            playAudioChunk(targetIdx);
        }
    };

    return skipTtsChunk;
};
