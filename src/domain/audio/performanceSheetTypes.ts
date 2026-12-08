/**
 * @module domain/audio/performanceSheetTypes
 * Performance sheet, prose span, and sheet line contracts for Full-Cast novel audio.
 */

export const FULL_CAST_MODE = 'full_cast';

/** True when the story is a novel whose audio gives each character their own voice. */
export function isFullCastStory(story: { writing_mode?: unknown } | null | undefined): boolean {
    return story?.writing_mode === FULL_CAST_MODE;
}

export interface ProseSpan {
    index: number;
    kind: 'narration' | 'quote';
    /** The words as written. A quote keeps its quotation marks. */
    text: string;
    /** A quote's words without the marks; the same as `text` for narration. */
    spoken: string;
    paragraphIndex: number;
    /** Quotes only: stable id from the spoken words and which repeat of them this is. */
    key?: string;
    /** Quotes only: the paragraph before ended inside this same speech. */
    continues?: boolean;
}

export type SheetSource = 'rule' | 'model';

export interface SheetLine {
    /** A cast member's name, or '' when nobody could be named (the Narrator reads it). */
    speaker: string;
    delivery?: string;
    source: SheetSource;
    /** Set when the prose names the speaker outright; a model answer does not replace it. */
    firm?: boolean;
}

export interface PerformanceSheet {
    version: 1;
    lines: Record<string, SheetLine>;
}

export interface SheetCastMember {
    name?: unknown;
    aliases?: unknown;
    gender?: unknown;
    details?: { aliases?: unknown; gender?: unknown } | null;
    [key: string]: unknown;
}
