/**
 * @module pipeline/editorialHarnessTypes
 * Shared types and the attempt budget for the Autonomous Editorial Harness.
 */

import { RETRY_LIMITS } from '@/config';
import {
    type AestheticConstitution,
    type AuthorVoiceDNA,
    type CompiledThreeWaveEditPlan,
    type EditPlanTransaction,
    type FullManuscriptTelemetryReport,
    type InvestigationDossier,
    type Layer0EvaluationReport,
    type NarrativeStateGraph,
    type SceneTelemetryReport,
    type TribunalCase,
    type VerificationGateReport
} from '@/domain/editorial';
import { type PipelineStory } from './context';

export interface RunEditorialHarnessOptions {
    mode?: 'full_pipeline' | 'review_only' | 'execute_plan';
    scopeSceneId?: string;
    useLLM?: boolean;
    storyOverride?: PipelineStory | null;
    isAutopilot?: boolean;
}

export interface EditorialHarnessSummary {
    scenesEvaluated: number;
    meanDivergence: number;
    dossiersCompiled: number;
    verifiedTicketsCount: number;
    dismissedTicketsCount: number;
    totalTransactions: number;
    committedTransactions: number;
    rolledBackTransactions: number;
    /** Edits skipped because their target text changed before they ran. */
    skippedTransactions: number;
}

export interface HarnessAttemptHistoryEntry {
    attempt: number;
    proposedSpan: string | undefined;
    failedGates: string[];
    feedback: { diagnostic: string; correction: string };
    gateResults: VerificationGateReport[];
}

export interface ExtendedEditPlanTransaction
    extends EditPlanTransaction,
        Record<string, unknown> {
    transaction_id?: string;
    sceneKey?: string;
    /** Why the last run did not commit this edit (stale span, conflict, failed gates). */
    skipReason?: string;
    proseKey?: string;
    attempts_used?: number;
    attemptHistory?: HarnessAttemptHistoryEntry[];
    beforeProse?: string;
    afterProse?: string;
    beforeSpan?: string;
    afterSpan?: string;
}

export interface EditorialHarnessState extends Record<string, unknown> {
    lastRunAt: string;
    mode: string;
    scopeSceneId: string;
    autopilotCompleted: boolean;
    customConstitutionOverrides: unknown;
    constitution: AestheticConstitution | null;
    voiceDna: AuthorVoiceDNA | undefined;
    nsg: NarrativeStateGraph | undefined;
    fullTelemetry: FullManuscriptTelemetryReport | undefined;
    layer0Map: Record<string, Layer0EvaluationReport>;
    dossiers: InvestigationDossier[];
    tribunalResult: {
        tribunalCases?: TribunalCase[];
        verifiedTickets?: unknown[];
        dismissedCount?: number;
    } | null;
    editPlan: CompiledThreeWaveEditPlan | null;
    preRunProseSnapshot: Record<string, unknown>;
    /** Scenes with harness edits that "Revert all" still has to undo. */
    touchedProseKeys: string[];
    summary: EditorialHarnessSummary;
    logs: Array<{
        id: string;
        timestamp: string;
        phase: string;
        message: string;
        status: string;
    }>;
}

/** Feedback rounds an edit gets before it is rolled back. */
export const HARNESS_MAX_ATTEMPTS = RETRY_LIMITS.editorialHarnessMaxAttempts;

export type HarnessTransactionStatus =
    | 'COMMITTED'
    | 'ROLLED_BACK'
    | 'NO_OP_CLEAN'
    | 'SKIPPED_STALE'
    | 'SKIPPED_CONFLICT';

export interface HarnessTransactionOutcome {
    status: HarnessTransactionStatus;
    attemptsUsed: number;
    attemptHistory: HarnessAttemptHistoryEntry[];
    beforeProse: string;
    /** The patched scene prose when committed; otherwise the unchanged prose. */
    afterProse: string;
    beforeSpan: string;
    afterSpan: string;
    gateResults: VerificationGateReport[];
    postTelemetry?: SceneTelemetryReport;
    /** Why the edit did not commit, in one line. Empty when committed. */
    reason: string;
}
