/**
 * @module domain/slop/overusedWording
 * Builds the unified `<overused_wording>` block from recurring single words,
 * recurring phrase habits, recently triggered built-in slop hits, and user avoid lists.
 */

import {
    detectOverusedSingleWords,
    detectRepeatedPhrases,
    type PhrasePassage
} from './phrases';
import { scanTextForSlop } from './slopPatternScanner';

export interface BuildOverusedWordingOptions {
    recentSceneTexts: readonly string[];
    customBannedPhrases?: readonly string[];
    ignoreWords?: Iterable<string>;
    maxWords?: number;
    maxPhrases?: number;
}

function buildIgnoreWordSet(ignoreWords?: Iterable<string>): Set<string> {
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
 * Builds the unified `<overused_wording>` block from:
 * 1) recurring distinctive single words,
 * 2) recurring 3-8 word phrase habits,
 * 3) recently triggered built-in slop phrases, and
 * 4) user-configured banned phrases.
 * Returns '' when nothing is flagged.
 */
export function buildOverusedWordingBlock(options: BuildOverusedWordingOptions): string {
    const recentTexts = (options.recentSceneTexts || []).map((t) => String(t || '').trim()).filter(Boolean);
    const maxWords = Math.max(1, options.maxWords ?? 10);
    const maxPhrases = Math.max(1, options.maxPhrases ?? 6);
    const skip = buildIgnoreWordSet(options.ignoreWords);

    const singleWords = detectOverusedSingleWords(recentTexts, {
        ignoreWords: skip
    }).slice(0, maxWords);

    const passages: PhrasePassage[] = recentTexts.map((text, idx) => ({
        id: String(idx),
        text
    }));
    const repeatedPhrases =
        passages.length >= 2
            ? detectRepeatedPhrases(passages, { minimum: 3, ignoreWords: skip })
                  .filter((p) => p.passageCount >= 2 || p.count >= 3)
                  .slice(0, maxPhrases)
            : [];

    const recentSlopHits = new Set<string>();
    if (recentTexts.length > 0) {
        const combinedRecent = recentTexts.slice(-4).join('\n\n');
        const audit = scanTextForSlop(combinedRecent, { hardOnly: true });
        for (const hit of [...(audit.hardHits || []), ...(audit.closerHits || [])]) {
            const label = String(hit.match || '').trim();
            if (label && !skip.has(label.toLowerCase())) {
                recentSlopHits.add(label.toLowerCase());
            }
        }
    }

    const customBanned = (options.customBannedPhrases || [])
        .map((p) => String(p || '').trim())
        .filter(Boolean);

    if (
        singleWords.length === 0 &&
        repeatedPhrases.length === 0 &&
        recentSlopHits.size === 0 &&
        customBanned.length === 0
    ) {
        return '';
    }

    const lines: string[] = [
        'Avoid repeating these recently overused words and phrases unless the scene literally requires them; choose fresh, specific phrasing instead.'
    ];

    if (singleWords.length > 0) {
        const formatted = singleWords
            .map((w) => `"${w.word}" (${w.count}x across ${w.scenes} recent scenes)`)
            .join(', ');
        lines.push(`- Overused single words: ${formatted}`);
    }
    if (repeatedPhrases.length > 0) {
        const formatted = repeatedPhrases
            .map((p) => `"${p.phrase}" (${p.count}x)`)
            .join(', ');
        lines.push(`- Recurring phrase habits: ${formatted}`);
    }
    if (recentSlopHits.size > 0) {
        const formatted = Array.from(recentSlopHits)
            .slice(0, 8)
            .map((p) => `"${p}"`)
            .join(', ');
        lines.push(`- Recently triggered stock phrases: ${formatted}`);
    }
    if (customBanned.length > 0) {
        lines.push(`- Story avoid list: ${customBanned.map((p) => `"${p}"`).join(', ')}`);
    }

    return `<overused_wording>\n${lines.join('\n')}\n</overused_wording>`;
}
