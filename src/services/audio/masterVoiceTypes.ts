/**
 * @module services/audio/masterVoiceTypes
 * Shared record and Drama-3 payload interfaces for Master Identity Voice calibration.
 */

import type { MasterVoiceRecordLike } from '@/domain/audio';
export interface MasterVoiceRecord extends MasterVoiceRecordLike {
    key: string;
    uploadKey: string;
    speakerKey: string;
    refPath: string | null;
    f0: number;
    seed: number;
    guidanceScale: number;
    calibratedAt: number;
    promptInstruction: string;
    signatureHash: string;
    referenceText: string;
    _freshAudioBlob?: Blob;
}

export interface Drama3ReferenceEntry {
    text: string;
    audio_path: string;
}

export interface Drama3Payload {
    model: string;
    task: 'clon' | 'tts';
    input: string;
    temperature: number;
    top_p: number;
    top_k: number;
    max_tokens: number;
    seed: number;
    response_format: 'wav';
    options: {
        text_chunk_size: string;
        max_tokens: string;
        temperature: string;
        top_p: string;
        top_k: string;
        references?: string;
    };
    speaker_slots: string[];
    references_meta: Drama3ReferenceEntry[];
    missing_ref_speakers: string[];
    all_refs_valid: boolean;
}

export type Drama3HttpBody = Omit<
    Drama3Payload,
    'speaker_slots' | 'references_meta' | 'missing_ref_speakers' | 'all_refs_valid'
>;

export interface Drama3ChunkInput {
    turns?: Array<Record<string, unknown>>;
    estimatedDurationSec?: number;
    baseSeed?: number;
}
