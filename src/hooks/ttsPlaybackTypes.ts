/**
 * @module hooks/ttsPlaybackTypes
 * Shared type contracts for the useTtsPlayback split: the published
 * interfaces and window helpers (verbatim from the original module), plus
 * the shared playback state, action handler, and sibling function types
 * consumed by the extracted sub-hooks and factories.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { type AudioDramaSettings, type ReaderSettings } from '@/config';
import {
    buildEstimatedCueTimeline,
    chunkNovelProseForDrama3,
    type HumanReadableTtsError
} from '@/domain/audio';
import { type KokoroWorkerHandle } from '@/services/audio';
import { type AudioStore, type SceneAudioMeta } from '@/services/storage';
import type { SceneAudioFreshnessResult } from './useAudioProduction';
import type { FlatReaderSceneItem } from './useReaderController';
import type {
    AudioStoryRecord,
    SharedTtsQueueItem,
    ToastOptionsLike,
    TtsProbeCacheEntry
} from './useVoiceManagement';

export interface TtsPlayingSceneLocation {
    seqIdx: number;
    sceneIdx: number;
}

export interface TtsResolvedSourceMeta {
    mode: 'live' | 'stored';
    tier: number | null;
    backend: string;
    engineLabel: string;
    sceneKey: string;
}

export interface ResolvedLiveTtsTierInfo {
    tier: number;
    backend: string;
    engineLabel: string;
    demotedFrom: number | null;
    demotedFromLabel: string | null;
}

export interface PlaySceneAudioOptions {
    autoplay?: boolean;
    follow?: boolean;
    isAutoAdvance?: boolean;
    prevSourceMode?: string | null;
    enterReader?: boolean;
}

export interface StartTtsSceneOverride {
    seqIdx?: number;
    sceneIdx?: number;
    resolvedTierInfo?: ResolvedLiveTtsTierInfo;
    isAutoAdvance?: boolean;
    prevSourceMode?: string | null;
    suppressDemoteToast?: boolean;
}

export interface UseTtsPlaybackParams {
    story: AudioStoryRecord | null | undefined;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    setStory: Dispatch<SetStateAction<AudioStoryRecord | null>>;
    selectedSequence: number | null;
    selectedScene: number | null;
    viewRef: MutableRefObject<string>;
    getLlmKeys: () => { apiKey: string; openRouterKey: string };
    showToast: (
        message: string,
        variant?: 'success' | 'error' | 'info' | 'warning',
        options?: ToastOptionsLike | null
    ) => void;
    readerSettings: ReaderSettings;
    readerSettingsRef: MutableRefObject<ReaderSettings>;
    updateReaderSetting: <K extends keyof ReaderSettings>(
        key: K,
        val: ReaderSettings[K]
    ) => void;
    flatStoryScenesRef: MutableRefObject<FlatReaderSceneItem[]>;
    visibleScrollSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    jumpToReaderScene: (
        seqIdx: number,
        sceneIdx: number,
        direction?: 'next' | 'prev',
        bypassFollowBreak?: boolean
    ) => void;
    enterReaderMode: (seqIdx?: number | null, sceneIdx?: number | null) => void;
    audioDramaSettings: AudioDramaSettings;
    audioDramaSettingsRef: MutableRefObject<AudioDramaSettings>;
    sessionTtsTierCapRef: MutableRefObject<number | null>;
    ttsProbeCacheRef: MutableRefObject<TtsProbeCacheEntry | null>;
    isAuditioningVoice: boolean;
    stopAuditionPlayback: () => void;
    availableSceneAudioMapRef: MutableRefObject<Record<string, SceneAudioMeta>>;
    getSceneProseText: (
        storyObj: AudioStoryRecord | null | undefined,
        seqIdx: number,
        sceneIdx: number
    ) => string;
    isStoredSceneAudioFresh: (
        metaOrRecord:
            | { textHash?: string; voiceSigHash?: string; updatedAt?: number }
            | null
            | undefined,
        proseText: string,
        storyObj?: AudioStoryRecord | null,
        settingsObj?: AudioDramaSettings
    ) => SceneAudioFreshnessResult;
    ttsStatusRef: MutableRefObject<string>;
    ttsPlayingSceneRef: MutableRefObject<TtsPlayingSceneLocation | null>;
    setIsFollowingAudio: Dispatch<SetStateAction<boolean>>;
    isFollowingAudioRef: MutableRefObject<boolean>;
    ttsQueueRef: MutableRefObject<SharedTtsQueueItem[]>;
    ttsWorkerRef: MutableRefObject<KokoroWorkerHandle | null>;
    ttsAudioRef: MutableRefObject<HTMLAudioElement | null>;
}

export interface UseTtsPlaybackResult {
    ttsStatus: string;
    setTtsStatus: Dispatch<SetStateAction<string>>;
    isTtsBusyOrPlaying: boolean;
    isAnyAudioPlaying: boolean;
    ttsProgress: number;
    ttsStatusMessage: string;
    ttsActiveDevice: string | null;
    ttsError: string | HumanReadableTtsError | null;
    setTtsError: Dispatch<SetStateAction<string | HumanReadableTtsError | null>>;
    setTtsCurrentTime: Dispatch<SetStateAction<number>>;
    requestChunkAudio: (
        chunkIdx: number,
        directQueue?: SharedTtsQueueItem[] | null,
        forceAutoPlay?: boolean
    ) => void;
    ttsIsMiniPlayerVisible: boolean;
    setTtsIsMiniPlayerVisible: Dispatch<SetStateAction<boolean>>;
    ttsQueue: SharedTtsQueueItem[];
    setTtsQueueAndRef: (
        valOrFn: SharedTtsQueueItem[] | ((prev: SharedTtsQueueItem[]) => SharedTtsQueueItem[])
    ) => void;
    ttsCurrentChunkIndex: number;
    ttsCurrentTime: number;
    ttsDuration: number;
    ttsGeneratingElapsedSec: number;
    audioDramaActiveSpeaker: string | null;
    audioDramaActiveEmotion: string | null;
    isAudioDramaModeActive: boolean;
    audioPlaybackScope: string;
    setAudioPlaybackScope: Dispatch<SetStateAction<string>>;
    isPlayingMasterSceneMp3: boolean;
    ttsPlayingScene: TtsPlayingSceneLocation | null;
    ttsResolvedSource: TtsResolvedSourceMeta | null;
    getOrCreateTtsWorker: () => KokoroWorkerHandle | null;
    initTtsEngine: (forceDevice?: string | null) => Promise<boolean>;
    startTtsFromProse: (
        proseText: string | Record<string, unknown>,
        startChunkIdx?: number,
        sceneOverride?: StartTtsSceneOverride | null
    ) => Promise<void>;
    toggleTtsPlayPause: (proseOverride?: string | null) => void;
    stopTtsPlayback: () => void;
    skipTtsChunk: (delta: number) => void;
    changeTtsVoice: (newVoiceId: string) => void;
    playSceneAudio: (
        targetSeq?: number | null,
        targetScene?: number | null,
        opts?: PlaySceneAudioOptions
    ) => Promise<void>;
    skipAudioScene: (delta: number) => void;
    playStoredOrLiveSceneAudio: (
        targetSeq?: number | null,
        targetScene?: number | null,
        scopeOrOpts?: PlaySceneAudioOptions | null
    ) => Promise<void>;
}

interface TtsWindowGlobals {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
    _ellipsisAudioCtx?: AudioContext;
    _ellipsisAudioUnlocked?: boolean;
    _ellipsisKokoroModelReady?: boolean;
    _ellipsisKokoroInitializing?: boolean;
    _ellipsisTtsPlaybackRate?: number;
    _ellipsisTtsMobileWarned?: boolean;
    _ellipsisGetOrCreateTtsWorker?: () => KokoroWorkerHandle | null;
    _ellipsisInitTtsEngine?: (forceDevice?: string | null) => Promise<boolean>;
    chunkNovelProseForDrama3?: typeof chunkNovelProseForDrama3;
    buildEstimatedCueTimeline?: typeof buildEstimatedCueTimeline;
    audioStore?: AudioStore;
}

export const getTtsWindow = (): TtsWindowGlobals =>
    typeof window !== 'undefined' ? (window as unknown as TtsWindowGlobals) : {};

export interface TtsFnRefs {
    changeTtsVoiceFnRef: MutableRefObject<(voiceId: string) => void>;
    speakChunkWithSpeechSynthesisFnRef: MutableRefObject<(chunkIdx: number) => void>;
    requestChunkAudioFnRef: MutableRefObject<
        (chunkIdx: number, directQueue?: SharedTtsQueueItem[] | null, forceAutoPlay?: boolean) => void
    >;
    primeLookaheadBufferFnRef: MutableRefObject<
        (centerIdx: number, directQueue?: SharedTtsQueueItem[] | null) => void
    >;
    playAudioChunkFnRef: MutableRefObject<(chunkIdx: number, directUrl?: string | null) => void>;
    playSceneAudioFnRef: MutableRefObject<
        (
            targetSeq?: number | null,
            targetScene?: number | null,
            opts?: PlaySceneAudioOptions
        ) => Promise<void>
    >;
    advanceToNextAudioSceneFnRef: MutableRefObject<
        (fromSeq: number, fromScene: number, prevSourceMode?: string | null) => void
    >;
}

// The 20 region-A outputs consumed by the B/C sub-hooks (= B14 ∪ C9). Its
// 4 B-only extras (setIsAudioDramaModeActive, setTtsCurrentChunkIndex,
// setTtsQueue, setTtsStatus) ride along in shared via the ...state spread.
export interface TtsPlaybackStateSlice {
    currentMasterAudioBlobUrlRef: MutableRefObject<string | null>;
    isAudioDramaModeActiveRef: MutableRefObject<boolean>;
    isPlayingMasterSceneMp3Ref: MutableRefObject<boolean>;
    setIsAudioDramaModeActive: Dispatch<SetStateAction<boolean>>;
    setIsPlayingMasterSceneMp3: Dispatch<SetStateAction<boolean>>;
    setTtsActiveDevice: Dispatch<SetStateAction<string | null>>;
    setTtsCurrentChunkIndex: Dispatch<SetStateAction<number>>;
    setTtsError: Dispatch<SetStateAction<string | HumanReadableTtsError | null>>;
    setTtsIsMiniPlayerVisible: Dispatch<SetStateAction<boolean>>;
    setTtsProgress: Dispatch<SetStateAction<number>>;
    setTtsQueue: Dispatch<SetStateAction<SharedTtsQueueItem[]>>;
    setTtsStatus: Dispatch<SetStateAction<string>>;
    setTtsStatusMessage: Dispatch<SetStateAction<string>>;
    ttsAbortControllersRef: MutableRefObject<Map<number, AbortController>>;
    ttsAutoPlayNextRef: MutableRefObject<boolean>;
    ttsAwaitedChunkRef: MutableRefObject<number | null>;
    ttsCadenceTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
    ttsCurrentChunkIndexRef: MutableRefObject<number>;
    ttsPendingRequestsRef: MutableRefObject<Set<number>>;
    ttsWatchdogRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
}

export interface TtsPlaybackActionHandlers {
    setTtsQueueAndRef: (
        valOrFn: SharedTtsQueueItem[] | ((prev: SharedTtsQueueItem[]) => SharedTtsQueueItem[])
    ) => void;
    setTtsCurrentChunkIndexAndRef: (val: number) => void;
    setTtsStatusAndRef: (val: string) => void;
    setIsAudioDramaModeActiveAndRef: (val: boolean) => void;
    abortPendingTtsRequests: (keepChunkIdx?: number | null) => void;
    unlockBrowserAudioElement: () => void;
    clearTtsWatchdog: (resolvedIdx?: number | null) => void;
}

// 69 consumed fields: 28 params + 27 region-A outputs (20 via the state
// slice + 11 explicit below) + 7 action handlers + 7 fn refs. Spread-derived
// properties are exempt from excess-property checking, so the orchestrator's
// {...state, ...actions, ...} literal may carry extras harmlessly.
export type TtsPlaybackSharedState = Pick<
    UseTtsPlaybackParams,
    | 'audioDramaSettings'
    | 'audioDramaSettingsRef'
    | 'availableSceneAudioMapRef'
    | 'enterReaderMode'
    | 'flatStoryScenesRef'
    | 'getSceneProseText'
    | 'isAuditioningVoice'
    | 'isFollowingAudioRef'
    | 'isStoredSceneAudioFresh'
    | 'jumpToReaderScene'
    | 'readerSettingsRef'
    | 'selectedScene'
    | 'selectedSequence'
    | 'sessionTtsTierCapRef'
    | 'setIsFollowingAudio'
    | 'setStory'
    | 'stopAuditionPlayback'
    | 'story'
    | 'storyRef'
    | 'ttsAudioRef'
    | 'ttsPlayingSceneRef'
    | 'ttsProbeCacheRef'
    | 'ttsQueueRef'
    | 'ttsStatusRef'
    | 'ttsWorkerRef'
    | 'updateReaderSetting'
    | 'viewRef'
    | 'visibleScrollSceneRef'
> &
    TtsPlaybackStateSlice &
    TtsPlaybackActionHandlers &
    TtsFnRefs & {
        getLlmKeysRef: MutableRefObject<UseTtsPlaybackParams['getLlmKeys']>;
        setAudioDramaActiveEmotion: Dispatch<SetStateAction<string | null>>;
        setAudioDramaActiveSpeaker: Dispatch<SetStateAction<string | null>>;
        setTtsCurrentTime: Dispatch<SetStateAction<number>>;
        setTtsDuration: Dispatch<SetStateAction<number>>;
        setTtsPlayingScene: Dispatch<SetStateAction<TtsPlayingSceneLocation | null>>;
        setTtsResolvedSource: Dispatch<SetStateAction<TtsResolvedSourceMeta | null>>;
        showToastRef: MutableRefObject<UseTtsPlaybackParams['showToast']>;
        ttsResolvedSourceRef: MutableRefObject<TtsResolvedSourceMeta | null>;
        ttsSessionIdRef: MutableRefObject<number>;
        ttsStatus: string;
    };

// The 11 public fn aliases derive from UseTtsPlaybackResult (single source of
// truth); the 7 internal ones are explicit aliases of the closure signatures.
export type RequestChunkAudioFn = UseTtsPlaybackResult['requestChunkAudio'];
export type GetOrCreateTtsWorkerFn = UseTtsPlaybackResult['getOrCreateTtsWorker'];
export type InitTtsEngineFn = UseTtsPlaybackResult['initTtsEngine'];
export type StartTtsFromProseFn = UseTtsPlaybackResult['startTtsFromProse'];
export type StopTtsPlaybackFn = UseTtsPlaybackResult['stopTtsPlayback'];
export type ToggleTtsPlayPauseFn = UseTtsPlaybackResult['toggleTtsPlayPause'];
export type SkipTtsChunkFn = UseTtsPlaybackResult['skipTtsChunk'];
export type ChangeTtsVoiceFn = UseTtsPlaybackResult['changeTtsVoice'];
export type PlaySceneAudioFn = UseTtsPlaybackResult['playSceneAudio'];
export type SkipAudioSceneFn = UseTtsPlaybackResult['skipAudioScene'];
export type PlayStoredOrLiveSceneAudioFn = UseTtsPlaybackResult['playStoredOrLiveSceneAudio'];

export type StartTtsWatchdogFn = (awaitedIdx: number) => void;
export type SpeakChunkWithSpeechSynthesisFn = (chunkIdx: number) => void;
export type ResolveLiveTtsTierFn = (
    desiredTierOverride?: number | null
) => Promise<ResolvedLiveTtsTierInfo>;
export type UpdateAwaitedChunkTelemetryFn = (
    chunkIdx: number,
    queueArr?: SharedTtsQueueItem[] | null
) => void;
export type PrimeLookaheadBufferFn = (
    centerIdx: number,
    directQueue?: SharedTtsQueueItem[] | null
) => void;
export type PlayAudioChunkFn = (chunkIdx: number, directUrl?: string | null) => void;
export type AdvanceToNextAudioSceneFn = (
    fromSeq: number,
    fromScene: number,
    prevSourceMode?: string | null
) => void;
