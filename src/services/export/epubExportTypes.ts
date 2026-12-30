/**
 * @module services/export/epubExportTypes
 * Interfaces for the EPUB 3.0 builder: public dependencies/result shapes, manifest and
 * scene item records, and the mutable archive context shared by the builder modules.
 */

import type { JSZipArchive } from '@/services/documents';
import type { AudioStore, ImageStore } from '@/services/storage';
import type { SceneBlueprint } from '@/types';
import type { ExportLedgerFact } from './audioDramaTxtExport';
export interface EpubExportDependencies {
    imageStore?: Pick<ImageStore, 'getImage'>;
    audioStore?: Pick<AudioStore, 'getAllStoryAudioRecords'> &
        Partial<Pick<AudioStore, 'getAllStorySequenceAudioRecords'>>;
    increment?: boolean;
    date?: Date;
    /** Adds the cast and lore after the last chapter, and links the first mention of each to it. */
    appendix?: boolean;
}

export interface EpubExportResult {
    blob: Blob;
    filename: string;
    audioCount: number;
    /** How many of those have another text or other voices by now. */
    oldAudioCount: number;
}

/** Mutable archive state (zip folders, manifest/spine/TOC accumulators) shared across builders. */
export interface EpubBuildContext {
    textFolder: JSZipArchive;
    imagesFolder: JSZipArchive;
    audioFolder: JSZipArchive;
    oebps: JSZipArchive;
    metaInfFolder: JSZipArchive;
    manifestItems: string[];
    spineItems: string[];
    tocPoints: string[];
    /** Pages in `Text/`, by file name, in reading order. */
    navItems: Array<{ file: string; heading: string; level: number }>;
    playOrder: number;
}
export interface EpubAudioManifestItem {
    href: string;
    durationSec: number;
    textHash: string;
    /** The voices, and when it was recorded: by these an import knows whether it is out of date. */
    voiceSigHash: string;
    updatedAt: number;
    cueCount: number;
    cueTimeline: unknown[] | null;
}

/** A sequence MP3 (scenes stitched together), kept so an import restores it. */
export interface EpubSequenceAudioManifestItem {
    href: string;
    durationSec: number;
    includedSceneIndices: number[];
    totalScenesInStructure: number;
    sceneHashes: Record<string, string>;
}

export interface EpubValidSceneItem {
    scene: SceneBlueprint;
    sceneIdx: number;
    sId: string;
    beats: unknown[];
    prose: unknown;
    proseText: string;
}

export interface EpubCastEntity extends Record<string, unknown> {
    id?: string;
    name?: string;
    role?: string;
    archetype?: string;
    core_flaw?: string;
    core_desire?: string;
    voice_sample?: string;
    vocal_cadence?: string;
    aliases?: unknown[];
    details?: {
        history?: string;
        aliases?: unknown[];
        [key: string]: unknown;
    };
    psychological_profile?: {
        lie_believed?: string;
        truth_needed?: string;
        [key: string]: unknown;
    };
}

export interface LinkableItem {
    id: string;
    targetAnchor: string;
    type: 'character' | 'ledger';
    entity: EpubCastEntity | ExportLedgerFact;
    terms: string[];
}

export interface SearchTermEntry {
    term: string;
    regex: RegExp;
    itemId: string;
    targetAnchor: string;
}

export interface FirstUseCitation {
    file: string;
    title: string;
    anchor: string;
}
