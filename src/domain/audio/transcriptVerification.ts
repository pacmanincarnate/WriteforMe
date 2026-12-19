/**
 * @module domain/audio/transcriptVerification
 * ASR verification: word error rate, boundary truncation, meta-token leakage, chunk
 * quality gating, and chunk bisection.
 */

import { META_TOKENS } from './voiceProfileTypes';
import type {
    BisectableChunk,
    VerifyChunkQualityParams,
    VerifyChunkQualityResult
} from './dspTypes';

export function computeWordErrorRate(referenceText: unknown, hypothesisText: unknown): number {
    const tokenize = (s: unknown): string[] =>
        String(s || '')
            .toLowerCase()
            .replace(/[^\w\s']/g, ' ')
            .split(/\s+/)
            .filter(Boolean);

    const ref = tokenize(referenceText);
    const hyp = tokenize(hypothesisText);

    if (ref.length === 0) return hyp.length === 0 ? 0 : 1;
    if (hyp.length === 0) return 1;

    const d = Array.from({ length: ref.length + 1 }, () => new Uint16Array(hyp.length + 1));
    for (let i = 0; i <= ref.length; i++) d[i][0] = i;
    for (let j = 0; j <= hyp.length; j++) d[0][j] = j;

    for (let i = 1; i <= ref.length; i++) {
        for (let j = 1; j <= hyp.length; j++) {
            const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        }
    }

    return Math.round((d[ref.length][hyp.length] / ref.length) * 1000) / 1000;
}

/** Checks that leading and trailing reference words appear near the start and end of the ASR hypothesis. */
export function checkBoundaryTruncation(referenceText: unknown, hypothesisText: unknown): boolean {
    const tokenize = (s: unknown): string[] =>
        String(s || '')
            .toLowerCase()
            .replace(/[^\w\s']/g, ' ')
            .split(/\s+/)
            .filter(Boolean);

    const ref = tokenize(referenceText);
    const hyp = tokenize(hypothesisText);

    if (ref.length < 6 || hyp.length < 4) {
        const hypSet = new Set(hyp);
        const matchCount = ref.filter((w) => hypSet.has(w)).length;
        return matchCount >= Math.min(ref.length, 2);
    }

    const refPrefix = ref.slice(0, 6);
    const hypPrefixSet = new Set(hyp.slice(0, 8));
    const prefixMatches = refPrefix.filter((w) => hypPrefixSet.has(w)).length;

    const refSuffix = ref.slice(-6);
    const hypSuffixSet = new Set(hyp.slice(-8));
    const suffixMatches = refSuffix.filter((w) => hypSuffixSet.has(w)).length;

    return prefixMatches >= 4 && suffixMatches >= 4;
}

/** Detects spoken meta-tokens (e.g., "sigh", "narrator", "breeze") not present in expected text. */
export function detectMetaWordLeakage(expectedText: unknown, transcriptText: unknown): string[] {
    const tokenize = (s: unknown): string[] =>
        String(s || '')
            .toLowerCase()
            .replace(/[^\w\s']/g, ' ')
            .split(/\s+/)
            .filter(Boolean);

    const expTokens = new Set(tokenize(expectedText));
    const transTokens = tokenize(transcriptText);

    const leaked: string[] = [];
    for (const token of transTokens) {
        if (META_TOKENS.has(token) && !expTokens.has(token)) {
            leaked.push(token);
        }
    }
    return leaked;
}

/** Evaluates rendered chunk duration, loudness, speech ratio, WER, truncation, and meta leakage. */
export function verifyChunkQuality({
    expectedText,
    transcriptText,
    durationSec,
    wordCount,
    rmsDb,
    speechRatio
}: VerifyChunkQualityParams): VerifyChunkQualityResult {
    const flags: string[] = [];

    const expectedSec = wordCount / 2.6;
    const durRatio = expectedSec > 0 ? durationSec / expectedSec : 1.0;
    if (durRatio < 0.45 || durRatio > 2.2) {
        flags.push('duration_anomaly');
    }
    if (rmsDb <= -45.0) {
        flags.push('inaudible_or_silent');
    }
    if (speechRatio !== undefined && speechRatio < 0.5) {
        flags.push('insufficient_speech_ratio');
    }

    let wer: number | null = null;
    if (transcriptText) {
        wer = computeWordErrorRate(expectedText, transcriptText);
        if (wer > 0.18) {
            flags.push('high_wer_' + wer);
        }
        if (!checkBoundaryTruncation(expectedText, transcriptText)) {
            flags.push('boundary_truncated');
        }
        const leaks = detectMetaWordLeakage(expectedText, transcriptText);
        if (leaks.length > 0) {
            flags.push('meta_leak_' + leaks.join('_'));
        }
    } else {
        flags.push('asr_unavailable');
    }

    const passes = flags.length === 0 || (flags.length === 1 && flags[0] === 'asr_unavailable');

    return {
        valid: passes,
        wer,
        flags
    };
}

/** Bisects a multi-turn DramaChunk into two child chunks when a render retry requires smaller scope. */
export function bisectChunk<TChunk extends BisectableChunk>(
    chunk: TChunk
): [TChunk, TChunk] | null {
    if (!chunk.turns || chunk.turns.length < 2) return null;
    const mid = Math.floor(chunk.turns.length / 2);
    return [
        {
            ...chunk,
            id: `${chunk.id}_a`,
            turns: chunk.turns.slice(0, mid),
            boundaryBefore: chunk.boundaryBefore
        },
        {
            ...chunk,
            id: `${chunk.id}_b`,
            turns: chunk.turns.slice(mid),
            boundaryBefore: 'dialogue_narration'
        }
    ];
}

/** Measures integrated ITU-R BS.1770 K-weighted LUFS loudness on mono PCM samples. */
