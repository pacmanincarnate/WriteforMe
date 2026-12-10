/**
 * @module pipeline/editorialHarnessRunner
 * Runs the 5-Phase Autonomous Editorial Harness across one scene or the full
 * manuscript: preamble, analysis phases (delegated), 3-Wave surgical execution,
 * conflict-aware merge back, and the final state summary.
 */

import {
    compileNarrativeStateGraph,
    getDraftedStoryScenesList,
    runFullManuscriptNlpTelemetry,
    type EditorialStoryInput
} from '@/domain/editorial';
import { normalizeIntentionalOverrides } from '@/domain/story';
import { extractProseEntryText as proseEntryText } from '@/utils';
import { storyStore } from '@/services/storage';
import {
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { markRestorePoint } from './restorePoint';
import {
    HARNESS_MAX_ATTEMPTS,
    type EditorialHarnessState,
    type ExtendedEditPlanTransaction,
    type RunEditorialHarnessOptions
} from './editorialHarnessTypes';
import { runEditorialAnalysisPhases } from './editorialAnalysisPhases';
import {
    buildPreRunProseSnapshot,
    recordOutcome,
    runHarnessTransaction,
    writePatchedProse
} from './editorialTransactionRunner';

/** Runs the 5-Phase Autonomous Editorial Harness across one scene or the full manuscript. */
export async function runAutonomousEditorialHarness(
    ctx: PipelineRuntimeContext,
    {
        mode = 'full_pipeline',
        scopeSceneId = ctx.getEditorialScopeSceneId?.() || 'ALL',
        useLLM = ctx.getEditorialUseDeepLLM?.() ?? true,
        storyOverride = null,
        isAutopilot = false
    }: RunEditorialHarnessOptions = {}
): Promise<EditorialHarnessState | null> {
    const baseStory = storyOverride || ctx.getStory();
    const allDrafted = getDraftedStoryScenesList(baseStory as unknown as EditorialStoryInput);
    if (allDrafted.length === 0) {
        ctx.showToast(
            'Write at least one scene before running the Autonomous Editorial Harness.',
            'warning',
            { goTo: 'writer' }
        );
        return null;
    }

    await markRestorePoint(ctx, 'Before the editorial pass', baseStory);
    ctx.setIsRunningEditorialHarness?.(true);
    ctx.setLoading(true);
    ctx.setCurrentPipelineStep?.(21);
    ctx.setEditorialHarnessProgress?.(5);

    const existingHarness = asRecord(baseStory.editorial_harness);
    const runLogs = [
        ...(Array.isArray(existingHarness.logs)
            ? (existingHarness.logs as EditorialHarnessState['logs'])
            : [])
    ];
    const appendHarnessLog = (phase: string, message: string, status = 'info'): void => {
        runLogs.push({
            id: `hlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            timestamp: new Date().toLocaleTimeString(),
            phase,
            message,
            status
        });
        console.log(`[EditorialHarness][${phase}] ${message}`);
    };

    const bannedPhrases = ctx.getBannedPhrases();
    const slopConfig = ctx.getSlopConfig();

    try {
        const workingStory = JSON.parse(JSON.stringify(baseStory)) as PipelineStory;
        const workingHarness = asRecord(workingStory.editorial_harness);
        const callAIIfEnabled = useLLM ? ctx.callAI : null;

        const analysis = await runEditorialAnalysisPhases({
            ctx,
            workingStory,
            allDrafted,
            scopeSceneId,
            useLLM,
            bannedPhrases,
            slopConfig,
            workingHarness,
            appendHarnessLog,
            mode
        });
        const { constitution, voiceDna, layer0Map, dossiers, tribunalResult, editPlan } = analysis;
        let fullTelemetry = analysis.fullTelemetry;
        let nsg = analysis.nsg;

        const previouslyTouched = Array.isArray(workingHarness.touchedProseKeys)
            ? (workingHarness.touchedProseKeys as string[])
            : [];
        const preRunProseSnapshot = buildPreRunProseSnapshot(
            workingHarness.preRunProseSnapshot,
            previouslyTouched,
            workingStory.prose
        );
        // Prose as it was when this run started. Commits are merged back only into scenes that
        // still match it, so an author's edit made while the harness ran is never overwritten.
        const runStartProse = JSON.parse(JSON.stringify(baseStory.prose || {})) as Record<
            string,
            unknown
        >;
        // Which scenes this run changed, and which transactions did it.
        const committedThisRun = new Map<string, ExtendedEditPlanTransaction[]>();

        if (
            (mode === 'full_pipeline' || mode === 'execute_plan') &&
            editPlan &&
            Array.isArray(editPlan.waves)
        ) {
            ctx.setEditorialHarnessPhase?.(
                'Phase 4 & 5: Executing 3-Wave Surgical Patches & 4-Gate Literary CI/CD Suite...'
            );
            ctx.setLoadingStep('Editorial Harness Phases 4–5: 3-Wave Patches & 4-Gate CI/CD...');
            ctx.setEditorialHarnessProgress?.(85);

            for (const wave of editPlan.waves) {
                for (let tIdx = 0; tIdx < (wave.transactions || []).length; tIdx++) {
                    const tx = wave.transactions[tIdx] as ExtendedEditPlanTransaction;
                    if (tx.status === 'COMMITTED') continue;
                    if (
                        scopeSceneId &&
                        scopeSceneId !== 'ALL' &&
                        tx.sceneId !== scopeSceneId &&
                        tx.displayCoord !== scopeSceneId
                    ) {
                        continue;
                    }

                    const currentSceneList = getDraftedStoryScenesList(
                        workingStory as unknown as EditorialStoryInput
                    );
                    const sceneItem = currentSceneList.find(
                        (s) =>
                            s.sceneId === tx.sceneId ||
                            s.proseKey === tx.sceneId ||
                            s.displayCoord === tx.displayCoord
                    );
                    if (!sceneItem) continue;

                    ctx.setActivePipelineWork?.({
                        mode: 'novel',
                        phase: 5,
                        elementType: 'editorial',
                        startedAt: Date.now(),
                        sceneLabel: sceneItem.displayCoord,
                        title: sceneItem.title || sceneItem.displayCoord,
                        subStep: 'Phases 4–5: Surgical Patch & 4-Gate CI/CD'
                    });

                    const outcome = await runHarnessTransaction({
                        tx,
                        wave,
                        sceneItem,
                        story: workingStory as unknown as EditorialStoryInput,
                        voiceDna,
                        constitution,
                        nsg,
                        callAI: callAIIfEnabled,
                        useLLM,
                        bannedPhrases,
                        slopConfig,
                        label: `Editorial Harness ${wave.name || wave.waveId}`
                    });
                    recordOutcome(tx, outcome, sceneItem.proseKey);

                    if (outcome.status === 'COMMITTED') {
                        const workingProseMap = asRecord(workingStory.prose);
                        writePatchedProse(
                            workingProseMap,
                            sceneItem.proseKey,
                            outcome.afterProse,
                            tx.transactionId
                        );
                        workingStory.prose = workingProseMap;
                        committedThisRun.set(sceneItem.proseKey, [
                            ...(committedThisRun.get(sceneItem.proseKey) || []),
                            tx
                        ]);
                        if (fullTelemetry && outcome.postTelemetry) {
                            fullTelemetry.sceneTelemetryMap[sceneItem.sceneId] =
                                outcome.postTelemetry;
                        }
                        appendHarnessLog(
                            `${wave.waveId} CI/CD`,
                            `COMMITTED [${tx.transactionId}] (${wave.specialistAgent}) on ${tx.sceneId}: All 4 Literary CI/CD Gates PASSED on round ${outcome.attemptsUsed}/${HARNESS_MAX_ATTEMPTS}${outcome.attemptsUsed > 1 ? ' (Feedback loop resolved prior failures)' : ''}.`,
                            'success'
                        );
                    } else if (outcome.status === 'SKIPPED_STALE') {
                        appendHarnessLog(
                            `${wave.waveId} CI/CD`,
                            `SKIPPED [${tx.transactionId}] on ${tx.sceneId}: ${outcome.reason} Run the review again to plan against the current text.`,
                            'warning'
                        );
                    } else {
                        outcome.attemptHistory.forEach((h) =>
                            appendHarnessLog(
                                `${wave.waveId} CI/CD`,
                                `Round ${h.attempt}/${HARNESS_MAX_ATTEMPTS} REJECTED for [${tx.transactionId}] (${h.feedback.diagnostic}).`,
                                'warning'
                            )
                        );
                        if (outcome.status === 'ROLLED_BACK') {
                            appendHarnessLog(
                                `${wave.waveId} CI/CD`,
                                `ROLLED BACK [${tx.transactionId}] on ${tx.sceneId}: Worktree discarded after ${outcome.attemptsUsed} feedback round(s) (${outcome.reason}) to protect manuscript integrity.`,
                                'warning'
                            );
                        }
                    }
                }
            }

            fullTelemetry = runFullManuscriptNlpTelemetry(
                workingStory as unknown as EditorialStoryInput,
                bannedPhrases,
                slopConfig
            );
            nsg = compileNarrativeStateGraph(
                workingStory as unknown as EditorialStoryInput,
                fullTelemetry
            );
        }

        const postL0Values = Object.values(layer0Map);
        const postMeanDivergence =
            postL0Values.length > 0
                ? Number(
                      (
                          postL0Values.reduce(
                              (sum, r) => sum + (r.dTotal ?? 0),
                              0
                          ) / postL0Values.length
                      ).toFixed(3)
                  )
                : 0;

        // If the author opened another story while this ran, the results belong to the story the
        // run started on, not the one now open.
        const runStoryId = asString(baseStory.id);
        const liveStory = ctx.getStory();
        const switchedStory = Boolean(runStoryId) && asString(liveStory?.id) !== runStoryId;
        // A scene the author edited while the harness was running keeps the author's text. Its
        // edits are marked as conflicts instead of being counted as committed and then dropped.
        const liveProse = asRecord(switchedStory ? baseStory.prose : liveStory.prose);
        const conflictedKeys = new Set<string>();
        committedThisRun.forEach((txs, key) => {
            if (proseEntryText(liveProse[key]) === proseEntryText(runStartProse[key])) return;
            conflictedKeys.add(key);
            txs.forEach((tx) => {
                tx.status = 'SKIPPED_CONFLICT';
                tx.afterProse = tx.beforeProse;
                tx.skipReason = 'The scene was edited while the harness ran; your edit was kept.';
                appendHarnessLog(
                    'Merge',
                    `SKIPPED [${tx.transactionId}] on ${tx.sceneId}: the scene changed while the harness ran, so your version was kept.`,
                    'warning'
                );
            });
        });
        const mergedKeys = Array.from(committedThisRun.keys()).filter((k) => !conflictedKeys.has(k));

        const planTxs = (editPlan?.waves || []).flatMap(
            (w) => (w.transactions || []) as ExtendedEditPlanTransaction[]
        );
        const countStatus = (...statuses: string[]): number =>
            planTxs.filter((tx) => statuses.includes(String(tx.status))).length;
        const touchedProseKeys = Array.from(new Set([...previouslyTouched, ...mergedKeys]));

        const harnessState: EditorialHarnessState = {
            lastRunAt: new Date().toISOString(),
            mode,
            scopeSceneId,
            autopilotCompleted: isAutopilot ? true : Boolean(workingHarness.autopilotCompleted),
            customConstitutionOverrides: normalizeIntentionalOverrides(
                constitution?.intentionalOverrides
            ),
            constitution: constitution
                ? {
                      ...constitution,
                      intentionalOverrides: normalizeIntentionalOverrides(
                          constitution.intentionalOverrides
                      )
                  }
                : null,
            voiceDna,
            nsg,
            fullTelemetry,
            layer0Map,
            dossiers,
            tribunalResult,
            editPlan,
            preRunProseSnapshot,
            touchedProseKeys,
            summary: {
                scenesEvaluated: Object.keys(layer0Map).length,
                meanDivergence: postMeanDivergence,
                dossiersCompiled: dossiers.length,
                verifiedTicketsCount: tribunalResult?.verifiedTickets?.length || 0,
                dismissedTicketsCount: Math.max(
                    0,
                    (tribunalResult?.tribunalCases?.length || 0) -
                        (tribunalResult?.verifiedTickets?.length || 0)
                ),
                totalTransactions: editPlan?.allTransactions?.length || 0,
                // Counted from the plan, so "Execute plan" after a review reports the whole plan
                // rather than only what this click changed.
                committedTransactions: countStatus('COMMITTED'),
                rolledBackTransactions: countStatus('ROLLED_BACK'),
                skippedTransactions: countStatus('SKIPPED_STALE', 'SKIPPED_CONFLICT')
            },
            logs: runLogs.slice(-100)
        };
        const committedNow = Array.from(committedThisRun.entries())
            .filter(([key]) => !conflictedKeys.has(key))
            .reduce((n, [, txs]) => n + txs.length, 0);

        const mergeInto = (prev: PipelineStory): PipelineStory => {
            const prevProseMap = asRecord(prev.prose);
            const mergedProse: Record<string, unknown> = { ...prevProseMap };
            const workingProseMap = asRecord(workingStory.prose);
            mergedKeys.forEach((sKey) => {
                // Same guard as above, re-checked against the state the update actually sees.
                if (proseEntryText(prevProseMap[sKey]) !== proseEntryText(runStartProse[sKey])) return;
                mergedProse[sKey] = {
                    ...asRecord(prevProseMap[sKey]),
                    ...asRecord(workingProseMap[sKey])
                };
            });
            return {
                ...prev,
                prose: mergedProse,
                editorial_harness: harnessState
            };
        };
        const finalHarnessStory = switchedStory
            ? mergeInto(baseStory)
            : ctx.setStory((prev) =>
                  runStoryId && asString(prev?.id) !== runStoryId ? prev : mergeInto(prev)
              );
        const savedId = asString(finalHarnessStory?.id);
        if (savedId) {
            await storyStore.saveStory(savedId, finalHarnessStory);
        }

        ctx.setEditorialHarnessProgress?.(100);
        ctx.setEditorialHarnessPhase?.('Complete: 5-Phase Autonomous Editorial Harness Finished.');

        const toastSummary =
            mode === 'review_only'
                ? `Editorial Review complete! ${harnessState.summary.verifiedTicketsCount} verified tickets queued across 3 waves.`
                : `Editorial Harness complete! ${committedNow} surgical revision(s) passed all 4 CI/CD gates.${harnessState.summary.skippedTransactions ? ` ${harnessState.summary.skippedTransactions} skipped because their text had changed.` : ''}`;
        ctx.showToast(toastSummary, 'success');
        return harnessState;
    } catch (err) {
        const msg = extractErrorMessage(err);
        console.error('[runAutonomousEditorialHarness] Error:', err);
        appendHarnessLog('Error', `Editorial Harness failed: ${msg}`, 'error');
        ctx.showToast(`Editorial Harness error: ${msg}`, 'error');
        return null;
    } finally {
        ctx.setIsRunningEditorialHarness?.(false);
        if (!isAutopilot) {
            ctx.setLoading(false);
            ctx.setLoadingStep('');
        }
    }
}
