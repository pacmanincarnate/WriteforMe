/**
 * @module domain/continuity/secretScrub
 * Keeps an unrevealed secret out of text a writer or character should not read.
 *
 * The first scrub replaced only the exact truth string, so the same secret in another word order
 * ("the ledger was forged by Mara") went straight through. This one also drops any sentence that
 * carries most of the truth's telling words. A secret told in entirely different words is beyond
 * word matching; the leak judge (pipeline/secretLeak.ts) reads for that.
 */

import { safeEscapeRegex } from '@/utils';

export interface ScrubbableSecret {
    truth?: string;
    title?: string;
}

const STOPWORDS = new Set(
    (
        'about above after again against also among another around because been before being below between both ' +
        'could does doing down during each every from further have having here hers herself himself into itself ' +
        'just more most much must never once only other ours ourselves over same shall should some such than that ' +
        'their theirs them themselves then there these they this those through under until upon very were what ' +
        'when where which while whom whose will with within without would your yours yourself really still even ' +
        'ever always actually secretly truly true truth secret'
    ).split(' ')
);

const SENTENCE = /[^.!?\n]+(?:[.!?]+["”')\]]*|$)/g;
const WORD_TOKEN_MIN4 = /[a-z0-9]{4,}/g;
const WORD_TOKEN_MIN3 = /[a-z0-9]{3,}/g;

/** A word reduced so "forged", "forging", "entries" and "entry" count as one. */
function stem(word: string): string {
    return word
        .replace(/ies$/, 'y')
        .replace(/(?:ing|ed|es|s|'s|’s)$/, '');
}

/** The words of a truth that carry it: four letters or more, not a filler, and not in `ignore`. */
export function tellingWords(truth: string, ignore: readonly string[] = []): string[] {
    const skip = new Set(ignore.flatMap((name) => name.toLowerCase().split(/[^a-z0-9]+/)).filter(Boolean).map(stem));
    const found = new Set<string>();
    const normalized = String(truth || '').toLowerCase().replace(/['’]s\b/g, '');
    (normalized.match(WORD_TOKEN_MIN4) || []).forEach((word) => {
        if (STOPWORDS.has(word)) return;
        const base = stem(word);
        if (base.length >= 3 && !skip.has(base)) found.add(base);
    });
    return Array.from(found);
}

/** How many telling words a sentence must share with a truth or core clause before matching. */
function neededShare(total: number, isCoreClause = false): number {
    if (isCoreClause) {
        if (total >= 8) return Math.max(4, Math.ceil(total * 0.5));
        return Math.max(3, Math.ceil(total * 0.6));
    }
    if (total <= 2) return total;
    if (total >= 12) return Math.max(4, Math.ceil(total * 0.45));
    return Math.max(2, Math.ceil(total * 0.6));
}

/**
 * Full-truth telling words plus each sentence's independent clauses: for semicolon-separated
 * sentences, every clause (up to any em-dash prop list) is checked when long enough to be
 * meaningful; for em-dash-only sentences, only the lead clause before the em-dash is checked so
 * trailing prop lists do not trigger false positives.
 */
function secretMatchSets(truth: string, ignore: readonly string[] = []): Array<{ words: string[]; core: boolean }> {
    const full = tellingWords(truth, ignore);
    const sets: Array<{ words: string[]; core: boolean }> = full.length >= 2 ? [{ words: full, core: false }] : [];
    const seen = new Set<string>(sets.map((s) => s.words.join('|')));
    const pushClause = (clauseText: string) => {
        const trimmed = clauseText.trim();
        if (!trimmed) return;
        const words = tellingWords(trimmed, ignore);
        if (words.length >= 4 && words.length < full.length) {
            const key = words.join('|');
            if (!seen.has(key)) {
                seen.add(key);
                sets.push({ words, core: true });
            }
        }
    };
    const sentences = String(truth || '').match(SENTENCE) || [];
    for (const rawSentence of sentences) {
        const trimmed = rawSentence.trim();
        if (!/[;\u2014]/.test(trimmed)) continue;
        if (trimmed.includes(';')) {
            for (const semiClause of trimmed.split(';')) {
                pushClause(semiClause.split('\u2014')[0]);
            }
        } else {
            pushClause(trimmed.split('\u2014')[0]);
        }
    }
    return sets;
}

function sentenceWordsSet(sentence: string): Set<string> {
    const normalized = sentence.toLowerCase().replace(/['’]s\b/g, '');
    return new Set((normalized.match(WORD_TOKEN_MIN3) || []).map(stem));
}

/** Whether a sentence carries most of a truth's telling words. */
export function sentenceTellsSecret(sentence: string, telling: readonly string[], isCoreClause = false): boolean {
    if (telling.length < 2) return false;
    const words = sentenceWordsSet(sentence);
    const shared = telling.filter((word) => words.has(word)).length;
    return shared >= neededShare(telling.length, isCoreClause);
}

function sentenceMatchesAnySet(sentence: string, sets: ReadonlyArray<{ words: string[]; core: boolean }>): boolean {
    if (sets.length === 0) return false;
    const words = sentenceWordsSet(sentence);
    return sets.some(({ words: telling, core }) => {
        if (telling.length < 2) return false;
        const shared = telling.filter((word) => words.has(word)).length;
        return shared >= neededShare(telling.length, core);
    });
}

export interface ScrubOptions {
    /** What replaces the exact truth or a sentence that tells it. */
    placeholder: string;
    /** What replaces the secret's title, when titles are scrubbed too. */
    titlePlaceholder?: string;
    /** Names that appear all over the story (the cast) and so identify no secret on their own. */
    ignoreWords?: readonly string[];
    minTruthLength?: number;
}

/** `text` with one secret taken out: the exact truth, then any sentence that tells it in other order. */
export function scrubSecretFromText(text: string, secret: ScrubbableSecret, options: ScrubOptions): string {
    let out = String(text || '');
    const truth = String(secret?.truth || '').trim();
    if (!out) return out;
    if (options.titlePlaceholder !== undefined && secret?.title) {
        out = out.replace(new RegExp(safeEscapeRegex(secret.title), 'gi'), options.titlePlaceholder);
    }
    if (truth.length <= (options.minTruthLength ?? 5)) return out;
    out = out.replace(new RegExp(safeEscapeRegex(truth), 'gi'), options.placeholder);
    const sets = secretMatchSets(truth, options.ignoreWords);
    if (sets.length === 0) return out;
    return out.replace(SENTENCE, (sentence) => {
        if ((options.placeholder && sentence.includes(options.placeholder)) || !sentenceMatchesAnySet(sentence, sets)) {
            return sentence;
        }
        const lead = sentence.match(/^\s*/)?.[0] || '';
        return `${lead}${options.placeholder}`;
    });
}

/** Whether any sentence of `text` still tells `truth`, exactly or by its telling words/core clause. */
export function textTellsSecret(text: string, truth: string, ignoreWords: readonly string[] = []): boolean {
    const source = String(text || '');
    const value = String(truth || '').trim();
    if (!source || value.length <= 5) return false;
    if (source.toLowerCase().includes(value.toLowerCase())) return true;
    const sets = secretMatchSets(value, ignoreWords);
    return (source.match(SENTENCE) || []).some((sentence) => sentenceMatchesAnySet(sentence, sets));
}
