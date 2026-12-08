/**
 * @module domain/audio/dspTypes
 * PCM analysis, chunk bisection, and chunk quality verification contracts.
 */

export interface BisectableChunk<TTurn = Record<string, unknown>> {
    id: string;
    turns: TTurn[];
    boundaryBefore?: string;
    [key: string]: unknown;
}

export interface TargetF0Band {
    min: number;
    max: number;
    label: string;
}

export interface AudioPcmAnalysisResult {
    rmsDb: number;
    medianF0: number;
    jitter: number;
    hnrDb: number;
    isClipping: boolean;
}

export interface VerifyChunkQualityParams {
    expectedText: string;
    transcriptText?: string | null;
    durationSec: number;
    wordCount: number;
    rmsDb: number;
    speechRatio?: number;
}

export interface VerifyChunkQualityResult {
    valid: boolean;
    wer: number | null;
    flags: string[];
}
