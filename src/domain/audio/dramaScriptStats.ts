/**
 * @module domain/audio/dramaScriptStats
 * Audio Drama script text detection, dialogue statistics extraction, and meta-commentary
 * detection.
 */

import { cleanDialogueSpokenText } from './textNormalization';
import { normalizeAudioDramaScript } from './dramaScriptNormalizer';
import type { DialogueStatsResult, ExtractDialogueStatsOptions } from './dramaScriptTypes';

/**
 * Detects whether a string is formatted as an audio drama script
 * (e.g. lines beginning with 'SpeakerName: ' or 'Narrator: ', or convertible [SPEAKER] turns).
 */
export function isAudioDramaScriptText(text: unknown): boolean {
    if (!text || typeof text !== 'string') return false;
    const candidate = normalizeAudioDramaScript(text);
    const cleanLines = candidate
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#') && !l.startsWith('===') && !/^---+$/.test(l));
    if (cleanLines.length < 2) return false;
    const speakerLines = cleanLines.filter((l) => /^[\p{L}\p{N}_'\s.\-&/]{1,50}:\s+.+/iu.test(l));
    return speakerLines.length / cleanLines.length >= 0.5;
}

/**
 * Comprehensive dialogue and narration statistics extractor.
 * Understands both traditional novel prose (dialogue in quotes) and
 * Audio Drama scripts (where all text after a character name other than Narrator is dialogue).
 */
export function extractDialogueStats(
    text: unknown,
    options: ExtractDialogueStatsOptions = {}
): DialogueStatsResult {
    if (!text || typeof text !== 'string') {
        return {
            dialogueWords: 0,
            narratorWords: 0,
            spokenTotalWords: 0,
            totalWords: 0,
            dialogueRatio: 0,
            dialoguePercentage: '0%',
            isAudioDrama: false
        };
    }
    const cleanText = text.trim();
    if (!cleanText) {
        return {
            dialogueWords: 0,
            narratorWords: 0,
            spokenTotalWords: 0,
            totalWords: 0,
            dialogueRatio: 0,
            dialoguePercentage: '0%',
            isAudioDrama: false
        };
    }

    const totalWords = cleanText.split(/\s+/).filter(Boolean).length;
    if (totalWords === 0) {
        return {
            dialogueWords: 0,
            narratorWords: 0,
            spokenTotalWords: 0,
            totalWords: 0,
            dialogueRatio: 0,
            dialoguePercentage: '0%',
            isAudioDrama: false
        };
    }

    let isDrama = options.isAudioDrama;
    if (isDrama === undefined || isDrama === null) {
        isDrama = isAudioDramaScriptText(cleanText);
    }

    let dialogueWords = 0;
    let narratorWords = 0;

    if (isDrama) {
        const rawLines = cleanText.split('\n');
        let currentSpeaker = 'Narrator';
        for (const line of rawLines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('===') || /^---+$/.test(trimmed)) {
                continue;
            }

            const colonMatch = trimmed.match(/^([A-Za-z0-9_'\s-]{1,50})\s*:\s*(.*)$/);
            let lineContent = trimmed;
            if (colonMatch) {
                currentSpeaker = colonMatch[1].replace(/^[*_[\s]+|[*_\]\s]+$/g, '').trim();
                lineContent = colonMatch[2].trim();
            }

            const spokenClean = cleanDialogueSpokenText(lineContent);
            const dCount = spokenClean.split(/\s+/).filter(Boolean).length;
            const isNarrator = /^narrator$/i.test(currentSpeaker);
            if (!isNarrator) {
                dialogueWords += dCount;
            } else {
                narratorWords += dCount;
            }
        }
    } else {
        const tokens = cleanText.split(/\s+/);
        let inQuote = false;
        for (const tok of tokens) {
            const cnt = (tok.match(/[\u0022\u201C\u201D]/g) || []).length;
            if (cnt % 2 !== 0) {
                inQuote = !inQuote;
                dialogueWords++;
            } else if (inQuote || cnt > 0) {
                dialogueWords++;
            }
        }
    }

    const spokenTotalWords = isDrama ? dialogueWords + narratorWords : totalWords;
    const ratioDenominator = isDrama && spokenTotalWords > 0 ? spokenTotalWords : totalWords;
    const dialogueRatio = ratioDenominator > 0 ? dialogueWords / ratioDenominator : 0;
    return {
        dialogueWords,
        narratorWords,
        spokenTotalWords,
        totalWords,
        dialogueRatio,
        dialoguePercentage: `${Math.round(dialogueRatio * 100)}%`,
        isAudioDrama: Boolean(isDrama)
    };
}

/**
 * Detects leaked assistant thinking, evaluation reflections, or meta-commentary
 * to prevent reasoning text from accidentally leaking into scene prose.
 */
export function isMetaCommentaryText(rawText: unknown): boolean {
    if (!rawText || typeof rawText !== 'string') return true;
    const s = rawText.trim();
    if (s.length < 15) return true;
    return /\b(evaluate_draft|commit_scene_prose|dialogue percentage|pacing target|let me check|let me rewrite|ah, I see|my draft is at|target is ~|as required by the|CONVERSATIONAL_COLLISION|PHYSICAL_IMMEDIACY)\b/i.test(
        s
    );
}
