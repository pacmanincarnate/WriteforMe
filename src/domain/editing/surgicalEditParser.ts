/**
 * @module domain/editing/surgicalEditParser
 * Surgical edit types, 5-tier needle locator, weighted-LCS change ratio, and XML edit block parser.
 */

import { decodeXmlEntities } from '@/utils';

export interface NeedleLocation {
    start: number;
    end: number;
    via: 'exact' | 'trimmed' | 'normalized' | 'whitespace' | 'anchored';
}

export interface ParsedSurgicalEdit {
    index: number;
    type: 'rewrite_passage' | 'insert_after' | 'delete_passage' | 'search_replace' | string;
    search?: string;
    original?: string;
    anchor?: string;
    target?: string;
    replace?: string;
    rewritten?: string;
    content?: string;
    [key: string]: unknown;
}

export interface AppliedSurgicalEdit {
    index: number;
    type: string;
    matchedVia: string;
    before: string;
    after: string;
}

export interface FailedSurgicalEdit {
    index: number;
    type: string;
    needle: string;
    reason: string;
}

export interface RejectedVoiceDirectorEdit {
    index: number;
    type: string;
    needle: string;
    reason: string;
}

export interface SurgicalEditReport {
    text: string;
    edits: Array<Record<string, unknown>>;
    applied: AppliedSurgicalEdit[];
    failed: FailedSurgicalEdit[];
    summary: string;
}

export interface VoiceDirectorEditReport {
    text: string;
    edits: ParsedSurgicalEdit[];
    applied: AppliedSurgicalEdit[];
    rejected: RejectedVoiceDirectorEdit[];
    failed: FailedSurgicalEdit[];
    summary: string;
}

/** How a set of edits went, for the log and for what a change did. */
export function editSummary(applied: number, failed: number, what = 'change'): string {
    const made = applied === 0 ? `No ${what} made` : `${applied} ${what}${applied === 1 ? '' : 's'} made`;
    return failed > 0 ? `${made}, ${failed} did not fit the text` : made;
}

export const SURGICAL_MAX_CHANGE_RATIO = 0.6;

/** An edit held back because it would replace most of the scene. */
export class LargeChangeError extends Error {
    constructor(ratio: number) {
        super(`This would change ${Math.round(ratio * 100)}% of the scene`);
        this.name = 'LargeChangeError';
    }
}

/** Locates a target substring across exact, trimmed, typography-normalized, whitespace-regex, and anchored tiers. */
export function locateNeedle(
    haystack: string,
    needle: string,
    allowAnchored = false
): NeedleLocation | null {
    if (typeof haystack !== 'string' || typeof needle !== 'string' || !needle.trim()) return null;
    let start = haystack.indexOf(needle);
    if (start !== -1) return { start, end: start + needle.length, via: 'exact' };
    const trimmed = needle.trim();
    start = haystack.indexOf(trimmed);
    if (start !== -1) return { start, end: start + trimmed.length, via: 'trimmed' };

    const normalize = (text: string): string =>
        text
            .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
            .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
            .replace(/[\u2013\u2014]/g, '-')
            .replace(/\u2026/g, '.')
            .replace(/[\u00a0\u2009\u202f]/g, ' ');
    const normalizedText = normalize(haystack);
    const normalizedNeedle = normalize(trimmed);
    start = normalizedText.indexOf(normalizedNeedle);
    if (start !== -1) return { start, end: start + normalizedNeedle.length, via: 'normalized' };

    const pattern = normalizedNeedle
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+');
    const match = new RegExp(pattern).exec(normalizedText);
    if (match) return { start: match.index, end: match.index + match[0].length, via: 'whitespace' };

    if (allowAnchored && normalizedNeedle.length >= 80) {
        const head = normalizedNeedle.slice(0, 40);
        const tail = normalizedNeedle.slice(-40);
        start = normalizedText.indexOf(head);
        if (start !== -1 && normalizedText.indexOf(head, start + 1) === -1) {
            const tailStart = normalizedText.indexOf(tail, start + head.length);
            const end = tailStart + tail.length;
            if (
                tailStart !== -1 &&
                normalizedText.indexOf(tail, tailStart + 1) === -1 &&
                end - start <= 3 * normalizedNeedle.length
            ) {
                return { start, end, via: 'anchored' };
            }
        }
    }
    return null;
}

/**
 * Word-level weighted LCS (two-row DP): share of `after`'s non-whitespace characters that are
 * not part of the longest common word subsequence with `before`.
 */
export function computeChangeRatio(before: string, after: string): number {
    const oldWords = String(before || '')
        .split(/\s+/)
        .filter(Boolean);
    const newWords = String(after || '')
        .split(/\s+/)
        .filter(Boolean);
    const afterChars = newWords.reduce((sum, word) => sum + word.length, 0);
    if (afterChars === 0) return 0;
    let prev = new Uint32Array(newWords.length + 1);
    let curr = new Uint32Array(newWords.length + 1);
    for (let i = 1; i <= oldWords.length; i++) {
        for (let j = 1; j <= newWords.length; j++) {
            curr[j] =
                oldWords[i - 1] === newWords[j - 1]
                    ? prev[j - 1] + newWords[j - 1].length
                    : Math.max(prev[j], curr[j - 1]);
        }
        [prev, curr] = [curr, prev];
    }
    const commonCharacters = prev[newWords.length];
    return (afterChars - commonCharacters) / afterChars;
}

/** Parses XML `<edit>`, `<surgical_patch>`, or `<search_replace>` blocks into typed edit items. */
export function parseSurgicalEditXmlBlocks(blocksText: unknown): ParsedSurgicalEdit[] {
    const edits: ParsedSurgicalEdit[] = [];
    if (typeof blocksText !== 'string' || !blocksText) return edits;
    let blocks = Array.from(blocksText.matchAll(/<edit>([\s\S]*?)<\/edit>/gi), (m) => m[1]);
    blocks.push(
        ...Array.from(
            blocksText.matchAll(/<surgical_patch[\s\S]*?>([\s\S]*?)<\/surgical_patch>/gi),
            (m) => m[1]
        )
    );
    if (!blocks.length) {
        blocks = Array.from(
            blocksText.matchAll(/<search_replace>([\s\S]*?)<\/search_replace>/gi),
            (m) => m[1]
        );
    }
    if (!blocks.length && /<search>/i.test(blocksText)) blocks = [blocksText];
    for (const block of blocks) {
        const field = (name: string): string | undefined => {
            const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i').exec(block);
            if (!match) return undefined;
            const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(match[1]);
            return cdata ? cdata[1] : decodeXmlEntities(match[1]);
        };
        const edit: ParsedSurgicalEdit = { index: edits.length, type: '' };
        const needleFields = ['search', 'original', 'anchor', 'target'] as const;
        const replaceFields = ['replace', 'rewritten', 'content'] as const;
        for (const name of [...needleFields, ...replaceFields]) {
            const value = field(name);
            if (value !== undefined && ((replaceFields as readonly string[]).includes(name) || value.trim())) {
                edit[name] = value;
            }
        }
        edit.type =
            (field('type') || '').trim() ||
            (edit.search
                ? 'search_replace'
                : edit.original
                  ? 'rewrite_passage'
                  : edit.anchor
                    ? 'insert_after'
                    : edit.target
                      ? 'delete_passage'
                      : '');
        edits.push(edit);
    }
    return edits;
}
