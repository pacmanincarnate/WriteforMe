/**
 * @module domain/slop/slopTextSpans
 * Sentence-boundary, trailing-span, narration-masking, and em-dash span extraction helpers.
 */

import { escapeRx, isAsciiAlnum, isAsciiLetter } from './slopDefaultConfig';

/** Deterministically replaces curly/smart quotation marks and apostrophes with plain ASCII quotes. */
export function normalizeSmartQuotesToAscii(text: string): string {
    if (!text) return '';
    return String(text)
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201c\u201d]/g, '"');
}

export function isAtSentenceStart(text: string, pos: number): boolean {
    let i = pos - 1;
    while (i >= 0 && ' \t"\'“‘*_('.indexOf(text[i]) !== -1) {
        i--;
    }
    if (i < 0) return true;
    return '.!?\n:'.indexOf(text[i]) !== -1;
}

const PLACE_WORD =
    /^\s+(?:Street|St|Road|Rd|Lane|Avenue|Ave|Alley|Row|Way|Drive|Court|Square|Circus|Terrace|Close|Hill|Mount|Bridge|Gate|Quay|Wharf|Dock|Pier|Harbou?r|Bay|Cove|Point|Island|River|Creek|Lake|Park|Green|Common|Wood|Farm|House|Hall|Inn|Church|Chapel|Abbey|School|College|Hospital|Station|Market|Tower)\b/;

/** "Cross Street", "the Stone", "a Knight": the word names a place or a thing here, not a person. */
export function isPlaceOrThing(text: string, start: number, end: number): boolean {
    if (PLACE_WORD.test(text.slice(end, end + 16))) return true;
    return /\b(?:the|an?)\s+$/i.test(text.slice(Math.max(0, start - 5), start));
}

export function lineOfPos(text: string, pos: number): number {
    let count = 1;
    for (let i = 0; i < pos && i < text.length; i++) {
        if (text.charCodeAt(i) === 10) count++;
    }
    return count;
}

export function snippetAt(text: string, start: number, end: number, pad?: number): string {
    const p = pad || 48;
    return text.slice(Math.max(0, start - p), Math.min(text.length, end + p)).replace(/\n+/g, ' ').trim();
}

export function extractSentenceAt(text: string, pos: number): string {
    if (!text) return '';
    let s = pos;
    while (s > 0 && '.!?\n'.indexOf(text[s - 1]) === -1) s--;
    let e = pos;
    while (e < text.length && '.!?\n'.indexOf(text[e]) === -1) e++;
    if (e < text.length && text[e] !== '\n') e++;
    return text.slice(s, e).replace(/\s+/g, ' ').trim();
}

export function extractTrailingSentenceSpan(
    text: string,
    sentenceCount?: number
): { start: number; end: number; text: string } {
    const targetCount = sentenceCount || 2;
    const clean = String(text || '').trimEnd();
    if (!clean) return { start: 0, end: 0, text: '' };
    const spans: Array<{ start: number; end: number; text: string }> = [];
    const rx = /[^.!?\n]+(?:[.!?]+["'”’)\]]*|$)/g;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(clean)) !== null) {
        const seg = m[0].trim();
        if (seg && /[A-Za-z0-9]/.test(seg)) {
            spans.push({ start: m.index, end: m.index + m[0].length, text: seg });
        }
    }
    if (spans.length === 0) return { start: 0, end: clean.length, text: clean };
    const slice = spans.slice(-targetCount);
    return {
        start: slice[0].start,
        end: slice[slice.length - 1].end,
        text: clean.slice(slice[0].start, slice[slice.length - 1].end)
    };
}

export function buildNarrationOnlyText(text: string, isAudioDrama: boolean): string {
    const chars = text.split('');
    const quoteRx = /"[^"\n]*"|“[^”\n]*”/g;
    let m: RegExpExecArray | null;
    while ((m = quoteRx.exec(text)) !== null) {
        for (let i = m.index; i < m.index + m[0].length; i++) {
            if (chars[i] !== '\n') chars[i] = ' ';
        }
    }
    if (isAudioDrama) {
        let offset = 0;
        const lines = text.split('\n');
        for (let li = 0; li < lines.length; li++) {
            const line = lines[li];
            const spkMatch = line.match(/^([A-Z][A-Za-z0-9\s.'-]{1,30}):\s+/);
            if (spkMatch && spkMatch[1].trim().toLowerCase() !== 'narrator') {
                for (let ci = 0; ci < line.length; ci++) {
                    chars[offset + ci] = ' ';
                }
            }
            offset += line.length + 1;
        }
    }
    return chars.join('');
}

export function findBoundaryMatches(
    text: string,
    item: string,
    kind?: string,
    allowPrefixDeriv?: boolean
): Array<{ match: string; start: number; end: number }> {
    const results: Array<{ match: string; start: number; end: number }> = [];
    if (!text || !item) return results;
    const esc = escapeRx(item);
    const suffix = (kind === 'name' && allowPrefixDeriv) ? '[a-z]{0,4}' : '';
    const flags = (kind === 'name') ? 'g' : 'gi';
    const rx = new RegExp(esc + suffix, flags);
    const firstAlpha = isAsciiAlnum(item[0]);
    const lastAlpha = isAsciiAlnum(item[item.length - 1]);
    let m: RegExpExecArray | null;
    while ((m = rx.exec(text)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        if (firstAlpha && start > 0 && isAsciiLetter(text[start - 1])) continue;
        if ((lastAlpha || suffix) && end < text.length && isAsciiLetter(text[end])) continue;
        results.push({ match: m[0], start, end });
    }
    return results;
}

export function getEmDashMatches(
    text: string,
    isAudioDrama: boolean
): Array<{ match: string; start: number; end: number }> {
    const results: Array<{ match: string; start: number; end: number }> = [];
    if (!text) return results;
    const rx = /—|–|\s--\s|\s-\s|[A-Za-z0-9]--[A-Za-z0-9]/g;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(text)) !== null) {
        let start = m.index;
        let matched = m[0];
        let end = start + matched.length;
        if (/^[A-Za-z0-9]--[A-Za-z0-9]$/.test(matched)) {
            start += 1;
            end -= 1;
            matched = '--';
        }
        if (matched !== '—' && matched !== '–') {
            if (text.slice(Math.max(0, start - 1), end + 1).indexOf('---') !== -1) {
                continue;
            }
        }
        if (isAudioDrama) {
            const after = text.slice(end, Math.min(text.length, end + 6));
            if (/^\s*(?:\n|$|["”\]<])/.test(after)) continue;
        }
        results.push({ match: matched.trim() || matched, start, end });
    }
    return results;
}
