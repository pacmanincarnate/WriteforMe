/**
 * @module domain/slop/phrases
 * Finds wording that keeps coming back: the same run of three to eight words used again and
 * again, inside one scene or across the last few. Word lists cannot catch this, because the
 * phrase is the model's own habit in this story ("the weight of it", "something like relief").
 * Deterministic; nothing here calls a model.
 */

export const PHRASE_MIN_WORDS = 3;
export const PHRASE_MAX_WORDS = 8;
export const PHRASE_MAX_FINDINGS = 30;

export interface PhrasePassage {
    id: string;
    text: string;
}

export interface RepeatedPhrase {
    phrase: string;
    words: number;
    /** Times the phrase occurs, not counting overlaps with itself. */
    count: number;
    /** How many of the passages hold it. */
    passageCount: number;
    /** Where it occurs: passage index and character offsets. */
    spans: Array<{ passage: number; start: number; end: number }>;
}

const WORD_RX = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const BOUNDARY_RX = /[.!?;:\n\r]/;

/** A phrase made only of these says nothing about habit ("it was in the"). */
const COMMON = new Set(
    (
        'a an and are as at be been being but by did do does for from had has have he her hers him his i if in ' +
        'into is it its me my of on or our she so that the their them then there these they this those to too ' +
        'us was we were what when where which who will with would you your said says not no'
    ).split(' ')
);

interface Token {
    word: string;
    start: number;
    end: number;
    /** Sentence number: a phrase never runs across a sentence break. */
    segment: number;
}

function tokensOf(text: string): Token[] {
    const result: Token[] = [];
    let segment = 0;
    let previous = 0;
    for (const match of text.matchAll(WORD_RX)) {
        const start = match.index ?? 0;
        if (BOUNDARY_RX.test(text.slice(previous, start))) segment++;
        const word = match[0].normalize('NFKC').toLowerCase().replace(/’/g, "'");
        result.push({ word, start, end: start + match[0].length, segment });
        previous = start + match[0].length;
    }
    return result;
}

function* windowsOf(tokens: Token[], skip: ReadonlySet<string>): Generator<[string, number, number]> {
    for (let start = 0; start < tokens.length; start++) {
        const limit = Math.min(PHRASE_MAX_WORDS, tokens.length - start);
        for (let size = PHRASE_MIN_WORDS; size <= limit; size++) {
            const end = start + size - 1;
            if (tokens[start].segment !== tokens[end].segment) break;
            const words = tokens.slice(start, end + 1).map((t) => t.word);
            if (words.every((w) => COMMON.has(w))) continue;
            // A phrase that is mostly a name ("said Mara Voss") is the story, not a habit.
            if (words.filter((w) => !COMMON.has(w)).every((w) => skip.has(w))) continue;
            yield [words.join(' '), tokens[start].start, tokens[end].end];
        }
    }
}

type Span = { passage: number; start: number; end: number };

function overlapsCovered(span: Span, covered: Map<number, Array<[number, number]>>): boolean {
    const ranges = covered.get(span.passage) || [];
    return ranges.some(([left, right]) => {
        const shared = Math.min(span.end, right) - Math.max(span.start, left);
        return shared > (span.end - span.start) / 2;
    });
}

/**
 * The phrases used at least `minimum` times across the passages, longest and most used first.
 * A shorter phrase that only occurs inside a longer one already reported is left out.
 */
export function detectRepeatedPhrases(
    passages: readonly PhrasePassage[],
    options: { minimum?: number; ignoreWords?: Iterable<string> } = {}
): RepeatedPhrase[] {
    const minimum = Math.max(2, options.minimum ?? 3);
    const skip = new Set<string>();
    for (const word of options.ignoreWords || []) {
        for (const part of String(word).toLowerCase().split(/[^\p{L}\p{N}']+/u)) {
            if (part) skip.add(part);
        }
    }

    const tokenised = passages.map((p) => tokensOf(String(p.text || '')));
    const counts = new Map<string, number>();
    for (const tokens of tokenised) {
        for (const [phrase] of windowsOf(tokens, skip)) {
            counts.set(phrase, (counts.get(phrase) || 0) + 1);
        }
    }

    const matches = new Map<string, Span[]>();
    tokenised.forEach((tokens, passage) => {
        const ends = new Map<string, number>();
        for (const [phrase, start, end] of windowsOf(tokens, skip)) {
            if ((counts.get(phrase) || 0) < minimum) continue;
            if (start < (ends.get(phrase) || 0)) continue;
            const list = matches.get(phrase) || [];
            list.push({ passage, start, end });
            matches.set(phrase, list);
            ends.set(phrase, end);
        }
    });

    const ranked = [...matches.entries()]
        .filter(([, spans]) => spans.length >= minimum)
        .sort(([a, sa], [b, sb]) => {
            const wa = a.split(' ').length;
            const wb = b.split(' ').length;
            return sb.length * wb - sa.length * wa || wb - wa || a.localeCompare(b);
        });

    const covered = new Map<number, Array<[number, number]>>();
    const findings: RepeatedPhrase[] = [];
    for (const [phrase, spans] of ranked) {
        if (spans.filter((span) => !overlapsCovered(span, covered)).length < minimum) continue;
        if (findings.length >= PHRASE_MAX_FINDINGS) break;
        findings.push({
            phrase,
            words: phrase.split(' ').length,
            count: spans.length,
            passageCount: new Set(spans.map((s) => s.passage)).size,
            spans
        });
        for (const span of spans) {
            const ranges = covered.get(span.passage) || [];
            ranges.push([span.start, span.end]);
            covered.set(span.passage, ranges);
        }
    }
    return findings;
}

/** The wording the last scenes keep reusing, as a quoted list, or '' when there is none. */
export function phraseHabitsFound(
    passages: readonly PhrasePassage[],
    options: { minimumScenes?: number; shown?: number; ignoreWords?: Iterable<string> } = {}
): string {
    const minimumScenes = options.minimumScenes ?? 3;
    const shown = options.shown ?? 5;
    if (passages.length < minimumScenes) return '';
    return detectRepeatedPhrases(passages, { minimum: minimumScenes, ignoreWords: options.ignoreWords })
        .filter((found) => found.passageCount >= minimumScenes)
        .sort((a, b) => b.passageCount - a.passageCount || b.words - a.words || a.phrase.localeCompare(b.phrase))
        .slice(0, shown)
        .map((h) => `"${h.phrase}" (${h.passageCount} of the last ${passages.length} scenes)`)
        .join(', ');
}

/** One prompt line naming wording the last scenes keep reusing, or '' when there is none. */
export function phraseHabitsLine(
    passages: readonly PhrasePassage[],
    options: { minimumScenes?: number; shown?: number; ignoreWords?: Iterable<string> } = {}
): string {
    const listed = phraseHabitsFound(passages, options);
    if (!listed) return '';
    return `Wording the recent scenes keep reusing: ${listed}. Do not use these phrases in this scene; say it another way.`;
}

/** The written scenes just before scene `seq`-`s`, oldest first, at most `limit` of them. */
export function recentScenePassages(
    prose: unknown,
    seq: number,
    s: number,
    limit = 6
): PhrasePassage[] {
    if (!prose || typeof prose !== 'object') return [];
    const found: Array<{ seq: number; scene: number; text: string }> = [];
    for (const [key, entry] of Object.entries(prose as Record<string, unknown>)) {
        const match = /^(\d+)-(\d+)$/.exec(key);
        if (!match) continue;
        const at = { seq: Number(match[1]), scene: Number(match[2]) };
        if (at.seq > seq || (at.seq === seq && at.scene >= s)) continue;
        const text =
            typeof entry === 'string'
                ? entry
                : entry && typeof entry === 'object'
                  ? String((entry as { final?: unknown }).final || '')
                  : '';
        if (text.trim()) found.push({ ...at, text });
    }
    return found
        .sort((a, b) => a.seq - b.seq || a.scene - b.scene)
        .slice(-limit)
        .map((f) => ({ id: `${f.seq}-${f.scene}`, text: f.text }));
}

export interface OverusedSingleWord {
    word: string;
    count: number;
    scenes: number;
}

export interface DetectOverusedSingleWordsOptions {
    ignoreWords?: Iterable<string>;
    minWordLength?: number;
    minScenes?: number;
    recentWindow?: number;
    burstWindow?: number;
    burstHits?: number;
}

const SINGLE_WORD_STOPWORDS = new Set(
    (
        'about above across after again against almost alone along already also always among another any ' +
        'anyone anything anyway anywhere around asked asking away back became because become becomes becoming ' +
        'been before began begin beginning behind being below beneath beside besides between beyond both ' +
        'brought brother called calling came cannot catch caught chair child children closed closing cold ' +
        'come comes coming could couldn dark darkness day days didn different does doesn doing done door ' +
        'doors down during each earlier early either else enough even every everyone everything everywhere ' +
        'eyes face faced facing father feel feeling feels felt figure filled finally find finding fine ' +
        'finger fingers first floor followed following forward found four friend friends front full gave ' +
        'getting give given gives giving glanced glancing goes going gone good gotten great ground group ' +
        'hand hands happened happening happens hard head heard hearing heart held help helped here herself ' +
        'high himself hold holding home hours house however human idea inside instead into itself just ' +
        'keep keeping kept knew know knowing known knows large last late later laughed laughing leaned leaning ' +
        'least leave leaving left less life light like likely line lines little live lived lives living ' +
        'long longer look looked looking looks lost loud made make makes making many matter maybe mean ' +
        'meant might mind minute minutes moment moments months more morning most mother mouth move moved ' +
        'moves moving much must myself name named names near nearly need needed needs neither never next ' +
        'night nights nodded nodding none normal nothing notice noticed noticing number numbers often once ' +
        'only onto open opened opening other others otherwise ought ours ourselves outside over own ' +
        'part passed passing past people perhaps person place placed places plain plan point possible ' +
        'pressed pressing pulled pulling pushed pushing put putting question questions quickly quiet ' +
        'quite rather reached reaching read ready real really reason remembered room rooms round said ' +
        'same saying says second seconds see seeing seem seemed seems seen sense several shook short ' +
        'should shouldn show showed showing shown side sides sighed sighing silence silent simple simply ' +
        'since sister sisters sitting sleep slowly small smiled smiling some someone something sometimes ' +
        'somewhere soon sort sound sounded sounds spoke spoken stand standing start started starting ' +
        'state stayed staying step stepped stepping still stood stop stopped stopping story straight ' +
        'street strong subtle sudden suddenly supposed sure table take taken takes taking talk talked ' +
        'talking tell telling tells than that their theirs them themselves then there these they thing ' +
        'things think thinking third this those though thought thoughts three through throughout time ' +
        'times today together told tomorrow tonight took toward towards tried tries true truly try trying ' +
        'turn turned turning twice under understand understood until upon used uses using usually very ' +
        'voice voices wait waited waiting walk walked walking wall walls want wanted wanting warm wasn ' +
        'watch watched watching water ways week weeks well went were weren what whatever when whenever ' +
        'where wherever whether which while white whole whom whose why wide will wind window windows ' +
        'with within without woman women wonder wondered wondering word words work worked working world ' +
        'would wouldn write writing written wrong wrote year years yesterday your yours yourself yourselves'
    ).split(' ')
);

function buildIgnoreSet(ignoreWords?: Iterable<string>): Set<string> {
    const skip = new Set<string>();
    for (const entry of ignoreWords || []) {
        for (const part of String(entry || '')
            .toLowerCase()
            .replace(/’/g, "'")
            .replace(/'s\b/g, '')
            .split(/[^a-z]+/)) {
            if (part.length >= 2) skip.add(part);
        }
    }
    return skip;
}

/**
 * Catches distinctive single-word crutches (e.g. "sternum", "ozone") recurring across
 * recent scenes or bursting heavily in the most recent scenes, while ignoring common prose
 * words, cast names, and story/lore proper nouns.
 */
export function detectOverusedSingleWords(
    recentSceneTexts: readonly string[],
    options: DetectOverusedSingleWordsOptions = {}
): OverusedSingleWord[] {
    const recentWindow = Math.max(1, options.recentWindow ?? 6);
    const burstWindow = Math.max(1, options.burstWindow ?? 3);
    const minWordLength = Math.max(3, options.minWordLength ?? 4);
    const minScenes = Math.max(2, options.minScenes ?? 3);
    const burstHits = Math.max(2, options.burstHits ?? 4);

    const windowTexts = recentSceneTexts
        .map((t) => String(t || '').trim())
        .filter(Boolean)
        .slice(-recentWindow);
    if (windowTexts.length === 0) return [];

    const skip = buildIgnoreSet(options.ignoreWords);
    const totalCounts = new Map<string, number>();
    const scenePresence = new Map<string, number>();
    const burstCounts = new Map<string, number>();
    const burstStartIdx = Math.max(0, windowTexts.length - burstWindow);

    windowTexts.forEach((text, idx) => {
        const seenInScene = new Set<string>();
        const cleaned = text
            .replace(/<[^>]+>/g, ' ')
            .toLowerCase()
            .replace(/’/g, "'")
            .replace(/'s\b/g, '');
        for (const match of cleaned.matchAll(/\b[a-z]{3,}\b/g)) {
            const word = match[0];
            if (word.length < minWordLength) continue;
            if (COMMON.has(word) || SINGLE_WORD_STOPWORDS.has(word) || skip.has(word)) continue;
            totalCounts.set(word, (totalCounts.get(word) || 0) + 1);
            if (!seenInScene.has(word)) {
                seenInScene.add(word);
                scenePresence.set(word, (scenePresence.get(word) || 0) + 1);
            }
            if (idx >= burstStartIdx) {
                burstCounts.set(word, (burstCounts.get(word) || 0) + 1);
            }
        }
    });

    const flagged: OverusedSingleWord[] = [];
    for (const [word, count] of totalCounts.entries()) {
        const scenes = scenePresence.get(word) || 0;
        const burst = burstCounts.get(word) || 0;
        if (scenes >= minScenes || burst >= burstHits) {
            flagged.push({ word, count, scenes });
        }
    }

    return flagged
        .sort((a, b) => b.scenes - a.scenes || b.count - a.count || a.word.localeCompare(b.word))
        .slice(0, 12);
}
