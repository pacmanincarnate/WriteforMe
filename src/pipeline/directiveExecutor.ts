/**
 * @module pipeline/directiveExecutor
 * Directive Agent Plan Executor (Tier 6.2):
 * Atomically executes structured directive actions across story metadata, cast/arcs/relationships,
 * threads, secrets, world lore, continuity facts, GESM propositions/beliefs, acts, sequences,
 * scene blueprints, surgical/line/rewrite prose edits, scene-to-prose cascade, and post-run
 * verification + cross-scene consistency audits.
 */

import { type AppliedSurgicalEdit } from '@/domain/editing';
import { isActionBlockedByProtection, type DirectiveActionInput } from '@/domain/story';
import type { Story } from '@/types';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import {
    resolveDirectiveSceneIndex,
    type SceneLayoutMutation
} from './directiveSceneTarget';
import { markRestorePoint } from './restorePoint';
import {
    reviewDirectiveConsistency,
    verifyAndArchiveDirectiveScene,
    type DirectiveActionExecutionResult,
    type DirectiveLogFn
} from './directiveConsistencyReview';
import type { DirectiveActionHandlerResult, DirectiveActionParams } from './directiveExecutorTypes';
import { type DirectiveActionItem } from './directivePlanner';
import { runScale0EpistemicAction } from './directiveScale0Epistemic';
import { runScale0StoryAction } from './directiveScale0Story';
import { runScale0WorldAction } from './directiveScale0World';
import { runScale1And2StructureAction } from './directiveScale1And2Structure';
import { runScale3SceneEditAction } from './directiveScale3SceneEdit';
import { runScale3SceneLayoutAction } from './directiveScale3SceneLayout';
import { applySceneCascadeToProse, runScale4ProseAction } from './directiveScale4Prose';

const SCALE_HANDLERS: Array<(params: DirectiveActionParams) => Promise<DirectiveActionHandlerResult>> = [
    runScale0StoryAction,
    runScale0WorldAction,
    runScale1And2StructureAction,
    runScale3SceneEditAction,
    runScale3SceneLayoutAction,
    runScale4ProseAction,
    runScale0EpistemicAction
];

/** Executes a compiled list of Directive Agent actions sequentially with undo snapshot safety. */
export async function executeDirectivePlan(
    ctx: PipelineRuntimeContext,
    planActions: DirectiveActionItem[]
): Promise<void> {
    if (ctx.getIsPlanningDirective?.() || ctx.getIsExecutingDirective?.()) return;
    const initialStory = ctx.getStory();
    const snapshot = JSON.parse(JSON.stringify(initialStory)) as PipelineStory;
    await markRestorePoint(ctx, 'Before applying a directive plan', snapshot);

    try {
        ctx.setDirectiveUndoSnapshot?.(snapshot);
        ctx.setIsExecutingDirective?.(true);
        ctx.setDirectiveProgress?.(0);
        ctx.setDirectiveExecutionLogs?.([]);

        let currentStory = JSON.parse(JSON.stringify(snapshot)) as PipelineStory;
        const results: DirectiveActionExecutionResult[] = [];
        const touchedProseScenes = new Set<string>();
        let lastProseActions = new Map<string, number>();
        const seqLayoutMutations = new Map<number, SceneLayoutMutation[]>();

        // Keep prior edit undo targets attached to their scenes as later structural actions shift keys.
        const rekeyResultScenes = (mapKey: (key: string) => string | null): void => {
            results.forEach((result) => {
                if (result.proseSceneId) {
                    const mapped = mapKey(result.proseSceneId);
                    if (mapped === null) delete result.proseSceneId;
                    else result.proseSceneId = mapped;
                }
            });
            lastProseActions = new Map(
                [...lastProseActions]
                    .map(([key, idx]) => [mapKey(key), idx] as const)
                    .filter((entry): entry is [string, number] => entry[0] !== null)
            );
            touchedProseScenes.clear();
            lastProseActions.forEach((_idx, key) => touchedProseScenes.add(key));
        };

        ctx.setDirectivePlan?.((prev) =>
            prev
                ? {
                      ...prev,
                      consistencyReview: undefined,
                      actions: prev.actions.map((action) => ({ ...action, result: undefined }))
                  }
                : prev
        );

        const logMessage: DirectiveLogFn = (text, status = 'pending') => {
            ctx.setDirectiveExecutionLogs?.((prev) => {
                if (
                    prev.length > 0 &&
                    prev[prev.length - 1].status === 'running' &&
                    (status === 'success' || status === 'error')
                ) {
                    const next = [...prev];
                    next[next.length - 1] = {
                        ...next[next.length - 1],
                        status,
                        text: text || next[next.length - 1].text
                    };
                    return next;
                }
                return [...prev, { id: Date.now() + Math.random(), text, status }];
            });
        };

        const protectWrittenProse = ctx.getProtectWrittenProse?.() ?? true;
        const cascadeSceneChanges = ctx.getCascadeSceneChanges?.() ?? true;
        const verifyDirectiveEdits = ctx.getVerifyDirectiveEdits?.() ?? true;
        const directiveInput = ctx.getDirectiveInput?.() || '';
        const slopConfig = ctx.getSlopConfig();

        for (let i = 0; i < planActions.length; i++) {
            const action = planActions[i];
            const actionNum = i + 1;
            const totalActions = planActions.length;
            let resultMessage = '';
            let appliedEditsForAction: AppliedSurgicalEdit[] | undefined;
            let cascadeInstructions = '';
            let cascadeResult:
                | {
                      status: 'applied' | 'failed' | 'skipped';
                      message: string;
                      appliedEdits: AppliedSurgicalEdit[];
                  }
                | undefined;

            try {
                if (action.skipped === true) {
                    const message = 'Skipped by author before execution.';
                    results[i] = { status: 'skipped', message };
                    logMessage(
                        `[Action ${actionNum}/${totalActions}] Skipped by author: ${action.description || action.action_type}`,
                        'pending'
                    );
                    continue;
                }

                const blockedByProtection = isActionBlockedByProtection(
                    action as DirectiveActionInput,
                    currentStory as unknown as Partial<Story> & Record<string, unknown>,
                    protectWrittenProse
                );
                if (blockedByProtection && action.allow_protected !== true) {
                    const message = 'Protect Written Prose is enabled. Target is in a locked section.';
                    results[i] = { status: 'skipped', message };
                    logMessage(`[Action ${actionNum}/${totalActions}] Skipped: ${message}`, 'pending');
                    continue;
                }

                logMessage(
                    `[Action ${actionNum}/${totalActions}] Running: ${action.description}`,
                    'running'
                );

                const actIdx =
                    action.target_act_idx !== undefined && action.target_act_idx !== null
                        ? parseInt(String(action.target_act_idx), 10)
                        : 0;
                const rawSeqTarget = action.target_sequence_idx ?? action.target_seq_idx;
                const seqIdx =
                    rawSeqTarget !== undefined && rawSeqTarget !== null
                        ? parseInt(String(rawSeqTarget), 10)
                        : 0;
                const rawSceneIdx =
                    action.target_scene_idx !== null && action.target_scene_idx !== undefined
                        ? parseInt(String(action.target_scene_idx), 10)
                        : 0;
                const sceneKey = `${seqIdx}`;
                const details = asRecord(action.details);
                const liveSeqScenes = asArray<Record<string, unknown>>(
                    asRecord(currentStory.scenes)[sceneKey]
                );
                const sceneIdx = resolveDirectiveSceneIndex(
                    liveSeqScenes,
                    action as DirectiveActionItem & Record<string, unknown>,
                    details,
                    rawSceneIdx,
                    seqLayoutMutations.get(seqIdx) || []
                );
                const sId = `${seqIdx}-${sceneIdx}`;
                const proseEntry = asOptionalRecord(asRecord(currentStory.prose)[sId]);
                const proseBeforeAction = asString(proseEntry?.final);

                const handlerParams: DirectiveActionParams = {
                    ctx,
                    action,
                    actionNum,
                    totalActions,
                    currentStory,
                    actIdx,
                    seqIdx,
                    sceneIdx,
                    sceneKey,
                    sId,
                    details,
                    directiveInput,
                    slopConfig,
                    planActions,
                    actionIndex: i,
                    logMessage,
                    rekeyResultScenes
                };
                let outcome: DirectiveActionHandlerResult | null = null;
                for (const runScale of SCALE_HANDLERS) {
                    const res = await runScale(handlerParams);
                    if (res.handled) {
                        outcome = res;
                        break;
                    }
                }
                if (!outcome) {
                    throw new Error(`Unsupported directive action: ${action.action_type}`);
                }
                currentStory = outcome.story;
                resultMessage = outcome.resultMessage || '';
                appliedEditsForAction = outcome.appliedEditsForAction;
                cascadeInstructions = outcome.cascadeInstructions || '';

                if (
                    action.action_type === 'ADD_SCENE' ||
                    action.action_type === 'DELETE_SCENE' ||
                    action.action_type === 'MOVE_SCENE'
                ) {
                    const list = seqLayoutMutations.get(seqIdx) || [];
                    list.push({
                        type:
                            action.action_type === 'ADD_SCENE'
                                ? 'add'
                                : action.action_type === 'DELETE_SCENE'
                                  ? 'delete'
                                  : 'move',
                        at: sceneIdx
                    });
                    seqLayoutMutations.set(seqIdx, list);
                }

                // Clear stale flag if prose actions completed directly on sId
                const postProseMap = asRecord(currentStory.prose);
                const postProseEntry = asOptionalRecord(postProseMap[sId]);
                if (
                    ['SURGICAL_PATCH_PROSE', 'LINE_EDIT_PROSE', 'REWRITE_PROSE'].includes(
                        action.action_type
                    ) &&
                    postProseEntry?.stale
                ) {
                    const cleanedProse = { ...postProseEntry };
                    delete cleanedProse.stale;
                    currentStory = {
                        ...currentStory,
                        prose: { ...postProseMap, [sId]: cleanedProse }
                    };
                    ctx.setStory(currentStory);
                }

                const cascadeOut = await applySceneCascadeToProse({
                    ctx,
                    story: currentStory,
                    action,
                    actionNum,
                    totalActions,
                    seqIdx,
                    sceneIdx,
                    sId,
                    cascadeInstructions,
                    cascadeSceneChanges,
                    logMessage
                });
                currentStory = cascadeOut.story;
                cascadeResult = cascadeOut.cascadeResult;

                results[i] = {
                    status: 'applied',
                    message: resultMessage || action.description || action.action_type,
                    ...(appliedEditsForAction
                        ? { appliedEdits: appliedEditsForAction, proseSceneId: sId }
                        : {}),
                    ...(cascadeResult ? { cascade: cascadeResult, proseSceneId: sId } : {})
                };

                const finalProseAfterAction = asString(
                    asOptionalRecord(asRecord(currentStory.prose)[sId])?.final
                );
                if (action.action_type === 'REWRITE_PROSE') {
                    // The full writing pipeline already reviewed and archived the replacement.
                    touchedProseScenes.delete(sId);
                    lastProseActions.delete(sId);
                } else if (
                    (['SURGICAL_PATCH_PROSE', 'LINE_EDIT_PROSE'].includes(action.action_type) ||
                        cascadeResult?.status === 'applied') &&
                    finalProseAfterAction !== proseBeforeAction
                ) {
                    touchedProseScenes.add(sId);
                    lastProseActions.set(sId, i);
                }
            } catch (err) {
                const message = extractErrorMessage(err);
                console.error(`Directive action ${actionNum} failed:`, err);
                results[i] = { status: 'failed', message };
                logMessage(`[Action ${actionNum}/${totalActions}] Failed: ${message}`, 'error');
                continue;
            } finally {
                ctx.setDirectiveProgress?.(Math.round(((i + 1) / totalActions) * 100));
            }
            await new Promise((resolve) => setTimeout(resolve, 500));
        }

        const touchedInOrder = [...touchedProseScenes].sort((a, b) => {
            const [aSeq, aScene] = a.split('-').map(Number);
            const [bSeq, bScene] = b.split('-').map(Number);
            return aSeq - bSeq || aScene - bScene;
        });

        if (verifyDirectiveEdits) {
            for (const sId of touchedInOrder) {
                const verified = await verifyAndArchiveDirectiveScene(
                    ctx,
                    currentStory,
                    sId,
                    logMessage
                );
                currentStory = verified.story;
                const lastIdx = lastProseActions.get(sId);
                if (lastIdx !== undefined && results[lastIdx]) {
                    results[lastIdx].review = verified.review;
                }
                ctx.setStory(currentStory);
            }
        }

        const currentPlan = ctx.getDirectivePlan?.() || null;
        const consistencyReview =
            currentPlan?.scope_kind === 'arc' && touchedInOrder.length >= 2
                ? await reviewDirectiveConsistency(
                      ctx,
                      currentStory,
                      touchedInOrder,
                      currentPlan.consistency_notes,
                      logMessage
                  )
                : undefined;

        ctx.setDirectivePlan?.((prev) =>
            prev
                ? {
                      ...prev,
                      consistencyReview,
                      actions: prev.actions.map((action, idx) =>
                          results[idx] ? { ...action, result: results[idx] } : action
                      )
                  }
                : prev
        );

        const counts = results.reduce(
            (totals, result) => {
                if (result) totals[result.status]++;
                return totals;
            },
            { applied: 0, failed: 0, skipped: 0 }
        );

        const prefetchCache = ctx.getPrefetchCacheRef?.();
        if (counts.applied > 0 && prefetchCache?.current) {
            prefetchCache.current.clear();
        }
        const summary = `Directive complete: ${counts.applied} applied, ${counts.failed} failed, ${counts.skipped} skipped.`;
        logMessage(summary, 'complete');
        ctx.showToast(summary, counts.failed || counts.skipped ? 'info' : 'success');
    } finally {
        ctx.setIsExecutingDirective?.(false);
    }
}
