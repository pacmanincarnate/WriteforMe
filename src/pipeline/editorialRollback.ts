/**
 * @module pipeline/editorialRollback
 * Single-transaction execution and surgical/full rollback for the Autonomous
 * Editorial Harness: undo spans, telemetry refresh, summary recount, and the
 * three user-facing transaction actions.
 */

import {
    compileNarrativeStateGraph,
    getDraftedStoryScenesList,
    runFullManuscriptNlpTelemetry,
    type AestheticConstitution,
    type AuthorVoiceDNA,
    type CompiledThreeWaveEditPlan,
    type DraftedStorySceneItem,
    type EditorialStoryInput,
    type NarrativeStateGraph
} from '@/domain/editorial';
import { locateNeedle } from '@/domain/editing';
import { extractProseEntryText as proseEntryText } from '@/utils';
import { storyStore } from '@/services/storage';
import {
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { HARNESS_MAX_ATTEMPTS, type ExtendedEditPlanTransaction } from './editorialHarnessTypes';
import { recordOutcome, runHarnessTransaction, writePatchedProse } from './editorialTransactionRunner';

/** Finds a transaction in a plan by id (either spelling of the id field). */
function findPlanTransaction(
    editPlan: CompiledThreeWaveEditPlan | undefined,
    transactionId: string
): { tx: ExtendedEditPlanTransaction; wave: CompiledThreeWaveEditPlan['waves'][number] } | null {
    for (const w of editPlan?.waves || []) {
        const found = (w.transactions || []).find(
            (t) =>
                ((t as ExtendedEditPlanTransaction).transactionId ||
                    (t as ExtendedEditPlanTransaction).transaction_id) === transactionId
        ) as ExtendedEditPlanTransaction | undefined;
        if (found) return { tx: found, wave: w };
    }
    return null;
}

/**
 * Undoes one committed edit in `text`. Works when the scene is exactly as the edit left it, or when
 * the edit's replacement text appears exactly once (so other edits to the scene survive). Returns
 * null when neither holds: restoring the whole-scene snapshot then would silently throw away every
 * later change to the scene, which the old revert did.
 */
export function undoCommittedSpan(
    text: string,
    tx: Pick<ExtendedEditPlanTransaction, 'beforeProse' | 'afterProse' | 'beforeSpan' | 'afterSpan'>
): string | null {
    if (tx.afterProse && tx.beforeProse !== undefined && text.trim() === tx.afterProse.trim()) {
        return tx.beforeProse;
    }
    const after = tx.afterSpan || '';
    if (!after.trim() || tx.beforeSpan === undefined) return null;
    const match = locateNeedle(text, after, true);
    if (!match) return null;
    const again = locateNeedle(text.slice(match.end), after, true);
    if (again) return null; // ambiguous: the replacement text occurs more than once
    return text.slice(0, match.start) + tx.beforeSpan + text.slice(match.end);
}

/** Recomputes telemetry and the narrative graph after prose changed outside a full run. */
function refreshHarnessAnalysis(
    ctx: PipelineRuntimeContext,
    harness: Record<string, unknown>,
    workingStory: PipelineStory
): void {
    const updatedTelemetry = runFullManuscriptNlpTelemetry(
        workingStory as unknown as EditorialStoryInput,
        ctx.getBannedPhrases(),
        ctx.getSlopConfig()
    );
    harness.fullTelemetry = updatedTelemetry;
    harness.nsg = compileNarrativeStateGraph(
        workingStory as unknown as EditorialStoryInput,
        updatedTelemetry
    );
}

/** Recounts the plan's committed / rolled back / skipped totals into the stored summary. */
function recountSummary(harness: Record<string, unknown>): void {
    const plan = harness.editPlan as CompiledThreeWaveEditPlan | undefined;
    const txs = (plan?.waves || []).flatMap((w) => (w.transactions || []) as ExtendedEditPlanTransaction[]);
    const count = (...statuses: string[]): number =>
        txs.filter((tx) => statuses.includes(String(tx.status))).length;
    harness.summary = {
        ...asRecord(harness.summary),
        committedTransactions: count('COMMITTED'),
        rolledBackTransactions: count('ROLLED_BACK'),
        skippedTransactions: count('SKIPPED_STALE', 'SKIPPED_CONFLICT')
    };
}

/** Executes a single pending transaction from the compiled 3-Wave Edit Plan via 4-Gate CI/CD. */
export async function executeSingleHarnessTransaction(
    ctx: PipelineRuntimeContext,
    transactionId: string
): Promise<void> {
    const story = ctx.getStory();
    const currentHarness = asOptionalRecord(story.editorial_harness);
    if (!currentHarness || !currentHarness.editPlan) return;

    ctx.setIsRunningEditorialHarness?.(true);
    ctx.setEditorialHarnessPhase?.(
        `Executing transaction ${transactionId} through 4-Gate CI/CD...`
    );

    const useLLM = ctx.getEditorialUseDeepLLM?.() ?? true;

    try {
        const workingStory = JSON.parse(JSON.stringify(story)) as PipelineStory;
        const harness = asRecord(workingStory.editorial_harness);
        const editPlan = harness.editPlan as CompiledThreeWaveEditPlan;
        const found = findPlanTransaction(editPlan, transactionId);
        if (!found) {
            ctx.showToast(`Transaction ${transactionId} not found.`, 'warning');
            return;
        }
        const { tx: targetTx, wave: targetWave } = found;

        const findScene = (s: PipelineStory): DraftedStorySceneItem | undefined =>
            getDraftedStoryScenesList(s as unknown as EditorialStoryInput).find(
                (sc) => sc.sceneId === targetTx.sceneId || sc.proseKey === targetTx.proseKey
            );
        const liveScene = findScene(workingStory);
        if (!liveScene) {
            ctx.showToast(`Target scene ${targetTx.sceneId} has no drafted prose.`, 'warning');
            return;
        }
        const sKey = liveScene.proseKey;
        const liveText = liveScene.proseText;

        // "Re-Run Patch" on a committed edit tries again from the text before that edit. The old
        // code searched the already-edited scene for the original span, found nothing, and then
        // replaced the whole paragraph.
        const previousTx = targetTx.status === 'COMMITTED'
            ? (JSON.parse(JSON.stringify(targetTx)) as ExtendedEditPlanTransaction)
            : null;
        let evalStory = workingStory;
        let sceneItem = liveScene;
        if (previousTx) {
            const restored = undoCommittedSpan(liveText, targetTx);
            if (restored === null) {
                ctx.showToast(
                    `Transaction ${transactionId} can't be re-run: its scene has changed since the edit. Run the review again to plan against the current text.`,
                    'warning'
                );
                return;
            }
            evalStory = JSON.parse(JSON.stringify(workingStory)) as PipelineStory;
            const evalProse = asRecord(evalStory.prose);
            evalProse[sKey] = { ...asRecord(evalProse[sKey]), final: restored, draft: restored };
            evalStory.prose = evalProse;
            sceneItem = findScene(evalStory) || liveScene;
        }

        const outcome = await runHarnessTransaction({
            tx: targetTx,
            wave: targetWave,
            sceneItem,
            story: evalStory as unknown as EditorialStoryInput,
            voiceDna: harness.voiceDna as AuthorVoiceDNA | undefined,
            constitution: harness.constitution as AestheticConstitution | undefined,
            nsg: harness.nsg as NarrativeStateGraph | undefined,
            callAI: useLLM ? ctx.callAI : null,
            useLLM,
            bannedPhrases: ctx.getBannedPhrases(),
            slopConfig: ctx.getSlopConfig(),
            label: 'Editorial Harness Single Tx'
        });

        let proseChanged = false;
        if (outcome.status === 'COMMITTED') {
            recordOutcome(targetTx, outcome, sKey);
            const proseMap = asRecord(workingStory.prose);
            writePatchedProse(proseMap, sKey, outcome.afterProse, targetTx.transactionId);
            workingStory.prose = proseMap;
            proseChanged = true;

            const touched = Array.isArray(harness.touchedProseKeys)
                ? (harness.touchedProseKeys as string[])
                : [];
            if (!touched.includes(sKey)) {
                harness.preRunProseSnapshot = {
                    ...asRecord(harness.preRunProseSnapshot),
                    [sKey]: { ...asRecord(asRecord(story.prose)[sKey]), final: outcome.beforeProse, draft: outcome.beforeProse }
                };
                harness.touchedProseKeys = [...touched, sKey];
            }
            refreshHarnessAnalysis(ctx, harness, workingStory);
            ctx.showToast(
                `Transaction ${transactionId} PASSED all 4 CI/CD gates on round ${outcome.attemptsUsed}/${HARNESS_MAX_ATTEMPTS}!`,
                'success'
            );
        } else if (previousTx) {
            // The retry did not beat the gates; the edit that was already committed stays.
            Object.keys(targetTx).forEach((k) => delete (targetTx as Record<string, unknown>)[k]);
            Object.assign(targetTx, previousTx);
            ctx.showToast(
                `The re-run of ${transactionId} did not pass the gates (${outcome.reason}). The earlier committed edit was kept.`,
                'warning'
            );
        } else {
            recordOutcome(targetTx, outcome, sKey);
            ctx.showToast(
                outcome.status === 'SKIPPED_STALE'
                    ? `Transaction ${transactionId} was skipped: ${outcome.reason}`
                    : outcome.status === 'NO_OP_CLEAN'
                      ? `Transaction ${transactionId} produced no change.`
                      : `Transaction ${transactionId} was rolled back after ${outcome.attemptsUsed} feedback round(s) (${outcome.reason}).`,
                'warning'
            );
        }
        recountSummary(harness);

        const storyId = asString(story.id);
        let conflicted = false;
        const finalTxStory = ctx.setStory((prev) => {
            if (storyId && asString(prev?.id) !== storyId) return prev;
            const prevProseMap = asRecord(prev.prose);
            const nextProse = { ...prevProseMap };
            if (proseChanged) {
                if (proseEntryText(prevProseMap[sKey]) === liveText) {
                    nextProse[sKey] = {
                        ...asRecord(prevProseMap[sKey]),
                        ...asRecord(asRecord(workingStory.prose)[sKey])
                    };
                } else {
                    conflicted = true;
                }
            }
            return { ...prev, prose: nextProse, editorial_harness: harness };
        });
        if (conflicted) {
            ctx.showToast(
                `The scene changed while ${transactionId} ran, so your version was kept and the edit was not applied.`,
                'warning'
            );
        }
        const savedId = asString(finalTxStory?.id);
        if (savedId && savedId === storyId) {
            await storyStore.saveStory(savedId, finalTxStory);
        }
    } catch (err) {
        console.error('[executeSingleHarnessTransaction] Error:', err);
        ctx.showToast(`Failed to execute transaction: ${extractErrorMessage(err)}`, 'error');
    } finally {
        ctx.setIsRunningEditorialHarness?.(false);
        ctx.setEditorialHarnessPhase?.('');
    }
}

/** Reverts a single committed Editorial Harness transaction, leaving the rest of the scene alone. */
export async function revertHarnessTransaction(
    ctx: PipelineRuntimeContext,
    transactionId: string
): Promise<void> {
    const story = ctx.getStory();
    if (!asOptionalRecord(story.editorial_harness)?.editPlan) return;

    const workingStory = JSON.parse(JSON.stringify(story)) as PipelineStory;
    const harness = asRecord(workingStory.editorial_harness);
    const found = findPlanTransaction(harness.editPlan as CompiledThreeWaveEditPlan, transactionId);
    if (!found) {
        ctx.showToast('Transaction not found.', 'warning');
        return;
    }
    const targetTx = found.tx;

    const sKey = targetTx.proseKey || targetTx.sceneKey;
    const proseMap = asRecord(workingStory.prose);
    if (!sKey || !proseMap[sKey]) {
        ctx.showToast('Target scene prose not found.', 'warning');
        return;
    }

    const currentEntry = proseMap[sKey];
    const revertedProse = undoCommittedSpan(proseEntryText(currentEntry), targetTx);
    if (revertedProse === null) {
        ctx.showToast(
            `Can't revert ${transactionId} safely: the scene has changed since the edit and its text can't be found exactly once. Your current text was left as it is.`,
            'warning'
        );
        return;
    }

    proseMap[sKey] = {
        ...asRecord(currentEntry),
        final: revertedProse,
        draft: revertedProse
    };
    workingStory.prose = proseMap;
    targetTx.status = 'REVERTED';
    recountSummary(harness);
    refreshHarnessAnalysis(ctx, harness, workingStory);

    ctx.setStory(workingStory);
    const savedId = asString(workingStory.id);
    if (savedId) {
        await storyStore.saveStory(savedId, workingStory);
    }
    ctx.showToast(`Reverted transaction ${transactionId}; the rest of the scene was kept.`, 'info');
}

/**
 * Restores every scene the harness edited to its pre-harness text and marks committed
 * transactions reverted. Scenes the harness never touched, including ones written after it ran,
 * are left alone; the old version replaced the whole prose map and deleted those.
 */
export async function revertAllHarnessTransactions(
    ctx: PipelineRuntimeContext
): Promise<void> {
    const story = ctx.getStory();
    const storedHarness = asOptionalRecord(story.editorial_harness);
    const snapshot = asOptionalRecord(storedHarness?.preRunProseSnapshot);
    if (!snapshot) {
        ctx.showToast('No pre-run manuscript snapshot found to restore.', 'warning');
        return;
    }

    const workingStory = JSON.parse(JSON.stringify(story)) as PipelineStory;
    const harness = asRecord(workingStory.editorial_harness);
    const editPlan = harness.editPlan as CompiledThreeWaveEditPlan | undefined;
    const planTxs = (editPlan?.waves || []).flatMap(
        (w) => (w.transactions || []) as ExtendedEditPlanTransaction[]
    );
    // Stories saved before touchedProseKeys existed also count scenes the plan edited (committed
    // or individually reverted since) and scenes whose prose carries the harness's patch flag.
    const touched = new Set<string>(
        Array.isArray(harness.touchedProseKeys) ? (harness.touchedProseKeys as string[]) : []
    );
    planTxs.forEach((tx) => {
        if ((tx.status === 'COMMITTED' || tx.status === 'REVERTED') && tx.proseKey) {
            touched.add(tx.proseKey);
        }
    });
    const proseMap = asRecord(workingStory.prose);
    Object.entries(proseMap).forEach(([key, entry]) => {
        if (asOptionalRecord(entry)?.editorial_harness_patched) touched.add(key);
    });

    let restored = 0;
    touched.forEach((key) => {
        if (!(key in snapshot)) return;
        proseMap[key] = JSON.parse(JSON.stringify(snapshot[key]));
        restored++;
    });
    workingStory.prose = proseMap;
    planTxs.forEach((tx) => {
        if (tx.status === 'COMMITTED') tx.status = 'REVERTED';
    });
    harness.touchedProseKeys = [];
    recountSummary(harness);
    refreshHarnessAnalysis(ctx, harness, workingStory);

    ctx.setStory(workingStory);
    const savedId = asString(workingStory.id);
    if (savedId) {
        await storyStore.saveStory(savedId, workingStory);
    }
    ctx.showToast(
        `Restored ${restored} scene(s) to their pre-harness text. Other scenes were left as they are.`,
        'info'
    );
}
