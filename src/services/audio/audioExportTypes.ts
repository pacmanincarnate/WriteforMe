/**
 * @module services/audio/audioExportTypes
 * Parameter and result types for scene/sequence MP3 export, chunk stitching,
 * and stored-blob stitching.
 */

import type { AudioDramaSettings } from '@/config';
import type { AudioStoryLike, MusicCue } from '@/domain/audio';
import type { MusicRenderer } from './music';
import type { TtsChunkInput } from './synthesizer';
export interface StitchChunksOptions {
    dialoguePauseMs?: number;
    narratorPauseMs?: number;
    kbps?: number;
    returnMeta?: boolean;
}

export interface StitchedAudioWithMeta {
    blob: Blob;
    durationSec: number;
    cueTimeline: Array<{
        index: number;
        startSec: number;
        endSec: number;
        text: string;
        spokenText: string;
        speaker: string;
    }>;
}

export interface ExportSceneAudioParams {
    story: AudioStoryLike;
    seqIdx: number;
    sceneIdx: number;
    settings?: Partial<AudioDramaSettings> | Record<string, unknown>;
    mainApiKey?: string;
    mainOpenRouterKey?: string;
    kokoroWorkerRef?: { current: Worker | null } | null;
    activeQueue?: TtsChunkInput[];
    onProgress?: ((event: Record<string, unknown>) => void) | null;
    triggerDownload?: boolean;
    forceRerender?: boolean;
    forceRecalibrate?: boolean;
    deferFinalize?: boolean;
    signal?: AbortSignal | null;
}

export interface ExportedSceneAudioResult {
    fileName: string;
    blob: Blob;
    mp3Blob: Blob;
    mimeType: string;
    masterWavBlob?: null;
    durationSec: number;
    realtimeFactor?: number | null;
    wallSeconds?: number | null;
    cueTimeline: Array<Record<string, unknown>>;
    textHash: string;
    voiceSigHash: string;
    totalChunks: number;
    /** The voices that stepped in when the chosen ones could not be used. */
    readBy?: string;
}

export interface DeferredSceneExportResult {
    totalChunks: number;
    finalize: () => Promise<ExportedSceneAudioResult>;
}

export interface ExportSequenceAudioParams {
    story: AudioStoryLike;
    seqIdx: number;
    settings?: Partial<AudioDramaSettings> | Record<string, unknown>;
    mainApiKey?: string;
    mainOpenRouterKey?: string;
    kokoroWorkerRef?: { current: Worker | null } | null;
    activeQueue?: TtsChunkInput[];
    onProgress?: ((event: Record<string, unknown>) => void) | null;
    triggerDownload?: boolean;
}

export interface ExportedSequenceAudioResult {
    fileName: string;
    blob: Blob;
    mp3Blob: Blob;
    masterWavBlob?: null;
    durationSec: number;
    totalChunks: number;
    includedSceneIndices: number[];
    totalScenesInStructure: number;
    sceneHashes: Record<number, string>;
}

export interface StitchAudioClipItem {
    blob: Blob;
    label?: string;
    pauseAfterMs?: number | null;
    /** What music to lay under this clip, when the export has a `music` renderer. */
    musicCue?: MusicCue | null;
}

export interface StitchBlobsOptions {
    kbps?: number;
    defaultPauseMs?: number;
    endPaddingMs?: number;
    /** Background music: where the clips come from and how loud they sit between lines. */
    music?: { render: MusicRenderer; musicDb?: number } | null;
    onProgress?: ((info: { current: number; total: number; label: string }) => void) | null;
}
