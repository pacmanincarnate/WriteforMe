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
    undoCommittedSpan,
    undoEdits,
    whyDropped,
    type AestheticConstitution,
    type AuthorVoiceDNA,
    type CompiledThreeWaveEditPlan,
    type DraftedStorySceneItem,
    type EditorialStoryInput,
    type NarrativeStateGraph
} from '@/domain/editorial';
import { extractProseEntryText as proseEntryText } from '@/utils';
import { storyStore } from '@/services/storage';
import {
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { type ExtendedEditPlanTransaction } from './editorialHarnessTypes';
import { recordOutcome, runHarnessTransaction, writePatchedProse } from './editorialTransactionRunner';
import { markRestorePoint } from './restorePoint';
import { reportStepFailure } from './stepNotices';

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
        skippedTransactions: count('SKIPPED_STALE', 'SKIPPED_CONFLICT', 'SKIPPED_RULE')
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
    ctx.setLoading(true);
    ctx.setLoadingStep('Making the edit');

    const useLLM = ctx.getEditorialUseDeepLLM?.() ?? true;

    try {
        const workingStory = JSON.parse(JSON.stringify(story)) as PipelineStory;
        const harness = asRecord(workingStory.editorial_harness);
        const editPlan = harness.editPlan as CompiledThreeWaveEditPlan;
        const found = findPlanTransaction(editPlan, transactionId);
        if (!found) {
            ctx.showToast('That passage is gone. Run the review again.', 'warning');
            return;
        }
        const { tx: targetTx, wave: targetWave } = found;

        const findScene = (s: PipelineStory): DraftedStorySceneItem | undefined =>
            getDraftedStoryScenesList(s as unknown as EditorialStoryInput).find(
                (sc) => sc.sceneId === targetTx.sceneId || sc.proseKey === targetTx.proseKey
            );
        const liveScene = findScene(workingStory);
        if (!liveScene) {
            ctx.showToast('That scene has no text any more', 'warning');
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
                ctx.showToast('The scene has changed since this edit. Run the review again.', 'warning');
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
            writePatchedProse(proseMap, sKey, outcome.afterProse);
            workingStory.prose = proseMap;
            proseChanged = true;
            refreshHarnessAnalysis(ctx, harness, workingStory);
        } else if (previousTx) {
            // The retry did not beat the gates; the edit that was already committed stays.
            Object.keys(targetTx).forEach((k) => delete (targetTx as Record<string, unknown>)[k]);
            Object.assign(targetTx, previousTx);
            ctx.showToast('No better edit was found, so the one you have stays', 'info');
        } else {
            recordOutcome(targetTx, outcome, sKey);
            ctx.showToast(`Not edited. ${whyDropped(targetTx)}`, 'warning');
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
                    targetTx.status = 'SKIPPED_CONFLICT';
                }
            }
            return { ...prev, prose: nextProse, editorial_harness: harness };
        });
        if (conflicted) {
            ctx.showToast('You changed the scene while this ran, so your version was kept', 'warning');
        }
        const savedId = asString(finalTxStory?.id);
        if (savedId && savedId === storyId) {
            await storyStore.saveStory(savedId, finalTxStory);
        }
    } catch (err) {
        reportStepFailure(ctx, 'Edit not made', err);
    } finally {
        ctx.setIsRunningEditorialHarness?.(false);
        ctx.setLoading(false);
        ctx.setLoadingStep('');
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
        ctx.showToast('That edit is gone', 'warning');
        return;
    }
    const targetTx = found.tx;

    const sKey = targetTx.proseKey || targetTx.sceneKey;
    const proseMap = asRecord(workingStory.prose);
    if (!sKey || !proseMap[sKey]) {
        ctx.showToast('That scene has no text any more', 'warning');
        return;
    }

    const currentEntry = proseMap[sKey];
    const revertedProse = undoCommittedSpan(proseEntryText(currentEntry), targetTx);
    if (revertedProse === null) {
        ctx.showToast('The edited passage has changed since, so it was left as it is', 'warning');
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
}

/**
 * Takes back every edit that is still in the text, one by one, so what the author changed since
 * stays. An edit whose passage has changed is left where it is, and the message says so.
 */
export async function revertAllHarnessTransactions(ctx: PipelineRuntimeContext): Promise<void> {
    await markRestorePoint(ctx, 'Before undoing the polish edits', ctx.getStory());

    const workingStory = JSON.parse(JSON.stringify(ctx.getStory())) as PipelineStory;
    const harness = asRecord(workingStory.editorial_harness);
    const editPlan = harness.editPlan as CompiledThreeWaveEditPlan | undefined;
    const edits = (editPlan?.waves || [])
        .flatMap((wave) => (wave.transactions || []) as ExtendedEditPlanTransaction[])
        .filter((tx) => tx.status === 'COMMITTED');
    const proseMap = asRecord(workingStory.prose);
    let undone = 0;
    new Set(edits.map((tx) => tx.proseKey || '')).forEach((key) => {
        if (!proseMap[key]) return;
        const result = undoEdits(
            proseEntryText(proseMap[key]),
            edits.filter((tx) => tx.proseKey === key)
        );
        if (result.undone.length === 0) return;
        writePatchedProse(proseMap, key, result.text);
        result.undone.forEach((tx) => {
            tx.status = 'REVERTED';
        });
        undone += result.undone.length;
    });
    const stuck = edits.length - undone;
    if (undone > 0) {
        workingStory.prose = proseMap;
        recountSummary(harness);
        refreshHarnessAnalysis(ctx, harness, workingStory);
        ctx.setStory(workingStory);
        const savedId = asString(workingStory.id);
        if (savedId) await storyStore.saveStory(savedId, workingStory);
    }
    const said = `${undone || 'No'} ${undone === 1 ? 'edit' : 'edits'} undone.`;
    ctx.showToast(
        stuck ? `${said} ${stuck} stayed, because the text there has changed since.` : said,
        stuck ? 'warning' : 'info'
    );
}
