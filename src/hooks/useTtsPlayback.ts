/**
 * @module hooks/useTtsPlayback
 * Unified 5-tier streaming TTS engine controller (System Voice -> Kokoro Web Worker ->
 * Breeze 2 -> Fish Drama-3 Per-Line -> Hybrid Fish Drama-3), stored offline MP3 synchronized timeline player, lookahead
 * buffering, automatic tier fallback, and scene-to-scene continuous playback.
 */

import { useEffect, useRef } from 'react';
import {
    getTtsWindow,
    type PlaySceneAudioOptions,
    type TtsPlaybackSharedState,
    type UseTtsPlaybackParams,
    type UseTtsPlaybackResult
} from './ttsPlaybackTypes';
import { useUiStore } from '@/stores/useUiStore';
import type { SharedTtsQueueItem } from './useVoiceManagement';
import { useTtsPlaybackActions } from './useTtsPlaybackActions';
import { useTtsPlaybackState } from './useTtsPlaybackState';
import { useTtsWorkerLifecycle } from './useTtsWorkerLifecycle';
import {
    createPrimeLookaheadBuffer,
    createSpeakChunkWithSpeechSynthesis,
    createStartTtsWatchdog,
    createUpdateAwaitedChunkTelemetry
} from './ttsQueueControl';
import { createRequestChunkAudio } from './ttsPlaybackEngine';
import { createResolveLiveTtsTier } from './ttsTierResolution';
import { createPlayAudioChunk, createSkipTtsChunk, createStopTtsPlayback } from './ttsTransport';
import { createChangeTtsVoice, createStartTtsFromProse } from './ttsSessionControl';
import { createAdvanceToNextAudioScene, createToggleTtsPlayPause } from './ttsPlaybackFlow';
import {
    createPlaySceneAudio,
    createPlayStoredOrLiveSceneAudio,
    createSkipAudioScene
} from './ttsSceneAudio';

/** Manages live streaming multi-tier TTS and offline master MP3 scene playback. */
export function useTtsPlayback(params: UseTtsPlaybackParams): UseTtsPlaybackResult {
    const {
        story,
        storyRef,
        setStory,
        selectedSequence,
        selectedScene,
        viewRef,
        getLlmKeys,
        showToast,
        readerSettingsRef,
        updateReaderSetting,
        flatStoryScenesRef,
        visibleScrollSceneRef,
        jumpToReaderScene,
        enterReaderMode,
        audioDramaSettings,
        audioDramaSettingsRef,
        sessionTtsTierCapRef,
        ttsProbeCacheRef,
        isAuditioningVoice,
        stopAuditionPlayback,
        availableSceneAudioMapRef,
        getSceneProseText,
        ttsStatusRef,
        ttsPlayingSceneRef,
        setIsFollowingAudio,
        isFollowingAudioRef,
        ttsQueueRef,
        ttsWorkerRef,
        ttsAudioRef
    } = params;

    const state = useTtsPlaybackState({
        showToast,
        getLlmKeys,
        isAuditioningVoice,
        ttsStatusRef
    });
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
        ttsAwaitedChunkRef,
        ttsCadenceTimerRef,
        ttsCurrentChunkIndexRef,
        ttsPendingRequestsRef,
        ttsWatchdogRef,
        setTtsActiveDevice,
        setTtsError,
        setTtsIsMiniPlayerVisible,
        setTtsProgress,
        ttsAutoPlayNextRef,
        ttsStatus,
        ttsProgress,
        ttsActiveDevice,
        ttsError,
        setTtsCurrentTime,
        ttsIsMiniPlayerVisible,
        ttsQueue,
        ttsCurrentChunkIndex,
        ttsCurrentTime,
        ttsDuration,
        ttsGeneratingElapsedSec,
        audioDramaActiveSpeaker,
        audioDramaActiveEmotion,
        isAudioDramaModeActive,
        audioPlaybackScope,
        setAudioPlaybackScope,
        isPlayingMasterSceneMp3,
        ttsPlayingScene,
        ttsResolvedSource,
        isTtsBusyOrPlaying,
        isAnyAudioPlaying,
    } = state;

    // The Reading Room shows it on the player, and a notice from before it is out of date by then.
    // Anywhere else there is no player to show it on.
    useEffect(() => {
        if (!ttsError) return;
        if (viewRef.current === 'reader') useUiStore.getState().dismissToast();
        else state.showToastRef.current(ttsError.title, 'warning', { durationMs: 0 });
    }, [ttsError, viewRef, state.showToastRef]);

    const actions = useTtsPlaybackActions({
        currentMasterAudioBlobUrlRef,
        isAudioDramaModeActiveRef,
        isPlayingMasterSceneMp3Ref,
        setIsAudioDramaModeActive,
        setIsPlayingMasterSceneMp3,
        setTtsCurrentChunkIndex,
        setTtsQueue,
        setTtsStatus,
        ttsAbortControllersRef,
        ttsAwaitedChunkRef,
        ttsCadenceTimerRef,
        ttsCurrentChunkIndexRef,
        ttsPendingRequestsRef,
        ttsWatchdogRef,
        ttsAudioRef,
        ttsQueueRef,
        ttsStatusRef,
        ttsWorkerRef
    });
    const { setTtsQueueAndRef, setTtsStatusAndRef, clearTtsWatchdog } = actions;

    // Late-bound circular call refs between queue playback, worker, watchdog, and scene advancement
    const changeTtsVoiceFnRef = useRef<(voiceId: string) => void>(() => {});
    const speakChunkWithSpeechSynthesisFnRef = useRef<(chunkIdx: number) => void>(() => {});
    const requestChunkAudioFnRef = useRef<
        (
            chunkIdx: number,
            directQueue?: SharedTtsQueueItem[] | null,
            forceAutoPlay?: boolean
        ) => void
    >(() => {});
    const primeLookaheadBufferFnRef = useRef<
        (centerIdx: number, directQueue?: SharedTtsQueueItem[] | null) => void
    >(() => {});
    const playAudioChunkFnRef = useRef<(chunkIdx: number, directUrl?: string | null) => void>(
        () => {}
    );
    const playSceneAudioFnRef = useRef<
        (
            targetSeq?: number | null,
            targetScene?: number | null,
            opts?: PlaySceneAudioOptions
        ) => Promise<void>
    >(async () => {});
    const advanceToNextAudioSceneFnRef = useRef<
        (fromSeq: number, fromScene: number, prevSourceMode?: string | null) => void
    >(() => {});

    const { getOrCreateTtsWorker, initTtsEngine } = useTtsWorkerLifecycle({
        setTtsActiveDevice,
        setTtsError,
        setTtsIsMiniPlayerVisible,
        setTtsProgress,
        ttsAutoPlayNextRef,
        ttsCadenceTimerRef,
        ttsCurrentChunkIndexRef,
        ttsPendingRequestsRef,
        setTtsQueueAndRef,
        setTtsStatusAndRef,
        showToastRef: state.showToastRef,
        clearTtsWatchdog,
        changeTtsVoiceFnRef,
        speakChunkWithSpeechSynthesisFnRef,
        requestChunkAudioFnRef,
        primeLookaheadBufferFnRef,
        playAudioChunkFnRef,
        readerSettingsRef,
        ttsQueueRef,
        ttsStatusRef,
        ttsWorkerRef
    });

    const winBridge = getTtsWindow();
    winBridge._ellipsisGetOrCreateTtsWorker = getOrCreateTtsWorker;
    winBridge._ellipsisInitTtsEngine = initTtsEngine;

    const shared: TtsPlaybackSharedState = {
        ...state,
        ...actions,
        changeTtsVoiceFnRef,
        speakChunkWithSpeechSynthesisFnRef,
        requestChunkAudioFnRef,
        primeLookaheadBufferFnRef,
        playAudioChunkFnRef,
        playSceneAudioFnRef,
        advanceToNextAudioSceneFnRef,
        story,
        storyRef,
        setStory,
        selectedSequence,
        selectedScene,
        viewRef,
        readerSettingsRef,
        updateReaderSetting,
        flatStoryScenesRef,
        visibleScrollSceneRef,
        jumpToReaderScene,
        enterReaderMode,
        audioDramaSettings,
        audioDramaSettingsRef,
        sessionTtsTierCapRef,
        ttsProbeCacheRef,
        isAuditioningVoice,
        stopAuditionPlayback,
        availableSceneAudioMapRef,
        getSceneProseText,
        ttsStatusRef,
        ttsPlayingSceneRef,
        setIsFollowingAudio,
        isFollowingAudioRef,
        ttsQueueRef,
        ttsWorkerRef,
        ttsAudioRef,
    };

    const startTtsWatchdog = createStartTtsWatchdog(shared);
    const speakChunkWithSpeechSynthesis = createSpeakChunkWithSpeechSynthesis(shared);
    speakChunkWithSpeechSynthesisFnRef.current = speakChunkWithSpeechSynthesis;
    const resolveLiveTtsTier = createResolveLiveTtsTier(shared);
    const updateAwaitedChunkTelemetry = createUpdateAwaitedChunkTelemetry(shared);
    const requestChunkAudio = createRequestChunkAudio(shared, {
        startTtsWatchdog,
        getOrCreateTtsWorker,
        updateAwaitedChunkTelemetry,
    });
    requestChunkAudioFnRef.current = requestChunkAudio;
    const primeLookaheadBuffer = createPrimeLookaheadBuffer(shared, { requestChunkAudio });
    primeLookaheadBufferFnRef.current = primeLookaheadBuffer;
    const playAudioChunk = createPlayAudioChunk(shared, {
        startTtsWatchdog,
        speakChunkWithSpeechSynthesis,
        updateAwaitedChunkTelemetry,
        requestChunkAudio,
        primeLookaheadBuffer,
    });
    playAudioChunkFnRef.current = playAudioChunk;
    const startTtsFromProse = createStartTtsFromProse(shared, {
        speakChunkWithSpeechSynthesis,
        getOrCreateTtsWorker,
        initTtsEngine,
        resolveLiveTtsTier,
        requestChunkAudio,
        primeLookaheadBuffer,
    });
    const stopTtsPlayback = createStopTtsPlayback(shared);
    const toggleTtsPlayPause = createToggleTtsPlayPause(shared, {
        speakChunkWithSpeechSynthesis,
        playAudioChunk,
        stopTtsPlayback,
    });
    const skipTtsChunk = createSkipTtsChunk(shared, {
        speakChunkWithSpeechSynthesis,
        playAudioChunk,
    });
    const changeTtsVoice = createChangeTtsVoice(shared, {
        speakChunkWithSpeechSynthesis,
        primeLookaheadBuffer,
    });
    changeTtsVoiceFnRef.current = changeTtsVoice;
    const advanceToNextAudioScene = createAdvanceToNextAudioScene(shared);
    advanceToNextAudioSceneFnRef.current = advanceToNextAudioScene;
    const playSceneAudio = createPlaySceneAudio(shared, {
        startTtsFromProse,
        advanceToNextAudioScene,
    });
    playSceneAudioFnRef.current = playSceneAudio;
    const skipAudioScene = createSkipAudioScene(shared, { playSceneAudio });
    const playStoredOrLiveSceneAudio = createPlayStoredOrLiveSceneAudio(shared, { playSceneAudio });

    return {
        ttsStatus,
        setTtsStatus,
        isTtsBusyOrPlaying,
        isAnyAudioPlaying,
        ttsProgress,
        ttsActiveDevice,
        ttsError,
        setTtsError,
        setTtsCurrentTime,
        requestChunkAudio,
        ttsIsMiniPlayerVisible,
        setTtsIsMiniPlayerVisible,
        ttsQueue,
        setTtsQueueAndRef,
        ttsCurrentChunkIndex,
        ttsCurrentTime,
        ttsDuration,
        ttsGeneratingElapsedSec,
        audioDramaActiveSpeaker,
        audioDramaActiveEmotion,
        isAudioDramaModeActive,
        audioPlaybackScope,
        setAudioPlaybackScope,
        isPlayingMasterSceneMp3,
        ttsPlayingScene,
        ttsResolvedSource,
        getOrCreateTtsWorker,
        initTtsEngine,
        startTtsFromProse,
        toggleTtsPlayPause,
        stopTtsPlayback,
        skipTtsChunk,
        changeTtsVoice,
        playSceneAudio,
        skipAudioScene,
        playStoredOrLiveSceneAudio
    };
}

export type {
    PlaySceneAudioOptions,
    ResolvedLiveTtsTierInfo,
    StartTtsSceneOverride,
    TtsPlayingSceneLocation,
    TtsResolvedSourceMeta,
    UseTtsPlaybackParams,
    UseTtsPlaybackResult
} from './ttsPlaybackTypes';
