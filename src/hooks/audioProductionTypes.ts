/**
 * @module hooks/audioProductionTypes
 * Public contracts for audio production: scene freshness/status results,
 * story audio summary, scene-generation
 * options, and the useAudioProduction parameter/result interfaces.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AudioDramaSettings } from '@/config';
import type { AudioRun } from '@/domain/story';
import type { ExportedSceneAudioResult, KokoroWorkerHandle } from '@/services/audio';
import {
    studioCacheStore,
    type AudioStore,
    type SceneAudioMeta,
    type SequenceAudioMeta
} from '@/services/storage';
import type {
    AudioStoryRecord,
    RequestConfirmDialogOptions,
    SharedTtsQueueItem,
    ToastOptionsLike
} from './useVoiceManagement';

export interface SceneAudioStatusInfo {
    status: 'none' | 'stale' | 'ready';
    meta: SceneAudioMeta | null;
    reason?: string | null;
}

export interface StoryAudioSummaryInfo {
    readyCount: number;
    staleCount: number;
    totalDrafted: number;
    totalScenes: number;
    /** Written scenes without audio that matches their text, and the words in them. */
    scenesToRecord: number;
    wordsToRecord: number;
}

export interface GenerateAndStoreSceneAudioOptions {
    triggerDownload?: boolean;
    forceRegenerate?: boolean;
    forceRerender?: boolean;
    forceRecalibrate?: boolean;
    deferFinalize?: boolean;
    onProgress?: ((event: Record<string, unknown>) => void) | null;
    signal?: AbortSignal | null;
    storyOverride?: AudioStoryRecord | null;
}

export interface DeferredGenerateSceneAudioResult {
    deferred: true;
    totalChunks: number;
    finalize: () => Promise<ExportedSceneAudioResult>;
}

export interface UseAudioProductionParams {
    story: AudioStoryRecord | null | undefined;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    setStory: Dispatch<SetStateAction<AudioStoryRecord | null>>;
    selectedSequence: number | null;
    selectedScene: number | null;
    audioDramaSettings: AudioDramaSettings;
    audioDramaSettingsRef: MutableRefObject<AudioDramaSettings>;
    getLlmKeys: () => { apiKey: string; openRouterKey: string };
    showToast: (
        message: string,
        variant?: 'success' | 'error' | 'info' | 'warning',
        options?: ToastOptionsLike | null
    ) => void;
    requestConfirm: (options: RequestConfirmDialogOptions) => Promise<boolean | string> | boolean;
    setLoading: Dispatch<SetStateAction<boolean>>;
    setLoadingStep: Dispatch<SetStateAction<string>>;
    continuousAutopilot: boolean;
    ttsWorkerRef: MutableRefObject<KokoroWorkerHandle | null>;
    ttsQueueRef: MutableRefObject<SharedTtsQueueItem[]>;
    stopTtsPlaybackRef: MutableRefObject<() => void>;
    availableSceneAudioMapRef: MutableRefObject<Record<string, SceneAudioMeta>>;
    setAudioAutopilotProgress: Dispatch<SetStateAction<AudioRun | null>>;
}

export interface UseAudioProductionResult {
    availableSceneAudioMap: Record<string, SceneAudioMeta>;
    setAvailableSceneAudioMap: Dispatch<SetStateAction<Record<string, SceneAudioMeta>>>;
    availableSceneAudioMapRef: MutableRefObject<Record<string, SceneAudioMeta>>;
    availableSequenceAudioMap: Record<string, SequenceAudioMeta>;
    setAvailableSequenceAudioMap: Dispatch<SetStateAction<Record<string, SequenceAudioMeta>>>;
    refreshAvailableSceneAudio: (targetStoryId?: string) => Promise<void>;
    getSceneProseText: (
        storyObj: AudioStoryRecord | null | undefined,
        seqIdx: number,
        sceneIdx: number
    ) => string;
    getSceneAudioStatus: (seqIdx: number, sceneIdx: number) => SceneAudioStatusInfo;
    storyAudioSummary: StoryAudioSummaryInfo;
    isExportingSceneAudio: boolean;
    isExportingSequenceAudio: boolean;
    isExportingStoryAudio: boolean;
    isRegeneratingSceneAudio: boolean;
    isAudioAutopilotRunning: boolean;
    setIsAudioAutopilotRunning: Dispatch<SetStateAction<boolean>>;
    isAudioAutopilotRunningRef: MutableRefObject<boolean>;
    isAudioAutopilotQueued: boolean;
    setIsAudioAutopilotQueued: Dispatch<SetStateAction<boolean>>;
    isAudioAutopilotQueuedRef: MutableRefObject<boolean>;
    generateAndStoreSceneAudio: (
        seqIdx: number,
        sceneIdx: number,
        options?: GenerateAndStoreSceneAudioOptions
    ) => Promise<ExportedSceneAudioResult | DeferredGenerateSceneAudioResult>;
    handleDownloadSceneAudio: (seqIdx?: number | null, sceneIdx?: number | null) => Promise<void>;
    handleRegenerateSceneAudio: (
        seqIdx?: number | null,
        sceneIdx?: number | null
    ) => Promise<void>;
    handleDownloadSequenceAudio: (seqIdx?: number | null) => Promise<void>;
    handleDownloadStoryAudio: () => Promise<void>;
    clearStoryTtsArtifacts: (targetStoryId: string) => Promise<void>;
    handleToggleAudioAutopilot: () => void;
}

interface AudioPipelineWindowGlobals {
    audioStore?: AudioStore;
    studioCacheStore?: typeof studioCacheStore;
    logAudioDramaPipelineStageComplete?: (
        stageKey: string,
        stageTitle: string,
        details?: unknown,
        meta?: Record<string, unknown>
    ) => void;
    logAudioDramaPipelineStageError?: (
        stageKey: string,
        stageTitle: string,
        error: unknown,
        details?: unknown,
        meta?: Record<string, unknown>
    ) => void;
}

const getWindowGlobals = (): AudioPipelineWindowGlobals =>
    typeof window !== 'undefined' ? (window as unknown as AudioPipelineWindowGlobals) : {};

export { getWindowGlobals };
export type { AudioPipelineWindowGlobals };
