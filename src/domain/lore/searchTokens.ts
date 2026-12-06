/**
 * @module domain/lore/searchTokens
 * Word splitting for the lore word search, in any script.
 */

import { STOP_WORDS } from './queryExpansion';

const WORD = /[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu;
/** Scripts written without spaces between words: Han, kana, Hangul, Thai. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
const UNSPACED_RUN =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]+|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]+/gu;

/** Overlapping character pairs, the usual stand-in for words in a script that has no spaces. */
function pairs(run: string): string[] {
    const chars = Array.from(run);
    if (chars.length <= 2) return [run];
    const out: string[] = [];
    for (let i = 0; i < chars.length - 1; i++) out.push(chars[i] + chars[i + 1]);
    return out;
}

/**
 * Splits text into lower-case search words. Spaced scripts give whole words (stop words and
 * words under 3 letters dropped); unspaced scripts give overlapping character pairs.
 */
export function searchTokens(text: string): string[] {
    const out: string[] = [];
    for (const word of text.toLowerCase().match(WORD) ?? []) {
        if (!UNSPACED.test(word)) {
            if (word.length > 2 && !STOP_WORDS.has(word)) out.push(word);
            continue;
        }
        for (const part of word.match(UNSPACED_RUN) ?? []) {
            if (UNSPACED.test(part)) out.push(...pairs(part));
            else if (part.length > 2 && !STOP_WORDS.has(part)) out.push(part);
        }
    }
    return out;
}
