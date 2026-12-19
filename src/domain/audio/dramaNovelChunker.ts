/**
 * @module domain/audio/dramaNovelChunker
 * Novel prose enrichment and Drama-3 segment chunking (and line-by-line mode) for
 * Novel Drama-3 synthesis.
 */

import type { Drama3ChunkSettings, Drama3Segment } from './dramaChunkTypes';

interface EnrichedNovelUnit extends Record<string, unknown> {
    turnIndex: number;
    speaker: string;
    speakerKey: string;
    isNarrator: boolean;
    cleanText: string;
    breezeText: string;
    drama3Text: string;
    rawSpoken: string;
    spokenText: string;
    wordCount: number;
    paragraphIndex: number;
    hasQuotedDialogue: boolean;
    isPureNarrative: boolean;
    estimatedSec: number;
}

/** Strips markdown formatting from prose and splits it into sentence-bounded units for Drama-3. */
function buildEnrichedNovelProseUnits(proseText: unknown): EnrichedNovelUnit[] {
    if (!proseText || typeof proseText !== 'string') return [];
    let plain = proseText.replace(/\r\n/g, '\n');
    plain = plain.replace(/^#+\s+/gm, '');
    plain = plain.replace(/^\s*[-*_]{3,}\s*$/gm, '');
    plain = plain.replace(/!\[.*?\]\(.*?\)/g, '');
    plain = plain.replace(/\[(.*?)\]\(.*?\)/g, '$1');
    plain = plain.replace(/\*\*([^*]+)\*\*/g, '$1');
    plain = plain.replace(/\*([^*]+)\*/g, '$1');
    plain = plain.replace(/__([^_]+)__/g, '$1');
    plain = plain.replace(/_([^_]+)_/g, '$1');
    plain = plain.replace(/`([^`]+)`/g, '$1');
    plain = plain.replace(/<[^>]+>/g, '');
    plain = plain.trim();
    if (!plain) return [];

    const rawParagraphs = plain
        .split(/\n\s*\n+/)
        .map((p) => p.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean);
    if (rawParagraphs.length === 0) return [];

    const units: Array<{ text: string; paragraphIndex: number }> = [];
    rawParagraphs.forEach((para, pIdx) => {
        const words = (para.match(/\b\w+\b/g) || []).length;
        if (words <= 140) {
            units.push({ text: para, paragraphIndex: pIdx });
            return;
        }
        const sentences = para.match(/[^.?!\u2026]+(?:[.?!\u2026]+["'\u201d\u2019]?|$)/g) || [para];
        let buf = '';
        let bufWords = 0;
        sentences.forEach((rawS) => {
            const s = rawS.trim();
            if (!s) return;
            const sw = (s.match(/\b\w+\b/g) || []).length;
            if (buf && bufWords + sw > 110) {
                units.push({ text: buf, paragraphIndex: pIdx });
                buf = s;
                bufWords = sw;
            } else {
                buf = buf ? buf + ' ' + s : s;
                bufWords += sw;
            }
        });
        if (buf) units.push({ text: buf, paragraphIndex: pIdx });
    });

    return units.map((u, idx) => {
        const cleanText = u.text;
        const words = (cleanText.match(/\b\w+\b/g) || []).length || 1;
        const hasQuotedDialogue = /["\u201c\u201d\u00ab\u00bb\u201e]/.test(cleanText);
        const isPureNarrative = !hasQuotedDialogue;
        const punctMatches = cleanText.match(/[,;:\u2014\u2013]|[.?!\u2026]/g) || [];
        const estimatedSec = Math.max(1.2, words / 2.35 + punctMatches.length * 0.16);
        return {
            turnIndex: idx,
            speaker: 'Narrator',
            speakerKey: 'Narrator',
            isNarrator: true,
            cleanText,
            breezeText: cleanText,
            drama3Text: cleanText,
            rawSpoken: cleanText,
            spokenText: cleanText,
            wordCount: words,
            paragraphIndex: u.paragraphIndex,
            hasQuotedDialogue,
            isPureNarrative,
            estimatedSec
        };
    });
}

/**
 * Segments Standard Novel prose into cohesive 1-to-2 minute Drama-3 blocks voiced by
 * the Breeze-2 anchored Narrator, avoiding mid-dialogue splits.
 */
export function chunkNovelProseForDrama3(
    proseText: unknown,
    settings: Drama3ChunkSettings = {}
): Drama3Segment[] {
    const enriched = buildEnrichedNovelProseUnits(proseText);
    if (enriched.length === 0) return [];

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

    const n = enriched.length;

    const prefDur = new Array<number>(n + 1).fill(0);
    const prefWords = new Array<number>(n + 1).fill(0);
    for (let k = 0; k < n; k++) {
        prefDur[k + 1] = prefDur[k] + enriched[k].estimatedSec;
        prefWords[k + 1] = prefWords[k] + enriched[k].wordCount;
    }

    const totalDur = prefDur[n];
    const totalWords = prefWords[n];

    const makeSegment = (startIdx: number, endIdxExclusive: number, segIdx: number): Drama3Segment => {
        const chunkTurns = enriched.slice(startIdx, endIdxExclusive);
        const segWords = prefWords[endIdxExclusive] - prefWords[startIdx];
        const segDur = prefDur[endIdxExclusive] - prefDur[startIdx];
        const joinedClean = chunkTurns.map((ct) => ct.cleanText).filter(Boolean).join(' ').trim();

        let splitReason = 'scene_end';
        if (endIdxExclusive < n) {
            const prevTurn = enriched[endIdxExclusive - 1];
            const nextTurn = enriched[endIdxExclusive];
            if (nextTurn.isPureNarrative) splitReason = 'non_quote_narrative_boundary';
            else if (prevTurn.isPureNarrative) splitReason = 'post_narrative_boundary';
            else splitReason = 'duration_window';
        }

        return {
            chunkId: `chunk_${String(segIdx).padStart(3, '0')}`,
            type: 'drama3_multi',
            engine: 'drama3_multi',
            isMultiSpeakerSegment: false,
            baseSeed: settings?.sceneSeed || 42,
            turns: chunkTurns,
            speakers: ['Narrator'],
            speaker: 'Narrator',
            speakerKey: 'Narrator',
            emotion: null,
            previewText: chunkTurns[0]?.cleanText || joinedClean,
            text: joinedClean,
            spokenText: joinedClean,
            wordCount: segWords,
            estimatedDurationSec: Math.round(segDur),
            startsOnNarrator: true,
            splitReason,
            hasDialogue: chunkTurns.some((ct) => ct.hasQuotedDialogue),
            isNarratorOnly: true
        };
    };

    if (totalWords <= hardMaxChunkWords) {
        if (totalDur <= maxSegmentSec || (totalDur <= hardMaxSegmentSec && totalDur - minSegmentSec < 45)) {
            return [makeSegment(0, n, 0)];
        }
    }

    const dpCost = new Array<number>(n + 1).fill(Infinity);
    const nextCut = new Array<number>(n + 1).fill(n);
    dpCost[n] = 0;

    for (let i = n - 1; i >= 0; i--) {
        for (let j = i + 1; j <= n; j++) {
            const segDur = prefDur[j] - prefDur[i];
            const segWords = prefWords[j] - prefWords[i];
            if (j > i + 1 && (segDur > hardMaxSegmentSec || segWords > hardMaxChunkWords)) {
                break;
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
                const prevRaw = prev.cleanText;
                const nextRaw = next.cleanText;

                if (prev.isPureNarrative && next.isPureNarrative) boundaryCost -= 85;
                else if (next.isPureNarrative) boundaryCost -= 50;
                else if (prev.isPureNarrative) boundaryCost -= 35;
                if (prev.hasQuotedDialogue && next.hasQuotedDialogue) boundaryCost += 110;
                if (/(?:\u2014|--)\s*$/.test(prevRaw) || /^\s*(?:\u2014|--)/.test(nextRaw)) {
                    boundaryCost += 120;
                }
                if (/\?["\u201d\u2019']?\s*$/.test(prevRaw) && next.hasQuotedDialogue) {
                    boundaryCost += 50;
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
 * Splits Standard Novel prose into individual paragraph/sentence-bounded Drama-3 units
 * voiced by the Breeze-2 anchored Narrator to reduce long-pass voice drift.
 */
export function chunkNovelProseForDrama3LineByLine(
    proseText: unknown,
    settings: Drama3ChunkSettings = {}
): Drama3Segment[] {
    const enriched = buildEnrichedNovelProseUnits(proseText);
    if (enriched.length === 0) return [];

    const baseSeed = settings?.sceneSeed || 42;
    return enriched.map((unit, idx) => {
        const prev = idx > 0 ? enriched[idx - 1] : null;
        const boundaryBefore =
            prev && unit.paragraphIndex > prev.paragraphIndex ? 'narration_paragraph' : undefined;
        return {
            chunkId: `chunk_${String(idx).padStart(3, '0')}`,
            type: 'drama3_multi',
            engine: 'drama3_multi',
            isMultiSpeakerSegment: false,
            baseSeed,
            turns: [unit],
            speakers: ['Narrator'],
            speaker: 'Narrator',
            speakerKey: 'Narrator',
            emotion: null,
            previewText: unit.cleanText,
            text: unit.cleanText,
            spokenText: unit.cleanText,
            wordCount: unit.wordCount,
            estimatedDurationSec: Math.round(unit.estimatedSec),
            startsOnNarrator: true,
            splitReason: 'line_by_line',
            hasDialogue: unit.hasQuotedDialogue,
            isNarratorOnly: true,
            ...(boundaryBefore ? { boundaryBefore } : {})
        };
    });
}

