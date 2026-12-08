/**
 * @module services/audio/studioRenderTypes
 * Shared types for the Hybrid Audio Drama Studio render pipeline: job params/results,
 * progress events, extended drama segments, and wave-to-wave input bundles.
 */

import type { AudioDramaSettings } from '@/config';
import type { AudioStoryLike, Drama3Segment, MasterVoiceRecordLike } from '@/domain/audio';
export interface StudioProgressEvent {
    wave: number;
    step: string;
    done: number;
    total: number;
    message: string;
    chunkCurrent?: number;
    chunkTotal?: number;
    speaker?: string;
}

export interface StudioRenderJobParams {
    story: AudioStoryLike;
    scope?: 'scene' | 'sequence';
    seqIdx?: number;
    sceneIdx?: number;
    settings?: Partial<AudioDramaSettings> | Record<string, unknown>;
    onProgress?: ((event: StudioProgressEvent) => void) | null;
    signal?: AbortSignal | null;
    deferMastering?: boolean;
}

export interface StudioRenderJobResult {
    masterWavBlob: null;
    masterMp3Blob: Blob;
    blob: Blob;
    mp3Blob: Blob;
    masterAudioUrl: string;
    totalChunks: number;
    timelineSeconds: number;
    realtimeFactor: number;
    wallSeconds: number;
    cueTimeline: Array<Record<string, unknown>>;
    renderedChunks: Array<{
        chunk: ExtendedDramaSegment;
        samples: Float32Array | null;
        audioBuf?: AudioBuffer | null;
        sampleRate: number;
        duration: number;
    }>;
}

export interface DeferredStudioRenderResult {
    deferredMastering: () => Promise<StudioRenderJobResult>;
    totalChunks: number;
}

export type ExtendedDramaSegment = Drama3Segment & {
    seqIdx?: number;
    sceneIdx?: number;
    voiceSigHash?: string;
    textHash?: string;
    id?: string;
    boundaryBefore?: string;
    type?: string;
    engine?: string;
};

/** One synthesized chunk entry carried from Wave 2 into the mastering pass. */
export interface SynthesizedChunkEntry {
    chunk: ExtendedDramaSegment;
    blob: Blob;
    transcript: unknown;
}

/** Input bundle for the Wave 3 mastering pass (`runStudioMasteringPass`). */
export interface StudioMasteringPassInput {
    synthesizedBlobs: SynthesizedChunkEntry[];
    allChunks: ExtendedDramaSegment[];
    effectiveSettings: Partial<AudioDramaSettings> & Record<string, unknown>;
    jobStartTime: number;
    bypassCache: boolean;
    deferMastering: boolean;
    onProgress: ((event: StudioProgressEvent) => void) | null;
}

/** Result of the Drama-3 model registry probe (Wave 2 preflight). */
export interface Drama3ModelProbeResult {
    isDrama3Available: boolean;
    activeDramaModelId: string | null;
}

/** Input bundle for one Drama-3 multi-voice segment attempt cycle. */
export interface StudioDrama3SegmentInput {
    ch: ExtendedDramaSegment;
    chunkIndex: number;
    totalChunks: number;
    story: AudioStoryLike;
    effectiveSettings: Partial<AudioDramaSettings> & Record<string, unknown>;
    bridgeUrl: string;
    audioCppUrl: string;
    signal: AbortSignal | null;
    anchorsMap: Map<string, MasterVoiceRecordLike>;
    uniqueSpeakers: string[];
    activeDramaModelId: string | null;
    ensureBreezeWaveActive: () => Promise<boolean>;
    ensureDramaWaveActive: () => Promise<boolean>;
}

/** Input bundle for one Wave 2 chunk synthesis cycle (cache check + engine dispatch). */
export interface StudioChunkSynthesisInput {
    ch: ExtendedDramaSegment;
    chunkIndex: number;
    totalChunks: number;
    story: AudioStoryLike;
    effectiveSettings: Partial<AudioDramaSettings> & Record<string, unknown>;
    bridgeUrl: string;
    audioCppUrl: string;
    signal: AbortSignal | null;
    bypassCache: boolean;
    isDrama3Available: boolean;
    activeDramaModelId: string | null;
    anchorsMap: Map<string, MasterVoiceRecordLike>;
    uniqueSpeakers: string[];
    onProgress: ((event: StudioProgressEvent) => void) | null;
    ensureBreezeWaveActive: () => Promise<boolean>;
    ensureDramaWaveActive: () => Promise<boolean>;
}

/** Result of one Drama-3 segment cycle: the rendered blob and its engine label. */
export interface Drama3SegmentResult {
    blob: Blob;
    engine: string;
}
