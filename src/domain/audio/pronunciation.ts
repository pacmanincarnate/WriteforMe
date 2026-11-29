/**
 * @module domain/audio/pronunciation
 * A story's pronunciation list: how a written term is said aloud ("602" as "six-oh-two").
 * It changes only the text handed to the voices. The stored prose and every screen that shows
 * it keep the term as written. See `docs/PRONUNCIATION.md`.
 */

export interface Pronunciation {
    /** The term as it is written in the prose. */
    term: string;
    /** What the voices are given in its place. */
    spoken: string;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
/** A `[cue]` or `<tag>`: direction for the voice engine, never read aloud. */
const DIRECTION = /(\[[^\]\n]*\]|<[^>\n]*>)/;
/** The speaker label that opens a script line: `Mara Voss:`, `**MARA** (quietly):`. */
const SPEAKER_LABEL = /^\s*[*_]*[\p{L}\p{N}_'’\s.\-&/]{1,50}[*_]*(?:\s*\([^)\n]*\))?[*_]*:(?=\s)/u;

const tidy = (value: unknown): string =>
    typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

/** A spoken form may not carry marks that would be read as a cue, a tag or a quotation. */
const tidySpoken = (value: unknown): string => tidy(tidy(value).replace(/[[\]<>"“”]/g, ' '));

const foldKey = (value: string): string => value.replace(/\s+/g, ' ').toLowerCase();
const hasCapital = (value: string): boolean => value !== value.toLowerCase();

/** The rows of a stored list as typed, for the editor. Half-filled rows are kept. */
export function pronunciationRows(raw: unknown): Pronunciation[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
        .map((row) => ({
            term: typeof row.term === 'string' ? row.term : '',
            spoken: typeof row.spoken === 'string' ? row.spoken : ''
        }));
}

/** The usable entries of a stored list: both sides filled, the first row for a term wins. */
export function readPronunciations(raw: unknown): Pronunciation[] {
    const seen = new Set<string>();
    const out: Pronunciation[] = [];
    pronunciationRows(raw).forEach((row) => {
        const term = tidy(row.term);
        const spoken = tidySpoken(row.spoken);
        if (!term || !spoken || term === spoken || seen.has(term)) return;
        seen.add(term);
        out.push({ term, spoken });
    });
    return out;
}

/** The closed row's one line: the terms, as written. Nothing for an empty list. */
export function pronunciationSummary(raw: unknown): string | undefined {
    const terms = readPronunciations(raw).map((entry) => entry.term);
    return terms.length ? terms.join(', ') : undefined;
}

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * One pattern for every phrase, longest first, each matched only as a whole word: "602" is not
 * found inside "1602" or "602nd", and "Ann" is not found inside "Anna".
 */
function wholeWordPattern(phrases: string[]): RegExp | null {
    const parts = [...new Set(phrases.filter(Boolean))]
        .sort((a, b) => b.length - a.length)
        .map((phrase) => {
            const body = phrase.split(/\s+/).map(escapeRegex).join('\\s+');
            const head = WORD_CHAR.test(phrase[0]) ? '(?<![\\p{L}\\p{N}])' : '';
            const tail = WORD_CHAR.test(phrase[phrase.length - 1]) ? '(?![\\p{L}\\p{N}])' : '';
            return `${head}${body}${tail}`;
        });
    return parts.length ? new RegExp(parts.join('|'), 'giu') : null;
}

/**
 * Which entry a found piece of text belongs to. A term typed in lower case matches any
 * capitalisation. A term typed with a capital matches as typed or in full capitals, so
 * "Reading" the town is respelled and "reading" a book is not, while a shouted "READING" is.
 */
function entryFor(found: string, entries: Pronunciation[]): Pronunciation | undefined {
    const key = foldKey(found);
    const same = entries.filter((entry) => foldKey(entry.term) === key);
    const shape = found.replace(/\s+/g, ' ');
    return (
        same.find((entry) => entry.term === shape) ||
        same.find((entry) => hasCapital(entry.term) && entry.term.toUpperCase() === shape) ||
        same.find((entry) => !hasCapital(entry.term))
    );
}

function respell(text: string, pattern: RegExp, entries: Pronunciation[]): string {
    return text
        .split(DIRECTION)
        .map((part, index) =>
            index % 2 === 1
                ? part
                : part.replace(pattern, (found) => entryFor(found, entries)?.spoken ?? found)
        )
        .join('');
}

export interface SpeakAsOptions {
    /** The text is an Audio Drama script: the speaker label opening a line is left alone. */
    script?: boolean;
}

/**
 * The text as the voices should be given it. `[cues]` and `<tags>` are never touched, and in
 * a script neither are speaker labels, because the cast's voices are found by those names.
 */
export function speakAs(text: string, list: unknown, options: SpeakAsOptions = {}): string {
    if (!text) return text;
    const entries = readPronunciations(list);
    const pattern = wholeWordPattern(entries.map((entry) => entry.term));
    if (!pattern) return text;
    if (!options.script) return respell(text, pattern, entries);
    return text
        .split('\n')
        .map((line) => {
            const label = SPEAKER_LABEL.exec(line)?.[0] ?? '';
            return label + respell(line.slice(label.length), pattern, entries);
        })
        .join('\n');
}

/**
 * The reverse, for finding a spoken line on the page: each spoken form is put back as the
 * term the page shows.
 */
export function asWritten(text: string, list: unknown): string {
    if (!text) return text;
    const entries = readPronunciations(list);
    const pattern = wholeWordPattern(entries.map((entry) => entry.spoken));
    if (!pattern) return text;
    return text.replace(pattern, (found) => {
        const key = foldKey(found);
        return entries.find((entry) => foldKey(entry.spoken) === key)?.term ?? found;
    });
}
