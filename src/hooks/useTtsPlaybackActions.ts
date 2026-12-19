/**
 * @module hooks/useTtsPlaybackActions
 * Sub-hook region B: ref-syncing setters, pending-request abort, audio
 * unlock, and watchdog cleanup (hook positions 40-47), extracted verbatim
 * from useTtsPlayback.
 */

import { useCallback, useEffect } from 'react';
import { SILENT_WAV_DATA_URI } from '@/config';
import {
    getTtsWindow,
    type TtsPlaybackActionHandlers,
    type TtsPlaybackStateSlice,
    type UseTtsPlaybackParams
} from './ttsPlaybackTypes';
import type { SharedTtsQueueItem } from './useVoiceManagement';

type UseTtsPlaybackActionsParams = Pick<
    UseTtsPlaybackParams,
    'ttsAudioRef' | 'ttsQueueRef' | 'ttsStatusRef' | 'ttsWorkerRef'
> &
    Pick<
        TtsPlaybackStateSlice,
        | 'currentMasterAudioBlobUrlRef'
        | 'isAudioDramaModeActiveRef'
        | 'isPlayingMasterSceneMp3Ref'
        | 'setIsAudioDramaModeActive'
        | 'setIsPlayingMasterSceneMp3'
        | 'setTtsCurrentChunkIndex'
        | 'setTtsQueue'
        | 'setTtsStatus'
        | 'ttsAbortControllersRef'
        | 'ttsAwaitedChunkRef'
        | 'ttsCadenceTimerRef'
        | 'ttsCurrentChunkIndexRef'
        | 'ttsPendingRequestsRef'
        | 'ttsWatchdogRef'
    >;

export function useTtsPlaybackActions(
    params: UseTtsPlaybackActionsParams
): TtsPlaybackActionHandlers {
    const {
        currentMasterAudioBlobUrlRef,
        isAudioDramaModeActiveRef,
        isPlayingMasterSceneMp3Ref,
        setIsAudioDramaModeActive,
        setIsPlayingMasterSceneMp3,
        setTtsCurrentChunkIndex,
        setTtsQueue,
        setTtsStatus,
        ttsAbortControllersRef,
        ttsAudioRef,
        ttsAwaitedChunkRef,
        ttsCadenceTimerRef,
        ttsCurrentChunkIndexRef,
        ttsPendingRequestsRef,
        ttsQueueRef,
        ttsStatusRef,
        ttsWatchdogRef,
        ttsWorkerRef
    } = params;

    const setTtsQueueAndRef = useCallback(
        (
            valOrFn:
                | SharedTtsQueueItem[]
                | ((prev: SharedTtsQueueItem[]) => SharedTtsQueueItem[])
        ) => {
            const next =
                typeof valOrFn === 'function' ? valOrFn(ttsQueueRef.current) : valOrFn;
            ttsQueueRef.current = next;
            setTtsQueue(next);
        },
        [ttsQueueRef]
    );
    const setTtsCurrentChunkIndexAndRef = useCallback((val: number) => {
        ttsCurrentChunkIndexRef.current = val;
        setTtsCurrentChunkIndex(val);
    }, []);
    const setTtsStatusAndRef = useCallback(
        (val: string) => {
            ttsStatusRef.current = val;
            setTtsStatus(val);
        },
        [ttsStatusRef]
    );
    const setIsAudioDramaModeActiveAndRef = useCallback((val: boolean) => {
        isAudioDramaModeActiveRef.current = val;
        setIsAudioDramaModeActive(val);
    }, []);

    const abortPendingTtsRequests = useCallback(
        (keepChunkIdx: number | null = null) => {
            const abortedIndices: number[] = [];
            ttsAbortControllersRef.current.forEach((ctrl, idx) => {
                if (keepChunkIdx !== null && idx === keepChunkIdx) return;
                try {
                    ctrl.abort();
                } catch {
                    // Ignore abort failures
                }
                ttsAbortControllersRef.current.delete(idx);
                ttsPendingRequestsRef.current.delete(idx);
                abortedIndices.push(idx);
            });
            ttsPendingRequestsRef.current.forEach((idx) => {
                if (keepChunkIdx !== null && idx === keepChunkIdx) return;
                ttsPendingRequestsRef.current.delete(idx);
                abortedIndices.push(idx);
            });
            if (
                abortedIndices.length > 0 &&
                Array.isArray(ttsQueueRef.current) &&
                ttsQueueRef.current.length > 0
            ) {
                setTtsQueueAndRef((prev) =>
                    prev.map((c, idx) =>
                        abortedIndices.includes(idx) && !c.audioUrl ? { ...c, status: 'idle' } : c
                    )
                );
            }
        },
        [ttsQueueRef, setTtsQueueAndRef]
    );

    const unlockBrowserAudioElement = useCallback(() => {
        const win = getTtsWindow();
        try {
            const Ctor = win.AudioContext || win.webkitAudioContext;
            if (Ctor) {
                if (!win._ellipsisAudioCtx) {
                    win._ellipsisAudioCtx = new Ctor();
                }
                if (win._ellipsisAudioCtx.state === 'suspended') {
                    win._ellipsisAudioCtx.resume().catch(() => {});
                }
            }
        } catch {
            // Ignore AudioContext unlock issues
        }

        try {
            if (!ttsAudioRef.current) {
                const primedAudio = new Audio();
                primedAudio.preload = 'auto';
                ttsAudioRef.current = primedAudio;
            }
            if (
                !win._ellipsisAudioUnlocked &&
                (!ttsAudioRef.current.src || ttsAudioRef.current.src === SILENT_WAV_DATA_URI) &&
                !isPlayingMasterSceneMp3Ref.current
            ) {
                ttsAudioRef.current.loop = true;
                ttsAudioRef.current.src = SILENT_WAV_DATA_URI;
                const p = ttsAudioRef.current.play();
                if (p && typeof p.then === 'function') {
                    p.then(() => {
                        win._ellipsisAudioUnlocked = true;
                    }).catch(() => {});
                }
            }
        } catch {
            // Ignore HTMLAudio unlock issues
        }
    }, [ttsAudioRef]);

    const clearTtsWatchdog = useCallback((resolvedIdx: number | null = null) => {
        if (resolvedIdx === null || resolvedIdx === ttsAwaitedChunkRef.current) {
            if (ttsWatchdogRef.current) {
                clearTimeout(ttsWatchdogRef.current);
                ttsWatchdogRef.current = null;
            }
            ttsAwaitedChunkRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => {
            abortPendingTtsRequests();
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                try {
                    window.speechSynthesis.cancel();
                } catch {
                    // Ignore speechSynthesis cancel failure
                }
            }
            if (ttsCadenceTimerRef.current) {
                clearTimeout(ttsCadenceTimerRef.current);
                ttsCadenceTimerRef.current = null;
            }
            if (ttsWatchdogRef.current) {
                clearTimeout(ttsWatchdogRef.current);
                ttsWatchdogRef.current = null;
            }
            if (currentMasterAudioBlobUrlRef.current) {
                try {
                    URL.revokeObjectURL(currentMasterAudioBlobUrlRef.current);
                } catch {
                    // Ignore revoke error
                }
                currentMasterAudioBlobUrlRef.current = null;
            }
            setIsPlayingMasterSceneMp3(false);
            isPlayingMasterSceneMp3Ref.current = false;
            if (ttsAudioRef.current) {
                ttsAudioRef.current.pause();
                ttsAudioRef.current = null;
            }
            if (ttsQueueRef.current) {
                ttsQueueRef.current.forEach((c) => {
                    if (c.audioUrl) {
                        try {
                            URL.revokeObjectURL(c.audioUrl);
                        } catch {
                            // Ignore revoke error
                        }
                    }
                });
            }
            if (ttsWorkerRef.current) {
                if (ttsWorkerRef.current._blobUrl) {
                    try {
                        URL.revokeObjectURL(ttsWorkerRef.current._blobUrl);
                    } catch {
                        // Ignore revoke error
                    }
                }
                ttsWorkerRef.current.terminate();
                ttsWorkerRef.current = null;
            }
        };
    }, [abortPendingTtsRequests, ttsAudioRef, ttsQueueRef, ttsWorkerRef]);

    return {
        setTtsQueueAndRef,
        setTtsCurrentChunkIndexAndRef,
        setTtsStatusAndRef,
        setIsAudioDramaModeActiveAndRef,
        abortPendingTtsRequests,
        unlockBrowserAudioElement,
        clearTtsWatchdog
    };
}
