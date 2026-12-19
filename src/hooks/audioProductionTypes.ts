/**
 * @module hooks/audioProductionTypes
 * Public contracts for audio production: scene freshness/status results,
 * story audio summary, autopilot progress/error state, scene-generation
 * options, and the useAudioProduction parameter/result interfaces.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AudioDramaSettings } from '@/config';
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

export interface SceneAudioFreshnessResult {
    fresh: boolean;
    reason: string | null;
}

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
}

export interface AudioAutopilotErrorEntry {
    sceneLabel: string;
    message: string;
    timestamp: string;
}

export interface AudioAutopilotLastCompletedScene {
    seqIdx: number;
    sceneIdx: number;
    label: string;
    seqTitle: string;
    sceneTitle: string;
    durationSec: number;
    sizeBytes: number;
    cueCount: number;
    updatedAt: number;
}

export interface AudioAutopilotProgressState {
    status: 'running' | 'paused' | 'complete';
    startedAt: number;
    totalEligibleScenes: number;
    alreadyCachedScenes: number;
    generatedScenes: number;
    failedScenes: number;
    currentSceneOrder: number;
    currentSeqIdx: number | null;
    currentSceneIdx: number | null;
    currentSeqTitle: string | null;
    currentSceneTitle: string | null;
    currentSceneLabel: string | null;
    activeStageId: string;
    stageLabel: string;
    stageMessage: string;
    stagePct: number;
    chunkCurrent: number | null;
    chunkTotal: number | null;
    activeSpeaker: string | null;
    backendLabel: string;
    lastCompletedScene: AudioAutopilotLastCompletedScene | null;
    recentErrors: AudioAutopilotErrorEntry[];
    errorSceneIds: string[];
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
    audioAutopilotProgress: AudioAutopilotProgressState | null;
    setAudioAutopilotProgress: Dispatch<SetStateAction<AudioAutopilotProgressState | null>>;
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
    isStoredSceneAudioFresh: (
        metaOrRecord: { textHash?: string; voiceSigHash?: string; updatedAt?: number } | null | undefined,
        proseText: string,
        storyObj?: AudioStoryRecord | null,
        settingsObj?: AudioDramaSettings
    ) => SceneAudioFreshnessResult;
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
