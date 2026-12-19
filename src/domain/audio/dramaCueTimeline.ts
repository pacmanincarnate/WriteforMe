/**
 * @module domain/audio/dramaCueTimeline
 * Proportionally timed cue-point expansion for rendered segments and estimated cue
 * timelines across prose or drama script text.
 */

import { chunkProseForTts, computeCueTextWeight, splitLongCueText } from './textNormalization';
import { parseAudioDramaScript } from './dramaScriptParsing';
import type { DramaScriptSegmentLike, TimelineCuePoint } from './dramaScriptTypes';

/** Expands turns within a rendered segment into proportionally timed cue points. */
export function expandSegmentTurnsToCues(
    chunk: DramaScriptSegmentLike | null | undefined,
    segStartSec: number,
    segEndSec: number
): TimelineCuePoint[] {
    const start = Math.max(0, Number(segStartSec) || 0);
    const end = Math.max(start + 0.1, Number(segEndSec) || start + 1);
    const turns = Array.isArray(chunk?.turns) && chunk.turns.length > 0 ? chunk.turns : null;
    const rawCues: Array<{ text: string; spokenText: string; speaker: string }> = [];

    if (turns) {
        turns.forEach((t) => {
            const spk = t.speaker || 'Narrator';
            const txt = String(t.cleanText || t.spokenText || t.text || '').trim();
            if (!txt) return;
            const parts =
                !t.speaker || String(spk).toLowerCase() === 'narrator'
                    ? splitLongCueText(txt, 220)
                    : [txt];
            parts.forEach((part) => rawCues.push({ text: part, spokenText: part, speaker: spk }));
        });
    } else {
        const txt = String(chunk?.spokenText || chunk?.text || '').trim();
        if (txt) {
            const spk = chunk?.speaker || 'Narrator';
            splitLongCueText(txt, 220).forEach((part) =>
                rawCues.push({ text: part, spokenText: part, speaker: spk })
            );
        }
    }

    if (rawCues.length === 0) return [];
    const weights = rawCues.map((c) => computeCueTextWeight(c.text));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || rawCues.length;
    const span = end - start;
    let cursor = start;

    return rawCues.map((c, idx) => {
        const frac = weights[idx] / totalWeight;
        const cueStart = cursor;
        const cueEnd = idx === rawCues.length - 1 ? end : Math.min(end, cursor + span * frac);
        cursor = cueEnd;
        return {
            index: idx,
            startSec: Number(cueStart.toFixed(3)),
            endSec: Number(cueEnd.toFixed(3)),
            text: c.text,
            spokenText: c.spokenText,
            speaker: c.speaker
        };
    });
}

/** Builds an estimated proportional timeline of cues across prose or drama script text. */
export function buildEstimatedCueTimeline(
    proseText: unknown,
    totalDurationSec: number,
    isDrama = false
): TimelineCuePoint[] {
    const dur = Number(totalDurationSec) || 0;
    if (!proseText || typeof proseText !== 'string' || !proseText.trim() || dur <= 0) return [];

    const rawCues: Array<{ text: string; spokenText: string; speaker: string }> = [];
    if (isDrama) {
        const parsed = parseAudioDramaScript(proseText, { collapseNarrator: false }) || [];
        parsed.forEach((turn) => {
            const txt = String(turn.cleanText || turn.spokenText || turn.text || '').trim();
            if (!txt) return;
            const spk = turn.speaker || 'Narrator';
            const parts = String(spk).toLowerCase() === 'narrator' ? splitLongCueText(txt, 200) : [txt];
            parts.forEach((p) => rawCues.push({ text: p, spokenText: p, speaker: spk }));
        });
    } else {
        const chunks = chunkProseForTts(proseText, 60, 180) || [];
        chunks.forEach((ch) => {
            if (ch && ch.text) {
                rawCues.push({ text: ch.text, spokenText: ch.text, speaker: 'Narrator' });
            }
        });
    }

    if (rawCues.length === 0) return [];
    const weights = rawCues.map((c) => computeCueTextWeight(c.text));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || rawCues.length;
    let cursor = 0;

    return rawCues.map((c, idx) => {
        const cueStart = cursor;
        const cueEnd =
            idx === rawCues.length - 1
                ? dur
                : Math.min(dur, cursor + dur * (weights[idx] / totalWeight));
        cursor = cueEnd;
        return {
            index: idx,
            startSec: Number(cueStart.toFixed(3)),
            endSec: Number(cueEnd.toFixed(3)),
            text: c.text,
            spokenText: c.spokenText,
            speaker: c.speaker
        };
    });
}
