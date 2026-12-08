/**
 * @module domain/audio/proseSpanSplitter
 * Splits novel prose into narration and quoted speech spans without changing the prose.
 */

import type { ProseSpan } from './performanceSheetTypes';

const OPENERS = '"“';

function fnv(text: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
}

export function escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Markdown and markup the reader never sees, removed. Italics are kept for emphasis. */
function cleanProse(prose: unknown): string {
    if (!prose || typeof prose !== 'string') return '';
    return prose
        .replace(/\r\n/g, '\n')
        .replace(/<prose_text>|<\/prose_text>/gi, '')
        .replace(/^#+\s+.*$/gm, '')
        .replace(/^\s*[-*_]{3,}\s*$/gm, '')
        .replace(/^\s*\*\s*\*\s*\*\s*$/gm, '')
        .replace(/!\[.*?\]\(.*?\)/g, '')
        .replace(/\[(.*?)\]\(.*?\)/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/<[^>]+>/g, '')
        .trim();
}

export function hasWords(text: string): boolean {
    return /[\p{L}\p{N}]/u.test(text);
}

function unquote(text: string): string {
    return text.replace(/^["“]\s*/, '').replace(/\s*["”]$/, '').trim();
}

/**
 * A quoted run is speech when it ends like a sentence or fills its paragraph. A short quoted
 * phrase inside a sentence (a title, a word held up for inspection) stays with the narration.
 */
function isSpeech(quoted: string, before: string, after: string): boolean {
    const inner = unquote(quoted).replace(/[*_]+$/, '');
    if (!hasWords(inner)) return false;
    if (/[.,!?…—–-]$/.test(inner)) return true;
    if (!hasWords(before) && !hasWords(after)) return true;
    return inner.split(/\s+/).length > 6;
}

/** Splits a scene's prose into narration and quoted spans, in reading order. */
export function splitProseIntoSpans(prose: unknown): ProseSpan[] {
    const plain = cleanProse(prose);
    if (!plain) return [];
    const paragraphs = plain
        .split(/\n\s*\n+/)
        .map((p) => p.replace(/\s+/g, ' ').trim())
        .filter(Boolean);

    const spans: ProseSpan[] = [];
    const seen = new Map<string, number>();
    let openAcrossParagraphs = false;

    const push = (kind: ProseSpan['kind'], text: string, paragraphIndex: number, continues = false) => {
        const trimmed = text.trim();
        if (!trimmed || !hasWords(trimmed)) return;
        const last = spans[spans.length - 1];
        if (kind === 'narration' && last && last.kind === 'narration' && last.paragraphIndex === paragraphIndex) {
            last.text = `${last.text} ${trimmed}`;
            last.spoken = last.text;
            return;
        }
        const span: ProseSpan = {
            index: spans.length,
            kind,
            text: trimmed,
            spoken: kind === 'quote' ? unquote(trimmed) : trimmed,
            paragraphIndex
        };
        if (kind === 'quote') {
            const base = fnv(span.spoken.replace(/[*_]/g, '').toLowerCase());
            const nth = seen.get(base) || 0;
            seen.set(base, nth + 1);
            span.key = `${base}.${nth}`;
            if (continues) span.continues = true;
        }
        spans.push(span);
    };

    paragraphs.forEach((para, pIdx) => {
        const continues = openAcrossParagraphs && OPENERS.includes(para[0]);
        openAcrossParagraphs = false;
        let cursor = 0;
        let i = 0;
        let firstQuote = true;
        while (i < para.length) {
            const ch = para[i];
            if (!OPENERS.includes(ch) || (ch === '"' && i > 0 && /[\p{L}\p{N}]/u.test(para[i - 1]))) {
                i++;
                continue;
            }
            const closer = ch === '"' ? '"' : '”';
            let end = para.indexOf(closer, i + 1);
            let unclosed = false;
            if (end < 0) {
                end = para.length - 1;
                unclosed = true;
            }
            const quoted = para.slice(i, end + 1);
            const before = para.slice(cursor, i);
            const after = para.slice(end + 1);
            if (unclosed || isSpeech(quoted, para.slice(0, i), after)) {
                push('narration', before, pIdx);
                push('quote', quoted, pIdx, continues && firstQuote && !hasWords(para.slice(0, i)));
                cursor = end + 1;
                if (unclosed) openAcrossParagraphs = true;
            }
            firstQuote = false;
            i = end + 1;
        }
        push('narration', para.slice(cursor), pIdx);
    });

    return spans.map((span, index) => ({ ...span, index }));
}
