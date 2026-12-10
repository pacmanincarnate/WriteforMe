/**
 * @module hooks/voiceManagementTypes
 * Public contracts for voice management: TTS probe cache entries, speaker
 * alias results, shared TTS queue items, audio-story records, toast/confirm
 * options, and the useVoiceManagement parameter/result interfaces.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AudioDramaSettings } from '@/config';
import type { AudioStoryLike, VoiceCastMember } from '@/domain/audio';
import type { KokoroWorkerHandle } from '@/services/audio';
import type { SceneAudioMeta, SequenceAudioMeta } from '@/services/storage';

export interface TtsProbeCacheEntry {
    url: string;
    ts: number;
    ok: boolean;
    availableWaves: number[] | null;
}

export interface CollectSpeakerAliasesResult {
    canonicalSpeaker: string;
    matchedChar: VoiceCastMember | null;
    aliases: string[];
}

export interface SharedTtsQueueItem {
    speaker?: string;
    speakers?: string[];
    turns?: Array<{ speaker?: string; speakerKey?: string; [key: string]: unknown }>;
    audioUrl?: string;
    blob?: Blob;
    status?: string;
    emotion?: string | null;
    spokenText?: string;
    text?: string;
    rawSpoken?: string;
    cleanText?: string;
    breezeText?: string;
    drama3Text?: string;
    engine?: string;
    estimatedDurationSec?: number;
    wordCount?: number;
    seqIdx?: number;
    sceneIdx?: number;
    resolvedTier?: number;
    resolvedBackend?: string;
    duration?: number;
    startSec?: number;
    endSec?: number;
    isContinuation?: boolean;
    [key: string]: unknown;
}

export type AudioStoryRecord = AudioStoryLike &
    Record<string, unknown> & {
        id?: string;
        title?: string;
        writing_mode?: string;
        prose?: Record<
            string,
            string | { final?: string; draft?: string; text?: string; content?: string }
        >;
        sequences?: Array<Record<string, unknown>>;
        scenes?: Record<string | number, Array<Record<string, unknown>>>;
        audio_cast_updated_at?: number;
        narrator_voice_seed?: number;
        narrator_vocal_cadence?: string;
        narrator_reference_text?: string;
        character_states?: Record<string, Record<string, unknown>>;
        user_edited?: Record<string, unknown>;
    };

export interface ToastOptionsLike {
    durationMs?: number;
    [key: string]: unknown;
}

export interface RequestConfirmDialogOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    secondaryLabel?: string | null;
    danger?: boolean;
    warning?: boolean;
    onConfirm?: () => void | Promise<void>;
    onSecondary?: () => void;
}

export interface UseVoiceManagementParams {
    story: AudioStoryRecord | null | undefined;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    setStory: Dispatch<SetStateAction<AudioStoryRecord | null>>;
    getLlmKeys: () => { apiKey: string; openRouterKey: string };
    showToast: (
        message: string,
        variant?: 'success' | 'error' | 'info' | 'warning',
        options?: ToastOptionsLike | null
    ) => void;
    requestConfirm: (options: RequestConfirmDialogOptions) => Promise<boolean | string> | void;
    openEditModal: (
        title: string,
        value: string,
        onConfirm: (newValue: string) => void,
        fieldKey?: string
    ) => void;
    ttsQueueRef: MutableRefObject<SharedTtsQueueItem[]>;
    setTtsQueueAndRefRef: MutableRefObject<
        (
            valOrFn:
                | SharedTtsQueueItem[]
                | ((prev: SharedTtsQueueItem[]) => SharedTtsQueueItem[])
        ) => void
    >;
    ttsWorkerRef: MutableRefObject<KokoroWorkerHandle | null>;
    ttsStatusRef: MutableRefObject<string>;
    isTtsBusyOrPlayingRef: MutableRefObject<boolean>;
    stopTtsPlaybackRef: MutableRefObject<() => void>;
    getOrCreateTtsWorkerRef: MutableRefObject<() => KokoroWorkerHandle | null>;
    initTtsEngineRef: MutableRefObject<(forceDevice?: string | null) => Promise<boolean>>;
    availableSceneAudioMapRef: MutableRefObject<Record<string, SceneAudioMeta>>;
    setAvailableSceneAudioMapRef: MutableRefObject<
        Dispatch<SetStateAction<Record<string, SceneAudioMeta>>>
    >;
    setAvailableSequenceAudioMapRef: MutableRefObject<
        Dispatch<SetStateAction<Record<string, SequenceAudioMeta>>>
    >;
    refreshAvailableSceneAudioRef: MutableRefObject<
        (targetStoryId?: string) => Promise<void>
    >;
}

export interface UseVoiceManagementResult {
    audioDramaSettings: AudioDramaSettings;
    setAudioDramaSettings: Dispatch<SetStateAction<AudioDramaSettings>>;
    audioDramaSettingsRef: MutableRefObject<AudioDramaSettings>;
    sessionTtsTierCapRef: MutableRefObject<number | null>;
    ttsProbeCacheRef: MutableRefObject<TtsProbeCacheEntry | null>;
    updateAudioDramaSetting: <K extends keyof AudioDramaSettings>(
        key: K,
        val: AudioDramaSettings[K]
    ) => void;
    isAuditioningVoice: boolean;
    setIsAuditioningVoice: Dispatch<SetStateAction<boolean>>;
    auditioningTarget: string | null;
    setAuditioningTarget: Dispatch<SetStateAction<string | null>>;
    collectSpeakerAliases: (
        speakerName: VoiceCastMember | string | null | undefined,
        activeStory: AudioStoryRecord | null | undefined
    ) => CollectSpeakerAliasesResult;
    invalidateSpeakerVoiceCache: (
        speakerName: VoiceCastMember | string,
        storyObj?: AudioStoryRecord | null,
        opts?: { clearBridgeWav?: boolean; clearVoiceIdb?: boolean }
    ) => Promise<void>;
    commitVoiceEditUpdate: (
        speakerName: VoiceCastMember | string,
        updaterFn: (prev: AudioStoryRecord) => AudioStoryRecord | null | undefined
    ) => AudioStoryRecord | null;
    stopAuditionPlayback: () => void;
    stopAllAudioPlayback: () => void;
    testAuditionCharacterVoice: (
        charOrName: VoiceCastMember | string,
        options?: { forceRecalibrate?: boolean }
    ) => Promise<void>;
    handleRerollCharacterSeed: (char: VoiceCastMember | string) => void;
    handleRerollNarratorSeed: () => void;
    handleEditNarratorVoiceProfile: () => void;
    handleEditNarratorSeed: () => void;
    handleEditCharacterVoiceProfile: (char: VoiceCastMember | string) => void;
    handleEditCharacterSeed: (char: VoiceCastMember | string) => void;
    handleEditNarratorReferenceText: () => void;
    handleResetNarratorReferenceText: () => void;
    handleEditCharacterReferenceText: (char: VoiceCastMember | string) => void;
    handleResetCharacterReferenceText: (char: VoiceCastMember | string) => void;
    handleResetAllVoiceAndAudioCaches: () => void;
}
