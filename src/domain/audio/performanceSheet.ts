/**
 * @module domain/audio/performanceSheet
 * Full-Cast Novel: who speaks each quoted line of a novel scene, and how.
 *
 * The prose is never changed. Code splits it into narration and quoted spans, simple rules
 * name the speaker where the prose says so ("said Mara"), and a tagger model may settle the
 * rest and add a delivery note. The answers live in a performance sheet stored beside the
 * scene's prose and keyed by the quoted words, so editing one line loses only that line's
 * entry. For audio, prose plus sheet are rendered as the `Speaker: [delivery] words` script
 * the Audio Drama parser and every voice tier already read.
 */

import { speakAs } from './pronunciation';
import { isFullCastStory } from './performanceSheetTypes';
import { assignSpeakersByRules, canonicalSpeaker } from './ruleSpeakerAssignment';
import { hasWords, splitProseIntoSpans } from './proseSpanSplitter';
import type {
    PerformanceSheet,
    ProseSpan,
    SheetCastMember,
    SheetLine
} from './performanceSheetTypes';

export * from './performanceSheetTypes';
export * from './proseSpanSplitter';
export * from './ruleSpeakerAssignment';

export function cleanDelivery(raw: unknown): string {
    const text = String(raw || '')
        .replace(/[[\](){}<>"“”*_`|]/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '')
        .trim();
    if (!/\p{L}/u.test(text)) return '';
    return text.split(' ').slice(0, 12).join(' ').slice(0, 90).trim();
}

/** The scene as the tagger sees it: the prose unchanged, each quote prefixed with its number. */
export function numberedSceneForTagger(spans: ProseSpan[]): string {
    const out: string[] = [];
    let paragraph = -1;
    let n = 0;
    spans.forEach((span) => {
        const piece = span.kind === 'quote' ? `[L${++n}]${span.text}` : span.text;
        if (span.paragraphIndex !== paragraph) {
            out.push(piece);
            paragraph = span.paragraphIndex;
        } else {
            out[out.length - 1] = `${out[out.length - 1]} ${piece}`;
        }
    });
    return out.join('\n\n');
}

/**
 * Reads the tagger's answer (`L3 | Mara | low, furious`) into sheet lines. A line number the
 * scene does not have, or a speaker who is not in the cast, is dropped; the answer carries no
 * text, so nothing it says can reach the prose.
 */
export function parseTaggerAnswer(
    answer: unknown,
    spans: ProseSpan[],
    cast: SheetCastMember[]
): Record<string, SheetLine> {
    const quotes = spans.filter((s) => s.kind === 'quote');
    const lines: Record<string, SheetLine> = {};
    String(answer || '')
        .split('\n')
        .forEach((row) => {
            const m = row.match(/^\s*[-*]?\s*\[?L\s*(\d+)\]?\s*[|:]\s*([^|]*?)\s*(?:\|\s*(.*))?$/i);
            if (!m) return;
            const quote = quotes[Number(m[1]) - 1];
            if (!quote?.key) return;
            const speaker = canonicalSpeaker(m[2] || '', cast);
            const delivery = speaker ? cleanDelivery(m[3]) : '';
            lines[quote.key] = { speaker, source: 'model', ...(delivery ? { delivery } : {}) };
        });
    return lines;
}

/**
 * Lays the tagger's answer over the rules. A speaker the prose names outright stays; the
 * model settles the others and supplies every delivery note.
 */
export function mergeSheetLines(
    rules: Record<string, SheetLine>,
    model: Record<string, SheetLine>
): Record<string, SheetLine> {
    const merged: Record<string, SheetLine> = { ...rules };
    Object.entries(model).forEach(([key, line]) => {
        const rule = rules[key];
        if (rule?.firm) {
            const agrees = line.delivery && line.speaker === rule.speaker;
            merged[key] = { ...rule, source: 'model', ...(agrees ? { delivery: line.delivery } : {}) };
        } else if (line.speaker || !rule) {
            merged[key] = line;
        }
    });
    return merged;
}

/** The quotes of this scene the stored sheet has never been asked about. */
export function untaggedQuoteCount(spans: ProseSpan[], sheet: PerformanceSheet | null | undefined): number {
    return spans.filter((s) => s.kind === 'quote' && s.key && sheet?.lines?.[s.key]?.source !== 'model').length;
}

export function readPerformanceSheet(raw: unknown): PerformanceSheet | null {
    if (!raw || typeof raw !== 'object') return null;
    const lines = (raw as { lines?: unknown }).lines;
    if (!lines || typeof lines !== 'object') return null;
    return { version: 1, lines: lines as Record<string, SheetLine> };
}

function speakLine(span: ProseSpan): string {
    return span.spoken
        .replace(/\*([^*]+)\*/g, (_m, inner: string) =>
            inner.trim().split(/\s+/).length <= 6 ? `<emphasis>${inner}</emphasis>` : inner
        )
        .replace(/(?<![\p{L}\p{N}])_([^_]+)_(?![\p{L}\p{N}])/gu, '$1')
        .replace(/[[\]]/g, '')
        .trim();
}

/** Narration as the Narrator reads it: no markup, and nothing the script parser takes for a cue. */
function narrate(text: string): string {
    return text
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/(?<![\p{L}\p{N}])_([^_]+)_(?![\p{L}\p{N}])/gu, '$1')
        .replace(/\s*\(([^()]*)\)/g, ', $1,')
        .replace(/,\s*([.,;:!?])/g, '$1')
        .replace(/[[\]]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Renders prose plus sheet as an Audio Drama script: narration on `Narrator:` lines, each
 * settled quote on its speaker's line with its delivery note. A quote nobody is named for
 * stays in the narration, marks and all. Returns '' when no cast member speaks, so the
 * caller keeps the plain narrator reading.
 */
export function toPerformanceScript(
    prose: unknown,
    sheet: PerformanceSheet | null | undefined,
    cast: SheetCastMember[]
): string {
    const spans = splitProseIntoSpans(prose);
    if (spans.length === 0) return '';
    const rules = assignSpeakersByRules(spans, cast);
    const stored = sheet?.lines || {};
    const turns: Array<{ speaker: string; text: string; paragraphIndex: number }> = [];
    let castLines = 0;

    spans.forEach((span) => {
        let speaker = '';
        let delivery = '';
        if (span.kind === 'quote' && span.key) {
            const line = stored[span.key] || rules[span.key];
            speaker = line ? canonicalSpeaker(line.speaker, cast) : '';
            delivery = speaker ? cleanDelivery(line?.delivery) : '';
        }
        if (speaker) {
            const words = speakLine(span);
            if (!hasWords(words)) return;
            castLines++;
            turns.push({
                speaker,
                text: delivery ? `[${delivery}] ${words}` : words,
                paragraphIndex: span.paragraphIndex
            });
            return;
        }
        const text = narrate(span.text);
        if (!hasWords(text)) return;
        const last = turns[turns.length - 1];
        if (last && last.speaker === 'Narrator' && last.paragraphIndex === span.paragraphIndex) {
            last.text = `${last.text} ${text}`;
        } else {
            turns.push({ speaker: 'Narrator', text, paragraphIndex: span.paragraphIndex });
        }
    });

    if (castLines === 0) return '';
    return turns.map((turn) => `${turn.speaker}: ${turn.text}`).join('\n\n');
}

export interface SceneAudioStory {
    writing_mode?: unknown;
    cast?: unknown;
    prose?: Record<string, unknown> | null;
    performance_sheets?: Record<string, unknown> | null;
    pronunciations?: unknown;
}

/** A scene's stored words, whichever shape the entry has. */
export function sceneProseText(story: SceneAudioStory | null | undefined, sequenceIndex: number, sceneIdx: number): string {
    const raw = story?.prose?.[`${sequenceIndex}-${sceneIdx}`];
    if (!raw) return '';
    if (typeof raw === 'string') return raw.trim();
    const rec = raw as Record<string, unknown>;
    const text = rec.final || rec.draft || rec.text || rec.content || '';
    return typeof text === 'string' ? text.trim() : '';
}

/**
 * The text the voice tiers are given for a scene: the prose itself, or for a Full-Cast Novel
 * the performance script made from it, with the story's pronunciation list applied last.
 * Every audio path reads a scene through here, so the stored-audio hash changes whenever the
 * sheet or the list does.
 */
export function sceneAudioText(
    story: SceneAudioStory | null | undefined,
    sequenceIndex: number,
    sceneIdx: number,
    proseOverride?: unknown
): string {
    const prose =
        typeof proseOverride === 'string' && proseOverride.trim()
            ? proseOverride.trim()
            : sceneProseText(story, sequenceIndex, sceneIdx);
    if (!prose) return prose;
    const list = story?.pronunciations;
    if (!isFullCastStory(story)) {
        return speakAs(prose, list, { script: story?.writing_mode === 'audio_drama' });
    }
    const cast = Array.isArray(story?.cast) ? (story.cast as SheetCastMember[]) : [];
    const sheet = readPerformanceSheet(story?.performance_sheets?.[`${sequenceIndex}-${sceneIdx}`]);
    const script = toPerformanceScript(prose, sheet, cast);
    return script ? speakAs(script, list, { script: true }) : speakAs(prose, list);
}

