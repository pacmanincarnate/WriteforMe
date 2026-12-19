/**
 * @module domain/audio/dramaTagExtraction
 * Cue classification, spoken-text/tag extraction, sub-turn splitting, and turn duration
 * estimation for Audio Drama.
 */

import { drama3ToBreezeStore } from './vocalEventVectorStore';
import {
    cleanDialogueSpokenText,
    normalizeAudioDramaText,
    normalizeAudioDramaTextPreservingTags
} from './textNormalization';
import type {
    DramaTurnLike,
    ExtractedSpokenAndTags,
    ParentheticalClassification
} from './dramaChunkTypes';

/** Classifies a `[cue]` or `(cue)` string into a canonical vocal event or acting direction. */
export function classifyParentheticalTag(rawTag: string | null | undefined): ParentheticalClassification | null {
    if (!rawTag) return null;
    const resolved = drama3ToBreezeStore.resolveCue(rawTag);
    if (!resolved) return null;
    if (resolved.canonicalTag) {
        return {
            kind: 'vocal_event',
            canonical: resolved.canonicalTag,
            canonicalTags: resolved.canonicalTags,
            direction: resolved.instructStyle || null,
            score: resolved.score,
            raw: rawTag
        };
    }
    return {
        kind: 'acting_direction',
        direction: resolved.instructStyle || rawTag.replace(/^[[(]+|[\])]+$/g, '').trim(),
        score: resolved.score,
        raw: rawTag
    };
}

/** Extracts plain speech, Breeze 2 vocal events/directions, and normalized Drama-3 text. */
export function extractSpokenAndTags(rawSpokenText: unknown): ExtractedSpokenAndTags {
    if (!rawSpokenText) {
        return { cleanText: '', vocalEvents: [], actingDirections: [], breezeText: '', drama3Text: '' };
    }

    const scrubbed = String(rawSpokenText)
        .replace(/<\|(?:im_start|im_end|voice|text|interleave|speaker:\d+|semantic:[^|>]*)\|>/gi, '')
        .trim();

    const drama3Text = normalizeAudioDramaTextPreservingTags(scrubbed);

    const vocalEvents: string[] = [];
    const actingDirections: string[] = [];
    const addDirection = (dirStr: string) => {
        if (!dirStr) return;
        const trimmed = String(dirStr).trim();
        if (trimmed && !actingDirections.includes(trimmed)) {
            actingDirections.push(trimmed);
        }
    };

    const xmlTranslated = drama3ToBreezeStore.translateXmlToBreeze(scrubbed);
    for (const dir of xmlTranslated.xmlDirections) {
        addDirection(dir);
    }

    const tagRegex = /(\[[^\]]+\]|\([^()]+\))/g;
    let breezeText = xmlTranslated.text.replace(tagRegex, (match) => {
        const resolved = drama3ToBreezeStore.resolveCue(match);
        if (!resolved) return '';
        const emitted: string[] = [];
        if (resolved.canonicalTags && resolved.canonicalTags.length > 0) {
            for (const tag of resolved.canonicalTags) {
                vocalEvents.push(tag);
                emitted.push(tag);
            }
        }
        if (resolved.instructStyle) {
            addDirection(resolved.instructStyle);
        }
        return emitted.length > 0 ? ` ${emitted.join(' ')} ` : ' ';
    });

    breezeText = normalizeAudioDramaText(breezeText).replace(/\s{2,}/g, ' ').trim();
    if (!breezeText && vocalEvents.length > 0) {
        breezeText = vocalEvents.join(' ');
    }
    const cleanText = normalizeAudioDramaText(cleanDialogueSpokenText(scrubbed));

    return { cleanText, vocalEvents, actingDirections, breezeText, drama3Text };
}

/** Splits overly long narrator or character turns (> 85 words) on sentence boundaries. */
export function splitIntoSpokenSubTurns<T extends DramaTurnLike>(turn: T): T[] {
    const raw = String(turn.rawSpoken || turn.spokenText || turn.text || '');
    const wordCount = (raw.match(/\b\w+\b/g) || []).length;

    const maxWords = 85;
    const targetWords = 65;

    if (wordCount <= maxWords) {
        return [turn];
    }

    const sentenceBoundaryRegex = /([^.?!]+[.?!]+(?:\s+|$))/g;
    const sentences: string[] = [];
    let match: RegExpExecArray | null;
    let lastIndex = 0;
    while ((match = sentenceBoundaryRegex.exec(raw)) !== null) {
        sentences.push(match[0]);
        lastIndex = match.index + match[0].length;
    }
    if (lastIndex < raw.length) {
        const remainder = raw.slice(lastIndex).trim();
        if (remainder) sentences.push(remainder);
    }

    if (sentences.length <= 1) {
        return [turn];
    }

    const subTurns: T[] = [];
    let currentGroup: string[] = [];
    let currentWords = 0;

    sentences.forEach((sent) => {
        const sWords = (sent.match(/\b\w+\b/g) || []).length;
        if (currentWords + sWords > targetWords && currentWords > 0) {
            const groupText = currentGroup.join(' ').trim();
            subTurns.push({
                ...turn,
                index: turn.index,
                text: groupText,
                spokenText: groupText,
                rawSpoken: groupText,
                wordCount: currentWords,
                isSubTurn: true
            });
            currentGroup = [sent];
            currentWords = sWords;
        } else {
            currentGroup.push(sent);
            currentWords += sWords;
        }
    });

    if (currentGroup.length > 0) {
        const groupText = currentGroup.join(' ').trim();
        subTurns.push({
            ...turn,
            index: turn.index,
            text: groupText,
            spokenText: groupText,
            rawSpoken: groupText,
            wordCount: currentWords,
            isSubTurn: true
        });
    }

    return subTurns;
}

/**
 * Estimates spoken + acting duration (seconds) of a single parsed audio drama turn.
 */
export function estimateDramaTurnSeconds(turn: DramaTurnLike | null | undefined): number {
    if (!turn) return 0;
    const rawWords =
        typeof turn.wordCount === 'number'
            ? turn.wordCount
            : (String(turn.cleanText || turn.spokenText || turn.text || '').match(/\b\w+\b/g) || []).length;
    const rawSrc = String(turn.rawSpoken || turn.drama3Text || turn.text || '');
    const pauseHits = (
        rawSrc.match(/\[(?:pause|long\s+pause|short\s+pause|brief\s+pause|beat|silence)\]/gi) || []
    ).length;
    const bracketHits = (rawSrc.match(/\[[^\]]+\]/g) || []).length;
    const ellipsisHits = (rawSrc.match(/\.{3}|…/g) || []).length;
    const baseWps = turn.isNarrator ? 2.3 : 2.05;
    const sec =
        rawWords / baseWps +
        pauseHits * 0.9 +
        Math.max(0, bracketHits - pauseHits) * 0.55 +
        ellipsisHits * 0.35 +
        0.5;
    return Math.max(1.2, +sec.toFixed(2));
}

