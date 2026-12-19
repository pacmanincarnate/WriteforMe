/**
 * @module hooks/useTtsWorkerLifecycle
 * Sub-hook region C: Kokoro worker creation and TTS engine initialization
 * (hook positions 55-56), extracted verbatim from useTtsPlayback.
 */

import { useCallback } from 'react';
import { DEFAULT_TTS_MODELS, STORAGE_KEYS } from '@/config';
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
        | 'setTtsStatusMessage'
        | 'ttsAutoPlayNextRef'
        | 'ttsCadenceTimerRef'
        | 'ttsCurrentChunkIndexRef'
        | 'ttsPendingRequestsRef'
    > &
    Pick<
        TtsPlaybackActionHandlers,
        'setTtsQueueAndRef' | 'setTtsStatusAndRef' | 'clearTtsWatchdog'
    > &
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
        setTtsStatusMessage,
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
                    message?: string;
                    device?: string;
                }>
            ) => {
                if (e.data?.id && String(e.data.id).startsWith('ad_')) return;

                const { type, payload, error, status, progress, message, device } = e.data || {};
                if (type === 'status') {
                    if (status) setTtsStatusAndRef(status);
                    if (typeof progress === 'number') setTtsProgress(progress);
                    if (message) setTtsStatusMessage(message);
                } else if (type === 'progress') {
                    if (typeof progress === 'number') setTtsProgress(progress);
                    if (message) setTtsStatusMessage(message);
                } else if (type === 'pong') {
                    // Worker responded to health check ping
                } else if (type === 'ready') {
                    win._ellipsisKokoroModelReady = true;
                    win._ellipsisKokoroInitializing = false;
                    setTtsProgress(100);
                    setTtsActiveDevice(device || 'wasm');
                    setTtsStatusMessage(
                        message || `Kokoro TTS ready (${(device || 'wasm').toUpperCase()})`
                    );
                    setTtsError(null);
                    if (ttsAutoPlayNextRef.current) {
                        setTtsStatusAndRef('generating');
                        setTtsStatusMessage('Synthesizing audio...');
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
                    const fallbackIdx = ttsCurrentChunkIndexRef.current;
                    if (
                        isMobileDevice() &&
                        readerSettingsRef.current.ttsVoice !== 'system_native'
                    ) {
                        changeTtsVoiceFnRef.current('system_native');
                        setTtsError(
                            'Switched to System Voice (neural engine unavailable on this device)'
                        );
                        setTtsStatusAndRef('error');
                        if (ttsQueueRef.current.length > 0 && ttsQueueRef.current[fallbackIdx]) {
                            speakChunkWithSpeechSynthesisFnRef.current(fallbackIdx);
                        } else {
                            setTtsIsMiniPlayerVisible(false);
                        }
                    } else {
                        setTtsError(error || 'Kokoro TTS inference error');
                        setTtsStatusAndRef('error');
                    }
                }
            };
            worker.onerror = (wErr) => {
                win._ellipsisKokoroInitializing = false;
                clearTtsWatchdog();
                console.error('Worker lifecycle error:', wErr);
                if (isMobileDevice() && readerSettingsRef.current.ttsVoice !== 'system_native') {
                    changeTtsVoiceFnRef.current('system_native');
                    setTtsError(
                        'Switched to System Voice (neural engine unavailable on this device)'
                    );
                    setTtsStatusAndRef('error');
                    const fallbackIdx = ttsCurrentChunkIndexRef.current;
                    if (ttsQueueRef.current.length > 0 && ttsQueueRef.current[fallbackIdx]) {
                        speakChunkWithSpeechSynthesisFnRef.current(fallbackIdx);
                    } else {
                        setTtsIsMiniPlayerVisible(false);
                    }
                } else {
                    const msg =
                        wErr && wErr.message
                            ? wErr.message
                            : 'TTS Worker error. If running directly from file://, consider using a local server (e.g. node server.js or Live Server).';
                    setTtsError(msg);
                    setTtsStatusAndRef('error');
                }
            };
            ttsWorkerRef.current = worker;
            return worker;
        } catch (err) {
            console.error('Failed to create Kokoro Worker:', err);
            const message = err instanceof Error ? err.message : 'Worker initialization failed';
            setTtsError(message);
            setTtsStatusAndRef('error');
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
                setTtsStatusMessage('System Voice ready (Device Native)');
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
            setTtsStatusMessage('Initializing Kokoro ML environment...');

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
