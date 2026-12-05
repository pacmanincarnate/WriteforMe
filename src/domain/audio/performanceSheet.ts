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

const OPENERS = '"“';
const SPEECH_VERBS =
    'said|says|asked|asks|replied|replies|answered|answers|whispered|whispers|murmured|murmurs|muttered|mutters|shouted|shouts|called|calls|cried|cries|snapped|snaps|added|adds|continued|continues|began|begins|agreed|agrees|admitted|admits|insisted|insists|demanded|demands|told|tells|offered|offers|warned|warns|sighed|sighs|laughed|laughs|hissed|hisses|growled|growls|breathed|breathes|pleaded|pleads|protested|protests|repeated|repeats|echoed|echoes|suggested|suggests|announced|announces|explained|explains|observed|observes|remarked|remarks|interrupted|interrupts|managed|manages|went on|goes on|yelled|yells|screamed|screams|groaned|groans|countered|counters|conceded|concedes|declared|declares|wondered|wonders|ventured|ventures|returned|returns|promised|promises|lied|lies|joked|jokes|teased|teases|corrected|corrects|finished|finishes|stammered|stammers|blurted|blurts|mumbled|mumbles|confessed|confesses|urged|urges|ordered|orders|begged|begs|prompted|prompts|supplied|supplies|tried|tries';
const PRONOUNS = 'he|she|they';

function fnv(text: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
}

function escapeRegex(text: string): string {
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

function hasWords(text: string): boolean {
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

interface NameEntry {
    canonical: string;
    pattern: string;
    gender: 'he' | 'she' | 'they' | null;
}

function genderOf(member: SheetCastMember): NameEntry['gender'] {
    const raw = String(member.gender || member.details?.gender || '')
        .trim()
        .toLowerCase();
    if (!raw) return null;
    if (/^(?:f|female|woman|girl|she)\b/.test(raw)) return 'she';
    if (/^(?:m|male|man|boy|he)\b/.test(raw)) return 'he';
    if (/non-?binary|they|enby/.test(raw)) return 'they';
    return null;
}

/** Every way the prose may name a cast member, longest first; a word two members share is dropped. */
function castNames(cast: SheetCastMember[]): NameEntry[] {
    const owners = new Map<string, Set<string>>();
    const entries: Array<{ label: string; canonical: string; gender: NameEntry['gender'] }> = [];
    for (const member of cast || []) {
        const canonical = String(member?.name || '').trim();
        if (!canonical || canonical.toLowerCase() === 'narrator') continue;
        const aliasSource = Array.isArray(member.aliases)
            ? member.aliases
            : Array.isArray(member.details?.aliases)
              ? member.details.aliases
              : [];
        const labels = new Set<string>([canonical]);
        const first = canonical.split(/\s+/)[0];
        if (first && first.length >= 2 && !/^(?:the|mr|mrs|ms|dr|sir|lady|lord|miss)\.?$/i.test(first)) {
            labels.add(first);
        }
        (aliasSource as unknown[]).forEach((alias) => {
            const label = String(alias || '').trim();
            if (label.length >= 2) labels.add(label);
        });
        labels.forEach((label) => {
            const lower = label.toLowerCase();
            if (!owners.has(lower)) owners.set(lower, new Set());
            owners.get(lower)!.add(canonical);
            entries.push({ label, canonical, gender: genderOf(member) });
        });
    }
    return entries
        .filter((entry) => owners.get(entry.label.toLowerCase())!.size === 1)
        .sort((a, b) => b.label.length - a.label.length)
        .map((entry) => ({
            canonical: entry.canonical,
            pattern: escapeRegex(entry.label),
            gender: entry.gender
        }));
}

function namedIn(text: string, names: NameEntry[]): string[] {
    const found = new Set<string>();
    for (const name of names) {
        if (new RegExp(`(?<![\\p{L}\\p{N}])${name.pattern}(?![\\p{L}\\p{N}])`, 'u').test(text)) {
            found.add(name.canonical);
        }
    }
    return Array.from(found);
}

/** The cast member a speech tag beside the quote names, e.g. `"…," Mara said` or `said Mara`. */
function taggedSpeaker(before: string, after: string, names: NameEntry[]): string {
    const adverb = '(?:\\s+\\p{L}+ly)?';
    for (const name of names) {
        const n = name.pattern;
        const afterTag = new RegExp(
            `^\\s*,?\\s*(?:${n}${adverb}\\s+(?:${SPEECH_VERBS})|(?:${SPEECH_VERBS})\\s+${n})(?![\\p{L}\\p{N}])`,
            'u'
        );
        const beforeTag = new RegExp(
            `(?<![\\p{L}\\p{N}])(?:${n}${adverb}\\s+(?:${SPEECH_VERBS})|(?:${SPEECH_VERBS})\\s+${n})${adverb}\\s*[,:]?\\s*$`,
            'u'
        );
        if (afterTag.test(after) || beforeTag.test(before)) return name.canonical;
    }
    return '';
}

function pronounTag(before: string, after: string): 'he' | 'she' | 'they' | null {
    const afterTag = new RegExp(`^\\s*,?\\s*(${PRONOUNS})\\s+(?:\\p{L}+ly\\s+)?(?:${SPEECH_VERBS})\\b`, 'iu');
    const beforeTag = new RegExp(`\\b(${PRONOUNS})\\s+(?:${SPEECH_VERBS})(?:\\s+\\p{L}+ly)?\\s*[,:]?\\s*$`, 'iu');
    const m = afterTag.exec(after) || beforeTag.exec(before);
    return m ? (m[1].toLowerCase() as 'he' | 'she' | 'they') : null;
}

/**
 * Names the speaker of each quote the prose itself settles. Rules, in order:
 * a speech tag naming a cast member; a pronoun tag when one person of that gender is in the
 * scene; an action beat that opens on the only cast member named in the paragraph; other
 * quotes in the same paragraph and speeches carried across paragraphs; then strict
 * alternation through a run of bare quote paragraphs between two known speakers.
 */
export function assignSpeakersByRules(spans: ProseSpan[], cast: SheetCastMember[]): Record<string, SheetLine> {
    const names = castNames(cast || []);
    const lines: Record<string, SheetLine> = {};
    if (names.length === 0 || spans.length === 0) return lines;

    const sceneText = spans
        .filter((s) => s.kind === 'narration')
        .map((s) => s.text)
        .join(' ');
    const present = namedIn(sceneText, names);
    const byGender = (g: 'he' | 'she' | 'they') =>
        Array.from(new Set(names.filter((n) => n.gender === g && present.includes(n.canonical)).map((n) => n.canonical)));

    const paragraphs = new Map<number, ProseSpan[]>();
    spans.forEach((span) => {
        if (!paragraphs.has(span.paragraphIndex)) paragraphs.set(span.paragraphIndex, []);
        paragraphs.get(span.paragraphIndex)!.push(span);
    });

    const paragraphSpeaker = new Map<number, string>();
    const paragraphFirm = new Map<number, boolean>();

    paragraphs.forEach((group, pIdx) => {
        const quotes = group.filter((s) => s.kind === 'quote');
        if (quotes.length === 0) return;
        let speaker = '';
        let firm = false;
        let sawPronoun: 'he' | 'she' | 'they' | null = null;
        for (const quote of quotes) {
            const pos = group.indexOf(quote);
            const before = group[pos - 1]?.kind === 'narration' ? group[pos - 1].text : '';
            const after = group[pos + 1]?.kind === 'narration' ? group[pos + 1].text : '';
            const tagged = taggedSpeaker(before, after, names);
            if (tagged) {
                speaker = tagged;
                firm = true;
                break;
            }
            sawPronoun = sawPronoun || pronounTag(before, after);
        }
        const narration = group
            .filter((s) => s.kind === 'narration')
            .map((s) => s.text)
            .join(' ');
        if (!speaker && sawPronoun) {
            const candidates = byGender(sawPronoun);
            const inParagraph = namedIn(narration, names).filter((n) => candidates.includes(n));
            if (candidates.length === 1) speaker = candidates[0];
            else if (inParagraph.length === 1) speaker = inParagraph[0];
        }
        if (!speaker && !sawPronoun && narration) {
            const inParagraph = namedIn(narration, names);
            if (inParagraph.length === 1) {
                const entry = names.filter((n) => n.canonical === inParagraph[0]);
                const opens = entry.some((n) =>
                    new RegExp(`(?:^|[.!?\\u2026]["\\u201d]?\\s+)${n.pattern}(?![\\p{L}\\p{N}])`, 'u').test(narration)
                );
                if (opens) speaker = inParagraph[0];
            }
        }
        if (speaker) {
            paragraphSpeaker.set(pIdx, speaker);
            paragraphFirm.set(pIdx, firm);
        }
    });

    const order = Array.from(paragraphs.keys()).sort((a, b) => a - b);
    const dialogueParagraphs = order.filter((pIdx) => paragraphs.get(pIdx)!.some((s) => s.kind === 'quote'));
    dialogueParagraphs.forEach((pIdx, at) => {
        if (paragraphSpeaker.has(pIdx)) return;
        const group = paragraphs.get(pIdx)!;
        const prev = dialogueParagraphs[at - 1];
        if (prev === undefined || prev !== pIdx - 1) return;
        if (group[0].kind === 'quote' && group[0].continues && paragraphSpeaker.has(prev)) {
            paragraphSpeaker.set(pIdx, paragraphSpeaker.get(prev)!);
            return;
        }
        const bare = group.every((s) => s.kind === 'quote');
        const prevPrev = dialogueParagraphs[at - 2];
        if (!bare || prevPrev === undefined || prevPrev !== pIdx - 2) return;
        const a = paragraphSpeaker.get(prevPrev);
        const b = paragraphSpeaker.get(prev);
        if (a && b && a !== b) paragraphSpeaker.set(pIdx, a);
    });

    spans.forEach((span) => {
        if (span.kind !== 'quote' || !span.key) return;
        const speaker = paragraphSpeaker.get(span.paragraphIndex);
        if (!speaker) return;
        lines[span.key] = {
            speaker,
            source: 'rule',
            ...(paragraphFirm.get(span.paragraphIndex) ? { firm: true } : {})
        };
    });
    return lines;
}

function canonicalSpeaker(raw: string, cast: SheetCastMember[]): string {
    const wanted = raw.trim().toLowerCase();
    if (!wanted || wanted === 'narrator' || wanted === '?') return '';
    const names = castNames(cast || []);
    const hit = names.find((n) => new RegExp(`^${n.pattern}$`, 'iu').test(raw.trim()));
    if (hit) return hit.canonical;
    const exact = (cast || []).find((m) => String(m?.name || '').trim().toLowerCase() === wanted);
    return exact ? String(exact.name).trim() : '';
}

/** A delivery note kept short and about the voice: no brackets, quotes or markup, 12 words at most. */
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
export function sceneProseText(story: SceneAudioStory | null | undefined, seqIdx: number, sceneIdx: number): string {
    const raw = story?.prose?.[`${seqIdx}-${sceneIdx}`];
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
    seqIdx: number,
    sceneIdx: number,
    proseOverride?: unknown
): string {
    const prose =
        typeof proseOverride === 'string' && proseOverride.trim()
            ? proseOverride.trim()
            : sceneProseText(story, seqIdx, sceneIdx);
    if (!prose) return prose;
    const list = story?.pronunciations;
    if (!isFullCastStory(story)) {
        return speakAs(prose, list, { script: story?.writing_mode === 'audio_drama' });
    }
    const cast = Array.isArray(story?.cast) ? (story.cast as SheetCastMember[]) : [];
    const sheet = readPerformanceSheet(story?.performance_sheets?.[`${seqIdx}-${sceneIdx}`]);
    const script = toPerformanceScript(prose, sheet, cast);
    return script ? speakAs(script, list, { script: true }) : speakAs(prose, list);
}
