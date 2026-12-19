/**
 * @module domain/audio/ruleSpeakerAssignment
 * Rule-based speaker naming for prose spans ("said Mara"), pronoun tagging, and
 * canonical speaker resolution against the cast list.
 */

import { escapeRegex } from './proseSpanSplitter';
import type {
    ProseSpan,
    SheetCastMember,
    SheetLine
} from './performanceSheetTypes';

const SPEECH_VERBS =
    'said|says|asked|asks|replied|replies|answered|answers|whispered|whispers|murmured|murmurs|muttered|mutters|shouted|shouts|called|calls|cried|cries|snapped|snaps|added|adds|continued|continues|began|begins|agreed|agrees|admitted|admits|insisted|insists|demanded|demands|told|tells|offered|offers|warned|warns|sighed|sighs|laughed|laughs|hissed|hisses|growled|growls|breathed|breathes|pleaded|pleads|protested|protests|repeated|repeats|echoed|echoes|suggested|suggests|announced|announces|explained|explains|observed|observes|remarked|remarks|interrupted|interrupts|managed|manages|went on|goes on|yelled|yells|screamed|screams|groaned|groans|countered|counters|conceded|concedes|declared|declares|wondered|wonders|ventured|ventures|returned|returns|promised|promises|lied|lies|joked|jokes|teased|teases|corrected|corrects|finished|finishes|stammered|stammers|blurted|blurts|mumbled|mumbles|confessed|confesses|urged|urges|ordered|orders|begged|begs|prompted|prompts|supplied|supplies|tried|tries';
const PRONOUNS = 'he|she|they';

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

export function canonicalSpeaker(raw: string, cast: SheetCastMember[]): string {
    const wanted = raw.trim().toLowerCase();
    if (!wanted || wanted === 'narrator' || wanted === '?') return '';
    const names = castNames(cast || []);
    const hit = names.find((n) => new RegExp(`^${n.pattern}$`, 'iu').test(raw.trim()));
    if (hit) return hit.canonical;
    const exact = (cast || []).find((m) => String(m?.name || '').trim().toLowerCase() === wanted);
    return exact ? String(exact.name).trim() : '';
}

/** A delivery note kept short and about the voice: no brackets, quotes or markup, 12 words at most. */
