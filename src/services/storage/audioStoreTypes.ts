/**
 * @module services/storage/audioStoreTypes
 * IndexedDB store names and record/metadata interfaces for the Hybrid Disk-Vault +
 * IndexedDB audio drama store.
 */

import { IDB_DATABASES } from '@/config';
export const AUDIO_DB = IDB_DATABASES.audio;
export const SCENE_AUDIO_STORE = AUDIO_DB.stores.sceneAudio;
export const SEQUENCE_AUDIO_STORE = AUDIO_DB.stores.sequenceAudio;
export interface SceneAudioConfig {
    storyId: string;
    seqIdx: number;
    sceneIdx: number;
    blob: Blob;
    mimeType?: string;
    durationSec?: number;
    textHash?: string;
    voiceSigHash?: string;
    cueCount?: number;
    cueTimeline?: unknown[] | null;
    /** When it was recorded, for one that only changes place. Now, when left out. */
    updatedAt?: number;
}

export interface SceneAudioSaveOptions {
    mimeType?: string;
    durationSec?: number;
    textHash?: string;
    voiceSigHash?: string;
    cueCount?: number;
    cueTimeline?: unknown[] | null;
}

export interface SceneAudioRecord {
    id: string;
    storyId: string;
    seqIdx: number;
    sceneIdx: number;
    blob: Blob;
    mimeType: string;
    durationSec: number;
    textHash: string;
    voiceSigHash: string;
    cueCount: number;
    cueTimeline: unknown[] | null;
    sizeBytes: number;
    updatedAt: number;
}

export interface SceneAudioMeta {
    id: string;
    storyId: string;
    seqIdx: number;
    sceneIdx: number;
    sceneId: string;
    mimeType?: string;
    durationSec?: number;
    textHash?: string;
    voiceSigHash?: string;
    cueCount?: number;
    hasCueTimeline: boolean;
    cueTimeline?: unknown[] | null;
    sizeBytes?: number;
    updatedAt?: number;
}

export interface SequenceAudioConfig {
    storyId: string;
    seqIdx: number;
    blob: Blob;
    mimeType?: string;
    durationSec?: number;
    includedSceneIndices?: number[];
    totalScenesInStructure?: number;
    sceneHashes?: Record<string, string>;
}

export interface SequenceAudioRecord {
    id: string;
    storyId: string;
    seqIdx: number;
    blob: Blob;
    mimeType: string;
    durationSec: number;
    includedSceneIndices: number[];
    totalScenesInStructure: number;
    sceneHashes: Record<string, string>;
    sizeBytes: number;
    updatedAt: number;
}

export interface SequenceAudioMeta {
    id: string;
    storyId: string;
    seqIdx: number;
    mimeType?: string;
    durationSec?: number;
    includedSceneIndices: number[];
    totalScenesInStructure: number;
    sceneHashes: Record<string, string>;
    sizeBytes?: number;
    updatedAt?: number;
}
