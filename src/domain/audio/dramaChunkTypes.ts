/**
 * @module domain/audio/dramaChunkTypes
 * Parenthetical classification, spoken/tag extraction, turn, and Drama-3 chunk contracts.
 */

export type ParentheticalClassification =
    | {
          kind: 'vocal_event';
          canonical: string;
          canonicalTags: string[];
          direction: string | null;
          score: number;
          raw: string;
      }
    | {
          kind: 'acting_direction';
          direction: string;
          score: number;
          raw: string;
      };

export interface ExtractedSpokenAndTags {
    cleanText: string;
    vocalEvents: string[];
    actingDirections: string[];
    breezeText: string;
    drama3Text: string;
}

export interface DramaTurnLike {
    index?: number;
    speaker?: string;
    speakerKey?: string;
    isNarrator?: boolean;
    text?: string;
    spokenText?: string;
    rawSpoken?: string;
    cleanText?: string;
    drama3Text?: string;
    wordCount?: number;
    paragraphIndex?: number;
    sourceLineIndex?: number;
    isSubTurn?: boolean;
    [key: string]: unknown;
}

export interface Drama3ChunkSettings {
    minSegmentSec?: number;
    targetSegmentSec?: number;
    maxSegmentSec?: number;
    hardMaxSegmentSec?: number;
    maxChunkWords?: number;
    maxSpeakersPerChunk?: number;
    sceneSeed?: number;
}

export interface Drama3Segment {
    chunkId: string;
    type: 'drama3_multi';
    engine: 'drama3_multi';
    isMultiSpeakerSegment: boolean;
    baseSeed: number;
    turns: Array<Record<string, unknown>>;
    speakers: string[];
    speaker: string;
    speakerKey: string | null;
    emotion: null;
    previewText: string;
    text: string;
    spokenText: string;
    wordCount: number;
    estimatedDurationSec: number;
    startsOnNarrator: boolean;
    splitReason: string;
    hasDialogue: boolean;
    isNarratorOnly: boolean;
    boundaryBefore?: string;
}

