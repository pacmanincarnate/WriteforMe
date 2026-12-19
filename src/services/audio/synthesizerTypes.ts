/**
 * @module services/audio/synthesizerTypes
 * Shared input interfaces for the multi-backend Audio Drama TTS synthesizer.
 */

import type { AudioDramaSettings } from '@/config';
import type { AudioStoryLike, VoiceCastMember } from '@/domain/audio';
import type { Drama3ChunkInput } from './masterVoices';
export interface TtsChunkInput extends Drama3ChunkInput {
    chunkId?: string;
    engine?: string;
    spokenText?: string;
    text?: string;
    rawSpoken?: string;
    cleanText?: string;
    breezeText?: string;
    drama3Text?: string;
    speaker?: string;
    speakerObj?: VoiceCastMember;
    emotion?: string | null;
    wordCount?: number;
    pauseAfterMs?: number;
    model?: string;
    modelId?: string;
    audioUrl?: string;
    splitReason?: string;
    isSequenceIntro?: boolean;
    _sceneNumber?: string | null;
}

export interface SynthesizeDrama3SegmentParams {
    chunk: TtsChunkInput;
    chunkIndex?: number;
    totalChunks?: number;
    story?: AudioStoryLike | null;
    settings?: Partial<AudioDramaSettings> | Record<string, unknown>;
    signal?: AbortSignal | null;
}

export interface SynthesizeChunkParams {
    chunk: TtsChunkInput;
    chunkIndex?: number;
    totalChunks?: number;
    backend?: string;
    story?: AudioStoryLike | null;
    settings?: Partial<AudioDramaSettings> | Record<string, unknown>;
    mainApiKey?: string;
    mainOpenRouterKey?: string;
    kokoroWorkerRef?: { current: Worker | null } | null;
    signal?: AbortSignal | null;
}
