/**
 * @module hooks/useTtsWorkerLifecycle
 * Sub-hook region C: Kokoro worker creation and TTS engine initialization
 * (hook positions 55-56), extracted verbatim from useTtsPlayback.
 */

import { useCallback } from 'react';
import { DEFAULT_TTS_MODELS, otherVoicesNotice, STORAGE_KEYS } from '@/config';
import { getHumanReadableTtsError } from '@/domain/audio';
import {
    clearKokoroModelCache,
    createKokoroWorker,
    type KokoroWorkerHandle
} from '@/services/audio';
import { getBestTtsDevice, getDeviceCapabilityTier, isMobileDevice } from '@/services/browser';
import {
    getTtsWindow,
    type GetOrCreateTtsWorkerFn,
    type InitTtsEngineFn,
    type TtsFnRefs,
    type TtsPlaybackActionHandlers,
    type TtsPlaybackSharedState,
    type TtsPlaybackStateSlice,
    type UseTtsPlaybackParams
} from './ttsPlaybackTypes';

type UseTtsWorkerLifecycleParams = Pick<
    UseTtsPlaybackParams,
    'readerSettingsRef' | 'ttsQueueRef' | 'ttsStatusRef' | 'ttsWorkerRef'
> &
    Pick<
        TtsPlaybackStateSlice,
        | 'setTtsActiveDevice'
        | 'setTtsError'
        | 'setTtsIsMiniPlayerVisible'
        | 'setTtsProgress'
        | 'ttsAutoPlayNextRef'
        | 'ttsCadenceTimerRef'
        | 'ttsCurrentChunkIndexRef'
        | 'ttsPendingRequestsRef'
    > &
    Pick<
        TtsPlaybackActionHandlers,
        'setTtsQueueAndRef' | 'setTtsStatusAndRef' | 'clearTtsWatchdog'
    > &
    Pick<TtsPlaybackSharedState, 'showToastRef'> &
    Pick<
        TtsFnRefs,
        | 'changeTtsVoiceFnRef'
        | 'speakChunkWithSpeechSynthesisFnRef'
        | 'requestChunkAudioFnRef'
        | 'primeLookaheadBufferFnRef'
        | 'playAudioChunkFnRef'
    >;

export function useTtsWorkerLifecycle(
    params: UseTtsWorkerLifecycleParams
): { getOrCreateTtsWorker: GetOrCreateTtsWorkerFn; initTtsEngine: InitTtsEngineFn } {
    const {
        changeTtsVoiceFnRef,
        clearTtsWatchdog,
        playAudioChunkFnRef,
        primeLookaheadBufferFnRef,
        readerSettingsRef,
        requestChunkAudioFnRef,
        setTtsActiveDevice,
        setTtsError,
        setTtsIsMiniPlayerVisible,
        setTtsProgress,
        setTtsQueueAndRef,
        setTtsStatusAndRef,
        showToastRef,
        speakChunkWithSpeechSynthesisFnRef,
        ttsAutoPlayNextRef,
        ttsCadenceTimerRef,
        ttsCurrentChunkIndexRef,
        ttsPendingRequestsRef,
        ttsQueueRef,
        ttsStatusRef,
        ttsWorkerRef
    } = params;

    const getOrCreateTtsWorker = useCallback((): KokoroWorkerHandle | null => {
        if (ttsWorkerRef.current) return ttsWorkerRef.current;
        const win = getTtsWindow();
        const tell = (error: unknown) => {
            // With nothing being read aloud it is a recording that failed, and that says so itself.
            if (ttsQueueRef.current.length === 0) {
                setTtsStatusAndRef('idle');
                return;
            }
            setTtsError(getHumanReadableTtsError(error, 'kokoro'));
            setTtsStatusAndRef('error');
        };
        /** On a phone the device reads on by itself. */
        const isReadByDevice = (): boolean => {
            const isReading = ttsQueueRef.current.length > 0;
            if (!isReading || !isMobileDevice() || readerSettingsRef.current.ttsVoice === 'system_native') return false;
            changeTtsVoiceFnRef.current('system_native');
            showToastRef.current(otherVoicesNotice(1, 0), 'info');
            const lineIdx = ttsCurrentChunkIndexRef.current;
            if (ttsQueueRef.current[lineIdx]) {
                speakChunkWithSpeechSynthesisFnRef.current(lineIdx);
            } else {
                setTtsStatusAndRef('idle');
                setTtsIsMiniPlayerVisible(false);
            }
            return true;
        };
        try {
            const worker = createKokoroWorker();
            worker.onmessage = (
                e: MessageEvent<{
                    id?: string;
                    type?: string;
                    payload?: { chunkIndex: number; wavBuffer: ArrayBuffer };
                    error?: string;
                    status?: string;
                    progress?: number;
                    device?: string;
                }>
            ) => {
                if (e.data?.id && String(e.data.id).startsWith('ad_')) return;

                const { type, payload, error, status, progress, device } = e.data || {};
                if (type === 'status') {
                    if (status) setTtsStatusAndRef(status);
                    if (typeof progress === 'number') setTtsProgress(progress);
                } else if (type === 'progress') {
                    if (typeof progress === 'number') setTtsProgress(progress);
                } else if (type === 'pong') {
                    // Worker responded to health check ping
                } else if (type === 'ready') {
                    win._ellipsisKokoroModelReady = true;
                    win._ellipsisKokoroInitializing = false;
                    setTtsProgress(100);
                    setTtsActiveDevice(device || 'wasm');
                    setTtsError(null);
                    if (ttsAutoPlayNextRef.current) {
                        setTtsStatusAndRef('generating');
                        const idx = ttsCurrentChunkIndexRef.current;
                        requestChunkAudioFnRef.current(idx);
                        primeLookaheadBufferFnRef.current(idx);
                    } else {
                        setTtsStatusAndRef('ready');
                    }
                } else if (type === 'chunk_audio' && payload) {
                    const { chunkIndex, wavBuffer } = payload;
                    clearTtsWatchdog(chunkIndex);
                    ttsPendingRequestsRef.current.delete(chunkIndex);
                    const blob = new Blob([wavBuffer], { type: 'audio/wav' });
                    const audioUrl = URL.createObjectURL(blob);

                    setTtsQueueAndRef((prev) => {
                        const nextQ = [...prev];
                        if (nextQ[chunkIndex]) {
                            nextQ[chunkIndex] = {
                                ...nextQ[chunkIndex],
                                audioUrl,
                                blob,
                                status: 'ready'
                            };
                        }
                        return nextQ;
                    });

                    if (
                        chunkIndex === ttsCurrentChunkIndexRef.current &&
                        (ttsStatusRef.current === 'generating' || ttsAutoPlayNextRef.current) &&
                        !ttsCadenceTimerRef.current
                    ) {
                        ttsAutoPlayNextRef.current = false;
                        playAudioChunkFnRef.current(chunkIndex, audioUrl);
                    }
                } else if (type === 'error') {
                    win._ellipsisKokoroInitializing = false;
                    clearTtsWatchdog();
                    console.error('Kokoro TTS Worker error:', error);
                    if (!isReadByDevice()) tell(error);
                }
            };
            worker.onerror = (wErr) => {
                win._ellipsisKokoroInitializing = false;
                clearTtsWatchdog();
                console.error('Worker lifecycle error:', wErr);
                if (!isReadByDevice()) tell(wErr);
            };
            ttsWorkerRef.current = worker;
            return worker;
        } catch (err) {
            console.error('Failed to create Kokoro Worker:', err);
            tell(err);
            return null;
        }
    }, [
        clearTtsWatchdog,
        readerSettingsRef,
        setTtsQueueAndRef,
        setTtsStatusAndRef,
        ttsQueueRef,
        ttsStatusRef,
        ttsWorkerRef
    ]);

    const initTtsEngine = useCallback(
        async (forceDevice: string | null = null): Promise<boolean> => {
            if (readerSettingsRef.current.ttsVoice === 'system_native') {
                setTtsError(null);
                setTtsActiveDevice('system');
                setTtsProgress(100);
                setTtsStatusAndRef('ready');
                return true;
            }

            const targetDevice = forceDevice || getBestTtsDevice();
            const tier = getDeviceCapabilityTier();
            const targetDtype =
                tier === 'mobile-constrained' ? 'q4' : readerSettingsRef.current.ttsDtype || 'q8';

            if (typeof window !== 'undefined' && window.localStorage) {
                const lastDtype = window.localStorage.getItem(STORAGE_KEYS.kokoroLastDtype);
                if (lastDtype !== targetDtype) {
                    try {
                        await clearKokoroModelCache();
                    } catch {
                        // Ignore CacheStorage errors
                    }
                    window.localStorage.setItem(STORAGE_KEYS.kokoroLastDtype, targetDtype);
                }
            }

            setTtsError(null);
            setTtsStatusAndRef('loading-library');
            setTtsProgress(5);

            const worker = getOrCreateTtsWorker();
            if (!worker) return false;

            worker.postMessage({
                type: 'init',
                payload: {
                    modelId: DEFAULT_TTS_MODELS.kokoro,
                    dtype: targetDtype,
                    device: targetDevice,
                    voice: readerSettingsRef.current.ttsVoice || 'af_heart'
                }
            });
            return true;
        },
        [getOrCreateTtsWorker, readerSettingsRef, setTtsStatusAndRef]
    );

    return { getOrCreateTtsWorker, initTtsEngine };
}
