/**
 * @module domain/editorial/tribunalTypes
 * Types for investigation dossiers, tribunal cases, editorial tickets, and 3-wave edit plans.
 */

export type EditorialWaveKey = 'WAVE_1_MACRO' | 'WAVE_2_MESO' | 'WAVE_3_MICRO';

export interface InvestigationDossier {
    id: string;
    hypothesisId: string;
    category: string;
    /** The problem in the author's words, for the Polish page. */
    summary?: string;
    proposedWave: EditorialWaveKey;
    sceneId: string;
    displayCoord: string;
    startAnchor: string;
    endAnchor: string;
    rootCauseAnalysis: string;
    citedEvidence: Array<{ sourceTool: string; anchor: string; verbatimQuote: string }>;
    proposedRemediation: string;
    layer0Divergence: number;
}

export interface EditorialTicket {
    id: string;
    dossierId: string;
    wave: EditorialWaveKey;
    category: string;
    summary?: string;
    sceneId: string;
    displayCoord: string;
    startAnchor: string;
    endAnchor: string;
    verbatimOriginal: string;
    problemStatement: string;
    surgicalDirective: string;
    rubricScores: { E: number; I: number; D: number; C: number; R: number };
    priorityScore: number;
    verdict: string;
}

export interface TribunalCase {
    dossierId: string;
    prosecutorArgument: string;
    defenseArgument: string;
    judicialRationale: string;
    rubricScores: { E: number; I: number; D: number; C: number; R: number };
    priorityScore: number;
    verdict: string;
    /** The arguments were written by the model, not filled in from the scores. */
    isArgued?: boolean;
    /** One of the author's "Never change" rules covers it. */
    isExempt?: boolean;
    ticket: EditorialTicket;
}

export interface EditPlanTransaction {
    transactionId: string;
    wave: EditorialWaveKey;
    sceneId: string;
    displayCoord: string;
    startAnchor: string;
    endAnchor: string;
    verbatimOriginal: string;
    priorityScore: number;
    tickets: EditorialTicket[];
    combinedDirective: string;
    combinedProblem: string;
    status: string;
    gateResults: unknown;
    patchedXml: unknown;
    patchedProseSpan: unknown;
}

export interface CompiledThreeWaveEditPlan {
    waves: Array<{
        waveId: number;
        waveKey: EditorialWaveKey;
        name: string;
        specialistAgent: string;
        transactions: EditPlanTransaction[];
    }>;
    allTransactions: EditPlanTransaction[];
    xml: string;
}
