/**
 * @module domain/audio/dramaTurnChunker
 * Turn enrichment and DP-optimal 1-to-2 minute segment chunking (and line-by-line mode)
 * for Audio Drama synthesis.
 */

import {
    estimateDramaTurnSeconds,
    extractSpokenAndTags,
    splitIntoSpokenSubTurns
} from './dramaTagExtraction';
import type {
    Drama3ChunkSettings,
    Drama3Segment,
    DramaTurnLike
} from './dramaChunkTypes';

interface EnrichedDramaTurn extends Record<string, unknown> {
    turnIndex: number;
    originalTurn: DramaTurnLike;
    speaker: string;
    speakerKey: string;
    isNarrator: boolean;
    cleanText: string;
    vocalEvents: string[];
    actingDirections: string[];
    breezeText: string;
    drama3Text: string;
    rawSpoken: string;
    wordCount: number;
    paragraphIndex: number;
    sourceLineIndex: number;
    estimatedSec: number;
}

/** Expands long turns and enriches them with normalized text, tags, and estimated duration. */
function enrichDramaTurns(turns: DramaTurnLike[]): EnrichedDramaTurn[] {
    const expandedTurns: DramaTurnLike[] = [];
    turns.forEach((t) => {
        const subs = splitIntoSpokenSubTurns(t);
        subs.forEach((s) => expandedTurns.push(s));
    });

    return expandedTurns.map((t, idx) => {
        const isNarrator = !t.speaker || t.speaker.toLowerCase() === 'narrator';
        const rawSrc = String(t.rawSpoken || t.drama3Text || t.spokenText || t.text || '');
        const tagData = extractSpokenAndTags(rawSrc);
        const words = (tagData.cleanText.match(/\b\w+\b/g) || []).length;
        const spk = isNarrator ? 'Narrator' : t.speaker || 'Character';
        const turnObj: EnrichedDramaTurn = {
            turnIndex: idx,
            originalTurn: t,
            speaker: spk,
            speakerKey: spk,
            isNarrator,
            cleanText: tagData.cleanText,
            vocalEvents: tagData.vocalEvents,
            actingDirections: tagData.actingDirections,
            breezeText: tagData.breezeText,
            drama3Text: tagData.drama3Text,
            rawSpoken: rawSrc,
            wordCount: words,
            paragraphIndex: Number(t.paragraphIndex ?? 0),
            sourceLineIndex: Number(t.sourceLineIndex ?? idx),
            estimatedSec: 0
        };
        turnObj.estimatedSec = estimateDramaTurnSeconds(turnObj);
        return turnObj;
    });
}

/**
 * Segments parsed audio drama turns into cohesive 1-to-2 minute multi-character Drama-3 blocks
 * using Dynamic Programming to strongly prefer clean Narrator staging boundaries.
 */
export function chunkAudioDramaTurns(
    turns: DramaTurnLike[] | null | undefined,
    settings: Drama3ChunkSettings = {}
): Drama3Segment[] {
    if (!turns || turns.length === 0) return [];

    const minSegmentSec =
        typeof settings?.minSegmentSec === 'number' && settings.minSegmentSec > 0
            ? settings.minSegmentSec
            : 60;
    const targetSegmentSec =
        typeof settings?.targetSegmentSec === 'number' && settings.targetSegmentSec > 0
            ? settings.targetSegmentSec
            : 90;
    const maxSegmentSec =
        typeof settings?.maxSegmentSec === 'number' && settings.maxSegmentSec > 0
            ? settings.maxSegmentSec
            : 120;
    const hardMaxSegmentSec =
        typeof settings?.hardMaxSegmentSec === 'number' && settings.hardMaxSegmentSec > 0
            ? settings.hardMaxSegmentSec
            : 135;
    const hardMaxChunkWords =
        typeof settings?.maxChunkWords === 'number' && settings.maxChunkWords > 0
            ? settings.maxChunkWords
            : 285;
    const maxSpeakersPerChunk =
        typeof settings?.maxSpeakersPerChunk === 'number' && settings.maxSpeakersPerChunk > 0
            ? settings.maxSpeakersPerChunk
            : 4;

    const enriched = enrichDramaTurns(turns);

    const n = enriched.length;
    if (n === 0) return [];

    const prefDur = new Array<number>(n + 1).fill(0);
    const prefWords = new Array<number>(n + 1).fill(0);
    const allSceneSpeakers = new Set<string>();
    for (let k = 0; k < n; k++) {
        prefDur[k + 1] = prefDur[k] + enriched[k].estimatedSec;
        prefWords[k + 1] = prefWords[k] + enriched[k].wordCount;
        allSceneSpeakers.add(enriched[k].speaker.trim().toLowerCase());
    }

    const totalDur = prefDur[n];
    const totalWords = prefWords[n];

    const makeSegment = (startIdx: number, endIdxExclusive: number, segIdx: number): Drama3Segment => {
        const chunkTurns = enriched.slice(startIdx, endIdxExclusive);
        const segWords = prefWords[endIdxExclusive] - prefWords[startIdx];
        const segDur = prefDur[endIdxExclusive] - prefDur[startIdx];
        const speakerList: string[] = [];
        const speakerSeen = new Set<string>();
        for (const ct of chunkTurns) {
            const spkNorm = ct.speaker.trim().toLowerCase();
            if (!speakerSeen.has(spkNorm)) {
                speakerSeen.add(spkNorm);
                speakerList.push(ct.speaker);
            }
        }
        const isSingleSpeaker = speakerList.length === 1;
        const speakerSummary = isSingleSpeaker
            ? speakerList[0]
            : speakerList.slice(0, 3).join(', ') +
              (speakerList.length > 3 ? ` +${speakerList.length - 3}` : '');
        const joinedClean = chunkTurns
            .map((ct) => (ct.cleanText || '').trim())
            .filter(Boolean)
            .join(' ')
            .trim();

        let splitReason = 'scene_end';
        if (endIdxExclusive < n) {
            const prevTurn = enriched[endIdxExclusive - 1];
            const nextTurn = enriched[endIdxExclusive];
            if (nextTurn.isNarrator) splitReason = 'narrator_boundary';
            else if (prevTurn.isNarrator) splitReason = 'post_narrator';
            else splitReason = 'duration_window';
        }

        return {
            chunkId: `chunk_${String(segIdx).padStart(3, '0')}`,
            type: 'drama3_multi',
            engine: 'drama3_multi',
            isMultiSpeakerSegment: true,
            baseSeed: settings?.sceneSeed || 42,
            turns: chunkTurns,
            speakers: speakerList,
            speaker: speakerSummary,
            speakerKey: isSingleSpeaker ? chunkTurns[0].speakerKey || chunkTurns[0].speaker : null,
            emotion: null,
            previewText: chunkTurns[0]?.cleanText || joinedClean,
            text: joinedClean,
            spokenText: joinedClean,
            wordCount: segWords,
            estimatedDurationSec: Math.round(segDur),
            startsOnNarrator: Boolean(chunkTurns[0]?.isNarrator),
            splitReason,
            hasDialogue: true,
            isNarratorOnly: chunkTurns.every((ct) => ct.isNarrator)
        };
    };

    if (totalWords <= hardMaxChunkWords && allSceneSpeakers.size <= maxSpeakersPerChunk) {
        if (totalDur <= maxSegmentSec || (totalDur <= hardMaxSegmentSec && totalDur - minSegmentSec < 45)) {
            return [makeSegment(0, n, 0)];
        }
    }

    const dpCost = new Array<number>(n + 1).fill(Infinity);
    const nextCut = new Array<number>(n + 1).fill(n);
    dpCost[n] = 0;

    for (let i = n - 1; i >= 0; i--) {
        const segSpeakers = new Set<string>();
        for (let j = i + 1; j <= n; j++) {
            segSpeakers.add(enriched[j - 1].speaker.trim().toLowerCase());
            const segDur = prefDur[j] - prefDur[i];
            const segWords = prefWords[j] - prefWords[i];

            if (j > i + 1) {
                if (
                    segDur > hardMaxSegmentSec ||
                    segWords > hardMaxChunkWords ||
                    segSpeakers.size > maxSpeakersPerChunk
                ) {
                    break;
                }
            }

            let durPenalty: number;
            if (segDur < minSegmentSec) {
                durPenalty =
                    i === 0 && j === n ? 0 : Math.pow((minSegmentSec - segDur) / 15, 2) * 42;
            } else if (segDur > maxSegmentSec) {
                durPenalty = Math.pow((segDur - maxSegmentSec) / 10, 2) * 32;
            } else {
                durPenalty = Math.pow((segDur - targetSegmentSec) / 30, 2) * 12;
            }

            let boundaryCost = 0;
            if (j < n) {
                const prev = enriched[j - 1];
                const next = enriched[j];
                const prevRaw = String(prev.cleanText || prev.rawSpoken || '').trim();
                const nextRaw = String(next.cleanText || next.rawSpoken || '').trim();

                if (next.isNarrator) {
                    boundaryCost -= 45;
                } else if (prev.isNarrator) {
                    boundaryCost -= 22;
                } else if (
                    next.paragraphIndex > prev.paragraphIndex + 1 &&
                    /[.!?]["”’']?$/.test(prevRaw)
                ) {
                    boundaryCost -= 10;
                }

                if (/(?:—|--)\s*$/.test(prevRaw) || /^\s*(?:—|--)/.test(nextRaw)) {
                    boundaryCost += 120;
                }
                if (prev.speaker === next.speaker) {
                    boundaryCost += 80;
                }
                if (/\?["”’']?\s*$/.test(prevRaw) && !next.isNarrator) {
                    boundaryCost += 35;
                }
            }

            const totalCost = durPenalty + boundaryCost + dpCost[j];
            if (totalCost < dpCost[i]) {
                dpCost[i] = totalCost;
                nextCut[i] = j;
            }
        }
    }

    const chunks: Drama3Segment[] = [];
    let cursor = 0;
    let segCounter = 0;
    while (cursor < n) {
        const cut = nextCut[cursor] > cursor ? nextCut[cursor] : cursor + 1;
        chunks.push(makeSegment(cursor, cut, segCounter++));
        cursor = cut;
    }
    return chunks;
}

/**
 * Splits parsed audio drama turns into individual single-turn Drama-3 segments
 * (one speaker line or sub-turn per call) to resist multi-turn voice drift.
 */
export function chunkAudioDramaTurnsLineByLine(
    turns: DramaTurnLike[] | null | undefined,
    settings: Drama3ChunkSettings = {}
): Drama3Segment[] {
    if (!turns || turns.length === 0) return [];
    const enriched = enrichDramaTurns(turns);
    if (enriched.length === 0) return [];

    const baseSeed = settings?.sceneSeed || 42;
    return enriched.map((turn, idx) => {
        const prev = idx > 0 ? enriched[idx - 1] : null;
        let boundaryBefore: string | undefined;
        if (prev) {
            if (prev.isNarrator && turn.isNarrator && turn.paragraphIndex > prev.paragraphIndex) {
                boundaryBefore = 'narration_paragraph';
            } else if (prev.isNarrator !== turn.isNarrator) {
                boundaryBefore = 'dialogue_narration';
            }
        }
        return {
            chunkId: `chunk_${String(idx).padStart(3, '0')}`,
            type: 'drama3_multi',
            engine: 'drama3_multi',
            isMultiSpeakerSegment: false,
            baseSeed,
            turns: [turn],
            speakers: [turn.speaker],
            speaker: turn.speaker,
            speakerKey: turn.speakerKey || turn.speaker,
            emotion: null,
            previewText: turn.cleanText,
            text: turn.cleanText,
            spokenText: turn.cleanText,
            wordCount: turn.wordCount,
            estimatedDurationSec: Math.round(turn.estimatedSec),
            startsOnNarrator: turn.isNarrator,
            splitReason: 'line_by_line',
            hasDialogue: !turn.isNarrator,
            isNarratorOnly: turn.isNarrator,
            ...(boundaryBefore ? { boundaryBefore } : {})
        };
    });
}

