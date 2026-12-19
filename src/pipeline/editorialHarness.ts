/**
 * @module pipeline/editorialHarness
 * Autonomous Editorial Harness & Literary CI/CD Orchestrator (Tier 6.0):
 * Runs Phases 1-3 (Voice DNA, NSG, NLP Telemetry, Layer 0 Blind Reader, 11-Tool Investigation,
 * Adversarial Tribunal, 3-Wave Edit Plan compilation) and Phases 4-5 (3-Wave Surgical Execution
 * & 4-Gate CI/CD verification), plus single-transaction execution and surgical/full rollback.
 *
 * Thin aggregator: implementations live in the sibling modules below.
 */
export {
    type EditorialHarnessState,
    type EditorialHarnessSummary,
    type ExtendedEditPlanTransaction,
    type HarnessAttemptHistoryEntry,
    type HarnessTransactionOutcome,
    type HarnessTransactionStatus,
    type RunEditorialHarnessOptions,
    HARNESS_MAX_ATTEMPTS
} from './editorialHarnessTypes';
export { buildEditorPatchPrompt } from './editorialPatchPrompt';
export { buildPreRunProseSnapshot, runHarnessTransaction } from './editorialTransactionRunner';
export { runAutonomousEditorialHarness } from './editorialHarnessRunner';
export {
    executeSingleHarnessTransaction,
    revertAllHarnessTransactions,
    revertHarnessTransaction,
    undoCommittedSpan
} from './editorialRollback';
