/**
 * @module pipeline/editorialTransactionRunner
 * One transaction through edit -> 4 gates -> feedback (up to HARNESS_MAX_ATTEMPTS
 * rounds), plus the outcome/prose/snapshot helpers shared with the rollback module.
 */

import {
    applyManuscriptPatchToScene,
    compileGateFailureFeedback,
    runFourGateVerificationSuite,
    runSceneNlpTelemetry,
    type AestheticConstitution,
    type AuthorVoiceDNA,
    type DraftedStorySceneItem,
    type EditorialStoryInput,
    type ManuscriptPatchResult,
    type NarrativeStateGraph,
    type VerificationGateReport
} from '@/domain/editorial';
import { asRecord, asString, type PipelineRuntimeContext } from './context';
import {
    HARNESS_MAX_ATTEMPTS,
    type ExtendedEditPlanTransaction,
    type HarnessAttemptHistoryEntry,
    type HarnessTransactionOutcome
} from './editorialHarnessTypes';
import { buildEditorPatchPrompt, resolveWaveAgentPrompt } from './editorialPatchPrompt';

/**
 * Runs one transaction through edit -> 4 gates -> feedback, up to HARNESS_MAX_ATTEMPTS rounds.
 * Pure with respect to the story: it never writes prose, it only reports what should happen.
 */
export async function runHarnessTransaction({
    tx,
    wave,
    sceneItem,
    story,
    voiceDna,
    constitution,
    nsg,
    callAI,
    useLLM,
    bannedPhrases,
    slopConfig,
    label
}: {
    tx: ExtendedEditPlanTransaction;
    wave: { waveId?: unknown; waveKey?: unknown; name?: unknown };
    sceneItem: DraftedStorySceneItem;
    story: EditorialStoryInput;
    voiceDna?: AuthorVoiceDNA | null;
    constitution?: AestheticConstitution | null;
    nsg?: NarrativeStateGraph | null;
    callAI: PipelineRuntimeContext['callAI'] | null;
    useLLM: boolean;
    bannedPhrases: string[];
    slopConfig: ReturnType<PipelineRuntimeContext['getSlopConfig']>;
    label: string;
}): Promise<HarnessTransactionOutcome> {
    const beforeProse = sceneItem.proseText;
    const preTelemetry = runSceneNlpTelemetry(sceneItem, story, bannedPhrases, slopConfig);
    const canCallLLM = useLLM && typeof callAI === 'function';
    const attemptHistory: HarnessAttemptHistoryEntry[] = [];
    let lastPatchRes: ManuscriptPatchResult | null = null;
    let lastGates: VerificationGateReport[] = [];

    for (let attempt = 1; attempt <= HARNESS_MAX_ATTEMPTS; attempt++) {
        let rawPatchOutput: string | null = null;
        if (canCallLLM) {
            try {
                rawPatchOutput = await callAI(
                    buildEditorPatchPrompt({
                        tx,
                        sceneItem,
                        voiceXml: asString(voiceDna?.xml),
                        constitutionXml: asString(constitution?.xml),
                        attempt,
                        attemptHistory
                    }),
                    resolveWaveAgentPrompt(wave, tx),
                    false,
                    `${label} (${tx.transactionId} - R${attempt}/${HARNESS_MAX_ATTEMPTS})`,
                    'Polish'
                );
            } catch (llmErr) {
                // The model is unreachable: fall back to the offline repair for this round.
                console.warn(
                    `[EditorialHarness] Editor call failed for ${tx.transactionId} round ${attempt}; using the offline repair:`,
                    llmErr
                );
            }
        }

        const patchRes = applyManuscriptPatchToScene(
            sceneItem,
            tx,
            rawPatchOutput,
            story,
            attempt,
            attemptHistory[attemptHistory.length - 1]?.feedback
        );
        lastPatchRes = patchRes;

        if (patchRes.stale) {
            // The text this edit was planned against is gone. Another round cannot fix that, and
            // the old behaviour (overwrite the whole paragraph) destroyed text nobody reviewed.
            return {
                status: 'SKIPPED_STALE',
                attemptsUsed: attempt,
                attemptHistory,
                beforeProse,
                afterProse: beforeProse,
                beforeSpan: tx.verbatimOriginal,
                afterSpan: tx.verbatimOriginal,
                gateResults: [],
                reason: patchRes.error || 'Target span changed since the plan was compiled.'
            };
        }

        const gateSuite = await runFourGateVerificationSuite({
            sceneItem,
            patchedResult: patchRes,
            transaction: tx,
            baselineTelemetry: preTelemetry,
            nsg,
            constitution,
            voiceDna,
            story,
            slopConfig,
            callAIFn: canCallLLM ? callAI : null,
            useLLM
        });
        lastGates = gateSuite.gates;

        if (gateSuite.allPassed && asString(patchRes.updatedFullProse).trim() !== beforeProse.trim()) {
            return {
                status: 'COMMITTED',
                attemptsUsed: attempt,
                attemptHistory,
                beforeProse,
                afterProse: asString(patchRes.updatedFullProse),
                beforeSpan: asString(patchRes.beforeSpan),
                afterSpan: asString(patchRes.afterSpan),
                gateResults: gateSuite.gates,
                postTelemetry: gateSuite.postTelemetry,
                reason: ''
            };
        }

        const feedback = compileGateFailureFeedback(gateSuite, patchRes, attempt);
        attemptHistory.push({
            attempt,
            proposedSpan: patchRes.afterSpan,
            failedGates: gateSuite.gates.filter((g) => !g.passed).map((g) => g.gate),
            feedback,
            gateResults: gateSuite.gates
        });

        // Without a model, every round of the offline repair is the same edit, so once the
        // gates reject it twice with nothing new to try there is no point in a third round.
        const sameAsLastRound =
            !canCallLLM &&
            attemptHistory.length >= 2 &&
            attemptHistory[attemptHistory.length - 1].proposedSpan ===
                attemptHistory[attemptHistory.length - 2].proposedSpan;
        if (sameAsLastRound) break;
    }

    const candidateFull = lastPatchRes?.updatedFullProse || beforeProse;
    return {
        status: candidateFull.trim() === beforeProse.trim() ? 'NO_OP_CLEAN' : 'ROLLED_BACK',
        attemptsUsed: attemptHistory.length,
        attemptHistory,
        beforeProse,
        afterProse: beforeProse,
        beforeSpan: lastPatchRes?.beforeSpan || tx.verbatimOriginal,
        afterSpan: lastPatchRes?.afterSpan || tx.verbatimOriginal,
        gateResults: lastGates,
        reason:
            attemptHistory[attemptHistory.length - 1]?.feedback?.diagnostic ||
            'Failed verification gates'
    };
}

/** Copies an outcome onto the stored transaction so the Editorial view can show it. */
export function recordOutcome(
    tx: ExtendedEditPlanTransaction,
    outcome: HarnessTransactionOutcome,
    proseKey: string
): void {
    tx.status = outcome.status;
    tx.attempts_used = outcome.attemptsUsed;
    tx.attemptHistory = outcome.attemptHistory;
    tx.proseKey = proseKey;
    tx.beforeProse = outcome.beforeProse;
    tx.afterProse = outcome.afterProse;
    tx.beforeSpan = outcome.beforeSpan;
    tx.afterSpan = outcome.afterSpan;
    tx.gateResults = outcome.gateResults;
    if (outcome.reason) tx.skipReason = outcome.reason;
    else delete tx.skipReason;
}

/** Writes patched prose into a prose map, keeping the entry's other fields. */
export function writePatchedProse(
    proseMap: Record<string, unknown>,
    proseKey: string,
    text: string,
    transactionId: string
): void {
    proseMap[proseKey] = {
        ...asRecord(proseMap[proseKey]),
        final: text,
        draft: text,
        editorial_harness_patched: true,
        last_patch_tx: transactionId
    };
}

/**
 * The snapshot "Revert all" restores. A scene keeps its old entry only while harness edits from an
 * earlier run are still live in it; every other scene is snapshotted as it is now. Before, the
 * first run's snapshot was kept forever, so "Revert all" could restore a months-old version of a
 * scene the author had rewritten by hand, and scenes written later had no entry at all.
 */
export function buildPreRunProseSnapshot(
    existingSnapshot: unknown,
    touchedProseKeys: readonly string[],
    currentProse: unknown
): Record<string, unknown> {
    const previous = asRecord(existingSnapshot);
    const snapshot = JSON.parse(JSON.stringify(currentProse || {})) as Record<string, unknown>;
    for (const key of touchedProseKeys) {
        if (key in previous) snapshot[key] = previous[key];
    }
    return snapshot;
}
