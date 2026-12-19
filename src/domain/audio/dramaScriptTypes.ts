/**
 * @module domain/audio/dramaScriptTypes
 * Audio Drama script turn, segment, cue, formatting, expressiveness, normalizer, parse,
 * and dialogue-stats contracts.
 */

export interface DramaScriptTurnInput {
    speaker?: string;
    text?: string;
    spokenText?: string;
    cleanText?: string;
    [key: string]: unknown;
}

export interface DramaScriptSegmentLike {
    speaker?: string;
    text?: string;
    spokenText?: string;
    turns?: DramaScriptTurnInput[];
    [key: string]: unknown;
}

export interface TimelineCuePoint {
    index: number;
    startSec: number;
    endSec: number;
    text: string;
    spokenText: string;
    speaker: string;
}

export interface AudioDramaFormattingAnalysis {
    rawLines: string[];
    speakerLineCount: number;
    narratorLineCount: number;
    consecutiveNarratorRuns: number;
    consecutiveNarratorPairs: number;
    consecutiveSameSpeakerRuns: number;
    foleyOrStageViolations: number;
    physicalBracketTags: string[];
    abbreviatedBracketTags: string[];
    invalidParenTags: string[];
    invalidXmlTags: string[];
}

export interface FlatSingleWordCueSample {
    lineNumber: number;
    speaker: string;
    cue: string;
    preview: string;
}

export interface UntaggedTurnSample {
    lineNumber: number;
    speaker: string;
    spokenWords: number;
    preview: string;
}

export interface AudioDramaExpressivenessReport {
    totalTurns: number;
    narratorTurns: number;
    characterTurns: number;
    directedTurns: number;
    directedRatio: number;
    richCueTurns: number;
    richCueRatio: number;
    actingCueCount: number;
    flatSingleWordCueCount: number;
    midLineShiftCount: number;
    soundPauseCount: number;
    xmlTagCount: number;
    distinctXmlTagCount: number;
    xmlTagBreakdown: Record<string, number>;
    flatSingleWordCues: FlatSingleWordCueSample[];
    untaggedTurnSamples: UntaggedTurnSample[];
    deficits: string[];
    score: number;
    needsDirectionPass: boolean;
    summary: string;
    auditBlock: string;
}

export interface NormalizedDramaScriptStats {
    linesNormalized: number;
    parensConverted: number;
    asteriskEmotesConverted: number;
    markdownTagsConverted: number;
    xmlSynonymsMapped: number;
    invalidXmlConverted: number;
    xmlAutoBalanced: number;
    physicalBracketsSplit: number;
    sfxRepaired: number;
}

export interface NormalizedDramaScriptResult {
    text: string;
    changed: boolean;
    stats: NormalizedDramaScriptStats;
}

export interface ParsedDramaChunk {
    index: number;
    speaker: string;
    emotion: string | null;
    text: string;
    spokenText: string;
    rawSpoken: string;
    breezeText: string;
    drama3Text: string;
    isContinuation: boolean;
    fullLine: string;
    wordCount: number;
    paragraphIndex: number;
    sourceLineIndex: number;
    [key: string]: unknown;
}

export interface ParseAudioDramaOptions {
    raw?: boolean;
    collapseNarrator?: boolean;
}

export interface ExtractDialogueStatsOptions {
    isAudioDrama?: boolean | null;
}

export interface DialogueStatsResult {
    dialogueWords: number;
    narratorWords: number;
    spokenTotalWords: number;
    totalWords: number;
    dialogueRatio: number;
    dialoguePercentage: string;
    isAudioDrama: boolean;
}
