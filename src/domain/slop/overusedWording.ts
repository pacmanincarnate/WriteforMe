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
    /** Full active-cast interview transcripts to detect verbatim interview-to-prose echoes. */
    interviewTexts?: readonly string[];
    customBannedPhrases?: readonly string[];
    ignoreWords?: Iterable<string>;
    maxWords?: number;
    maxPhrases?: number;
}

export interface InterviewQualityAudit {
    clean: boolean;
    repeatedPhrases: string[];
    hardSlopHits: string[];
}

const ECHO_STOPWORDS = new Set(
    (
        'the and that have for not with you this but his from they say her she will one all would there their ' +
        'what about which when make can like time just him know take into year your good some could them see ' +
        'other than then now look only come its over think also back after use two how our work first well way ' +
        'even new want because any these give day most been were was are had has did does doing being been very ' +
        'much more such into onto through around where while before still never always really thing things'
    ).split(' ')
);

function tokenizeForEcho(text: string): string[] {
    return String(text || '')
        .toLowerCase()
        .replace(/[’']/g, "'")
        .replace(/[^a-z0-9'\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2);
}

/**
 * Checks a newly generated character interview transcript for creation-time quality defects
 * (clustered hard AI-slop hits or internal 4+ word phrase repetition >= 3x) without ever
 * condensing the interview.
 */
export function auditInterviewQuality(
    interviewText: string,
    ignoreWords?: Iterable<string>
): InterviewQualityAudit {
    const cleanText = String(interviewText || '').trim();
    if (cleanText.length < 120) {
        return { clean: true, repeatedPhrases: [], hardSlopHits: [] };
    }
    const skip = buildIgnoreWordSet(ignoreWords);
    const slopAudit = scanTextForSlop(cleanText, { hardOnly: true });
    const hardSlopHits = Array.from(
        new Set(
            [...(slopAudit.hardHits || []), ...(slopAudit.closerHits || [])]
                .map((h) => String(h.match || '').trim())
                .filter((m) => m.length > 0 && !skip.has(m.toLowerCase()))
        )
    );
    const internalReps = detectRepeatedPhrases([{ id: '0', text: cleanText }], {
        minimum: 3,
        ignoreWords: skip
    })
        .filter((p) => p.phrase.split(/\s+/).length >= 4)
        .map((p) => p.phrase)
        .slice(0, 6);

    const clean = hardSlopHits.length < 2 && internalReps.length === 0;
    return { clean, repeatedPhrases: internalReps, hardSlopHits };
}

/**
 * Detects distinctive 4–6 word phrases from character interviews that have already been echoed
 * verbatim in recent scene prose so `<overused_wording>` can steer the writer toward fresh phrasing.
 */
export function detectInterviewEchoesInProse(
    interviewTexts: readonly string[],
    recentSceneTexts: readonly string[],
    ignoreWords?: Iterable<string>,
    maxEchoes = 5
): string[] {
    const interviews = (interviewTexts || []).map((t) => String(t || '').trim()).filter(Boolean);
    const scenes = (recentSceneTexts || []).map((t) => String(t || '').trim()).filter(Boolean);
    if (interviews.length === 0 || scenes.length === 0) return [];

    const skip = buildIgnoreWordSet(ignoreWords);
    const proseCorpus = ` ${scenes.map((s) => tokenizeForEcho(s).join(' ')).join(' | ')} `;
    const found: string[] = [];

    for (const interview of interviews) {
        const tokens = tokenizeForEcho(interview);
        for (let len = 6; len >= 4; len -= 1) {
            for (let i = 0; i <= tokens.length - len; i += 1) {
                const slice = tokens.slice(i, i + len);
                const contentWords = slice.filter(
                    (w) => w.length >= 4 && !ECHO_STOPWORDS.has(w) && !skip.has(w)
                );
                if (contentWords.length < 2) continue;
                const phrase = slice.join(' ');
                if (found.some((existing) => existing.includes(phrase) || phrase.includes(existing))) {
                    continue;
                }
                if (proseCorpus.includes(` ${phrase} `)) {
                    found.push(phrase);
                    if (found.length >= maxEchoes) return found;
                }
            }
        }
    }
    return found;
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

    const interviewEchoes =
        options.interviewTexts && options.interviewTexts.length > 0 && recentTexts.length > 0
            ? detectInterviewEchoesInProse(options.interviewTexts, recentTexts, options.ignoreWords, 5)
            : [];

    if (
        singleWords.length === 0 &&
        repeatedPhrases.length === 0 &&
        recentSlopHits.size === 0 &&
        customBanned.length === 0 &&
        interviewEchoes.length === 0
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
    if (interviewEchoes.length > 0) {
        lines.push(
            `- Already-echoed interview phrasing (rephrase fresh in-voice): ${interviewEchoes.map((p) => `"${p}"`).join(', ')}`
        );
    }
    if (customBanned.length > 0) {
        lines.push(`- Story avoid list: ${customBanned.map((p) => `"${p}"`).join(', ')}`);
    }

    return `<overused_wording>\n${lines.join('\n')}\n</overused_wording>`;
}
