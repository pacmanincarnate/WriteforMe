/**
 * @module domain/audio/dramaFormattingAnalysis
 * Deterministic formatting analysis of Audio Drama scripts against Fish Audio Drama-3
 * native syntax.
 */

import {
    CANONICAL_AUDIO_DRAMA_VOCAL_TAGS,
    DRAMA3_ACOUSTIC_IDIOM_ALLOWLIST_RE,
    DRAMA3_SCOPED_TAGS,
    VOCAL_EVENT_SYNONYM_MAP,
    hasPhysicalStagingInBracket
} from './dramaVocalTags';
import type { AudioDramaFormattingAnalysis } from './dramaScriptTypes';

/**
 * Analyzes an Audio Drama script against Fish Audio Drama-3 native syntax:
 * speaker prefixes, Narrator-voiced staging, free-form [actor/sound cues] (no physical blocking),
 * zero legacy (...) parenthetical vocal tags, and balanced paired XML tags from the 7 approved tags.
 */
export function analyzeAudioDramaScriptFormatting(prose: unknown): AudioDramaFormattingAnalysis {
    const text = String(prose || '');
    const rawLines = text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    let speakerLineCount = 0;
    let narratorLineCount = 0;
    let consecutiveNarratorRuns = 0;
    let consecutiveNarratorPairs = 0;
    let consecutiveSameSpeakerRuns = 0;
    let prevSpeakerKey: string | null = null;
    let inNarratorRun = false;
    let inSameSpeakerRun = false;
    let foleyOrStageViolations = 0;
    const physicalBracketTags: string[] = [];
    const abbreviatedBracketTags: string[] = [];
    const invalidParenTags: string[] = [];
    const invalidXmlTags: string[] = [];

    for (const line of rawLines) {
        if (
            /^={3,}|^---|^###|^\*\s*\*\s*\*$/i.test(line) ||
            /^(?:ACT|SEQUENCE|SCENE)\s+[0-9IVXLCDM]+/i.test(line)
        ) {
            prevSpeakerKey = null;
            inNarratorRun = false;
            inSameSpeakerRun = false;
        } else {
            const spkMatch = line.match(/^([A-Za-z0-9_'\s-]+):\s+.+/i);
            if (spkMatch) {
                speakerLineCount++;
                const spkKey = spkMatch[1].trim().toLowerCase();
                if (spkKey === 'narrator') {
                    narratorLineCount++;
                }
                if (prevSpeakerKey !== null && spkKey === prevSpeakerKey) {
                    if (!inSameSpeakerRun) {
                        consecutiveSameSpeakerRuns++;
                        inSameSpeakerRun = true;
                    }
                    if (spkKey === 'narrator') {
                        consecutiveNarratorPairs++;
                        if (!inNarratorRun) {
                            consecutiveNarratorRuns++;
                            inNarratorRun = true;
                        }
                    }
                } else {
                    prevSpeakerKey = spkKey;
                    inSameSpeakerRun = false;
                    inNarratorRun = false;
                }
            } else {
                prevSpeakerKey = null;
                inNarratorRun = false;
                inSameSpeakerRun = false;
            }
        }
        if (/^\[[^\]]+\]$/.test(line) && !line.includes(':')) {
            foleyOrStageViolations++;
        }

        const bracketMatches = line.match(/\[[^\]]+\]/g) || [];
        for (const tag of bracketMatches) {
            if (/^\[(?:SFX|FX|Audio|Sound|Music):[^\]]*\]$/i.test(tag)) {
                foleyOrStageViolations++;
                continue;
            }
            const inner = tag.slice(1, -1).trim();
            if (hasPhysicalStagingInBracket(inner)) {
                physicalBracketTags.push(tag);
            }
        }

        // Flag legacy parenthetical stage/vocal tags (...) on character or Narrator lines
        const parenMatches = line.match(/\([^()]+\)/g) || [];
        for (const pTag of parenMatches) {
            const inner = pTag.slice(1, -1).trim().toLowerCase();
            if (!inner || /^\d+$/.test(inner)) continue;
            const words = inner.split(/\s+/).filter(Boolean);
            const isVocalOrAdverb =
                CANONICAL_AUDIO_DRAMA_VOCAL_TAGS.has(inner) ||
                Object.prototype.hasOwnProperty.call(VOCAL_EVENT_SYNONYM_MAP, inner) ||
                DRAMA3_ACOUSTIC_IDIOM_ALLOWLIST_RE.test(inner) ||
                (words.length <= 4 && !/^(?:i\.e\.|e\.g\.|etc\.|vs\.)$/i.test(inner));
            if (isVocalOrAdverb) {
                invalidParenTags.push(pTag);
            }
        }

        // Validate Drama-3 inline XML prosody tags (paired set of 7 + stack balance)
        const lineWithoutReserved = line.replace(/<\|[^|>]+\|>/g, '');
        const xmlMatches = [...lineWithoutReserved.matchAll(/<(\/?)([A-Za-z][A-Za-z0-9_-]*)\b[^>]*>/g)];
        const stack: string[] = [];
        for (const xm of xmlMatches) {
            const isClose = xm[1] === '/';
            const tagName = xm[2].toLowerCase();
            if (!DRAMA3_SCOPED_TAGS.has(tagName)) {
                invalidXmlTags.push(xm[0]);
                continue;
            }
            if (!isClose) {
                stack.push(tagName);
            } else {
                const topIdx = stack.lastIndexOf(tagName);
                if (topIdx === -1) {
                    invalidXmlTags.push(`${xm[0]} (unmatched close)`);
                } else {
                    stack.splice(topIdx, 1);
                }
            }
        }
        while (stack.length > 0) {
            const unclosed = stack.pop();
            invalidXmlTags.push(`<${unclosed}> (unclosed)`);
        }
    }

    return {
        rawLines,
        speakerLineCount,
        narratorLineCount,
        consecutiveNarratorRuns,
        consecutiveNarratorPairs,
        consecutiveSameSpeakerRuns,
        foleyOrStageViolations,
        physicalBracketTags,
        abbreviatedBracketTags,
        invalidParenTags,
        invalidXmlTags
    };
}
