/**
 * @module domain/editorial/nlpTelemetryTypes
 * Shared Editorial Harness telemetry, voice DNA, and aesthetic constitution types.
 */

import type { DraftedStorySceneItem, HarnessLexiconRule } from './xmlNormalization';

export type EditorialCallAIFn = (
    userPrompt: string,
    sysPrompt: string,
    useJson: boolean,
    label: string,
    role: string
) => Promise<string>;

export interface AestheticConstitution {
    version: string;
    genreAndSubgenre: {
        primary: string;
        secondary: string;
        audienceExpectationTier: string;
    };
    narrativePOVContract: {
        globalType: string;
        headHopTolerance: string;
        psychicDistanceRange: { min: number; max: number; targetMean: number };
        maxFilterWordsPer1k: number;
    };
    epistemicAndSubtextMandates: {
        subtextToExpositionRatio: number;
        dramaticIronyPolicy: string;
        maxUnanchoredExpositionSentences: number;
    };
    pacingAndDiscourseTargets: {
        targetDialogueRatioRange: { min: number; max: number };
        targetActionRatioRange: { min: number; max: number };
        targetInteriorityRatioRange: { min: number; max: number };
        targetDescriptionRatioRange: { min: number; max: number };
    };
    authorialDirectives: {
        persona: string;
        writingGuide: string;
        pacingAndDialogueRules: string;
        strictAntiPatterns: string;
        authorNote: string;
    };
    intentionalOverrides: Array<Record<string, unknown>>;
    xml: string;
}

export interface SlopViolationItem {
    anchor: string;
    paragraphId: string;
    phrase: string;
    category: string;
    categoryId?: string;
    severity?: string;
    isClustered?: boolean;
    isTrailingCloser?: boolean;
    note?: string;
    text: string;
}

export interface Character8DVoiceVector {
    turnCount: number;
    avg_dialogue_turn_words: number;
    contraction_rate: number;
    question_ratio: number;
    exclamation_ratio: number;
    lexical_diversity: number;
    latinate_ratio: number;
    subordinate_clause_rate: number;
    colloquial_marker_rate: number;
    driftDistance?: number;
}

export interface SceneTelemetryReport {
    sceneId: string;
    proseKey: string;
    wordCount: number;
    meanSentenceWords: number;
    stdSentenceWords: number;
    sentenceLengthCV: number;
    hypotaxisRatio: number;
    leftBranchingIndex: number;
    passiveVoiceRate: number;
    meanPsychicDistance: number;
    filterWordDensityPer1k: number;
    filterWordMatches: Array<{ anchor: string; verb: string; text: string }>;
    povHeadHops: Array<{
        anchor: string;
        non_pov_character: string;
        pov_character: string;
        text: string;
    }>;
    lexicalEchoes: Array<{
        lemma: string;
        first_anchor: string;
        second_anchor: string;
        token_distance: number;
        echo_salience_score: number;
        excerpt: string;
    }>;
    somaticCrutches: Array<{
        id: string;
        label: string;
        count: number;
        anchors: string[];
    }>;
    dialogueRatio: number;
    sensoryDensityPer1k: number;
    kineticVelocity: number;
    whiteRoomSpans: Array<{
        start_anchor: string;
        end_anchor: string;
        word_span: number;
    }>;
    monotonousClusters: Array<{
        start_anchor: string;
        end_anchor: string;
        window_cv: number;
        mean_words: number;
        excerpt: string;
    }>;
    slopViolations: SlopViolationItem[];
    hardSlopViolations: SlopViolationItem[];
    closerViolations: SlopViolationItem[];
    flagSlopViolations: SlopViolationItem[];
    rhetoricalViolations: SlopViolationItem[];
    punctuationCollapse: SlopViolationItem[];
    questionFreeDialogue: SlopViolationItem[];
    characterVoiceMetrics: Record<string, Character8DVoiceVector>;
    xml: string;
}

export interface FullManuscriptTelemetryReport {
    scenesList: DraftedStorySceneItem[];
    sceneTelemetryMap: Record<string, SceneTelemetryReport>;
    characterCentroids: Record<
        string,
        {
            centroid: Record<string, number>;
            std: Record<string, number>;
            scenesSampled: number;
        }
    >;
}

export interface AuthorVoiceDNA {
    extractedFromScenes: number;
    syntacticCadence: {
        meanWords: number;
        stdDevWords: number;
        coeffOfVariation: number;
        hypotaxisRatio: number;
        leftBranchingRatio: number;
        passiveRate: number;
    };
    perceptualProfile: {
        baselinePsychicDistance: number;
        filterVerbRate: number;
        dialogueRatio: number;
    };
    signatureLexicon: Array<{ lemma: string; register: string; count: number }>;
    exemplars: Array<{
        id: string;
        source_anchor: string;
        mode: string;
        verbatimText: string;
        stylisticNotes: string;
    }>;
    forbiddenSlopLexicon: HarnessLexiconRule[];
    xml: string;
}

export const VOICE_DIMS = [
    'avg_dialogue_turn_words',
    'contraction_rate',
    'question_ratio',
    'exclamation_ratio',
    'lexical_diversity',
    'latinate_ratio',
    'subordinate_clause_rate',
    'colloquial_marker_rate'
] as const;
