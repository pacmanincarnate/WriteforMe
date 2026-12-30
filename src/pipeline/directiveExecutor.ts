/**
 * @module pipeline/directiveExecutor
 * Directive Agent Plan Executor (Tier 6.2):
 * Atomically executes structured directive actions across story metadata, cast/arcs/relationships,
 * threads, secrets, world lore, continuity facts, GESM propositions/beliefs, acts, sequences,
 * scene blueprints, surgical/line/rewrite prose edits, scene-to-prose cascade, and post-run
 * verification + cross-scene consistency audits.
 */

import { LargeChangeError, type AppliedSurgicalEdit } from '@/domain/editing';
import {
    changesMadeText,
    clearDirectivePlanResults,
    directiveChangeTitle,
    isActionBlockedByProtection,
    resolveDirectiveSceneIndex,
    type ChangeStory,
    type DirectiveActionInput,
    type SceneLayoutMutation
} from '@/domain/story';
import { isModelStop, throwIfModelStopped } from '@/services/llm';
import type { Story } from '@/types';
import { problemInWords } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { markRestorePoint } from './restorePoint';
import {
    reviewDirectiveConsistency,
    verifyAndArchiveDirectiveScene,
    type DirectiveActionExecutionResult
} from './directiveConsistencyReview';
import type { DirectiveReviewResult } from './directiveReview';
import type { DirectiveActionHandlerResult, DirectiveActionParams } from './directiveExecutorTypes';
import { type DirectiveActionItem } from './directivePlanner';
import { runScale0EpistemicAction } from './directiveScale0Epistemic';
import { runScale0StoryAction } from './directiveScale0Story';
import { runScale0WorldAction } from './directiveScale0World';
import { runScale1And2StructureAction } from './directiveScale1And2Structure';
import { runScale3SceneEditAction } from './directiveScale3SceneEdit';
import { runScale3SceneLayoutAction } from './directiveScale3SceneLayout';
import { applySceneCascadeToProse, runScale4ProseAction } from './directiveScale4Prose';
import { reportStepDone, reportStepDoneElsewhere, reportStepFailure } from './stepNotices';

const SCALE_HANDLERS: Array<(params: DirectiveActionParams) => Promise<DirectiveActionHandlerResult>> = [
    runScale0StoryAction,
    runScale0WorldAction,
    runScale1And2StructureAction,
    runScale3SceneEditAction,
    runScale3SceneLayoutAction,
    runScale4ProseAction,
    runScale0EpistemicAction
];

const LAYOUT_CHANGES: Record<string, SceneLayoutMutation['type'] | undefined> = {
    ADD_SCENE: 'add',
    DELETE_SCENE: 'delete',
    MOVE_SCENE: 'move'
};

/** A position as the planner gives it: a number, a number as text, or nothing for the first. */
const wholeNumber = (value: unknown): number => (value === undefined || value === null ? 0 : parseInt(String(value), 10));

/** What changes in a story without anyone working on it. */
const NOT_WORK = new Set(['timestamp', 'has_scene_pictures', 'form_choice', 'sequence_draft', 'generated_world']);
/** The story as the last plan left it, or only its id when it was worked on before that plan was done. */
let storyAfterPlan: PipelineStory | null = null;

const wasWorkedOnSince = (story: PipelineStory): boolean => {
    const then = storyAfterPlan;
    if (!then || then.id !== story.id) return false;
    return Object.keys({ ...then, ...story }).some(
        (key) =>
            !NOT_WORK.has(key) && then[key] !== story[key] && JSON.stringify(then[key]) !== JSON.stringify(story[key])
    );
};

/**
 * Puts the story back as it was before the plan was applied, and asks first when that takes later
 * work with it. The plan stays, to change and apply again.
 */
export async function revertDirectivePlan(ctx: PipelineRuntimeContext, before: PipelineStory | null): Promise<void> {
    if (!before || ctx.getIsPlanningDirective?.() || ctx.getIsExecutingDirective?.()) return;
    if (before.id !== ctx.getStory().id) return;
    const isAsked = wasWorkedOnSince(ctx.getStory());
    if (isAsked) {
        const answer = await ctx.requestConfirm?.({
            title: 'Revert the later work too?',
            message:
                'What you changed after this request goes back too. History keeps the story as it is now.',
            confirmLabel: 'Revert',
            danger: true
        });
        if (answer !== true) return;
    }
    const isKept = await markRestorePoint(ctx, 'Before reverting a requested change');
    if (isAsked && !isKept) {
        ctx.showToast('Nothing was reverted: History has no room to keep the story as it is now', 'error');
        return;
    }
    ctx.setStory(() => before);
    ctx.setDirectiveUndoSnapshot?.(null);
    ctx.setDirectivePlan?.((prev) => (prev ? clearDirectivePlanResults(prev) : prev));
    ctx.showToast('Put back as it was', 'success');
}

/**
 * Makes the changes of a plan one after the other. A change already made is never made twice:
 * called again after a failure or a Stop, it carries on with the rest, and Revert still goes
 * back to before the first one.
 */
export async function executeDirectivePlan(
    ctx: PipelineRuntimeContext,
    planActions: DirectiveActionItem[]
): Promise<void> {
    if (ctx.getIsPlanningDirective?.() || ctx.getIsExecutingDirective?.()) return;
    const initialStory = ctx.getStory();
    const snapshot = JSON.parse(JSON.stringify(initialStory)) as PipelineStory;
    const earlier = planActions.map((action) => action.result as DirectiveActionExecutionResult | undefined);
    // A change stopped halfway has touched the story too.
    const isResuming = earlier.some((result) => result?.status === 'applied' || result?.pendingCascade);
    // Revert goes back to before the first run, so it takes along what was done between two runs.
    const isWorkedOn = isResuming && wasWorkedOnSince(initialStory);
    await markRestorePoint(ctx, 'Before a requested change', snapshot);

    const toMake = planActions
        .map((action, idx) => (action.skipped === true || earlier[idx]?.status === 'applied' ? -1 : idx))
        .filter((idx) => idx !== -1);

    /** Says in the header which change is being made, and claims the run back from a step it called. */
    const showWork = (at: number): void => {
        const title = directiveChangeTitle(
            planActions[at] as DirectiveActionInput,
            ctx.getStory() as unknown as ChangeStory
        );
        ctx.setActivePipelineWork?.({ elementType: 'change' });
        ctx.setLoadingStep(toMake.length > 1 ? `${toMake.indexOf(at) + 1} of ${toMake.length}: ${title}` : title);
        ctx.setLoading(true);
    };

    try {
        ctx.setIsExecutingDirective?.(true);
        ctx.setLoading(true);
        if (!isResuming) ctx.setDirectiveUndoSnapshot?.(snapshot);

        let currentStory = JSON.parse(JSON.stringify(snapshot)) as PipelineStory;
        const results: DirectiveActionExecutionResult[] = [];
        let isStopped = false;
        const touchedProseScenes = new Set<string>();
        let lastProseActions = new Map<string, number>();
        const seqLayoutMutations = new Map<number, SceneLayoutMutation[]>();
        const noteLayout = (action: DirectiveActionItem, seqIdx: number, at: number): void => {
            const type = LAYOUT_CHANGES[action.action_type];
            if (type) seqLayoutMutations.set(seqIdx, [...(seqLayoutMutations.get(seqIdx) || []), { type, at }]);
        };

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
                      actions: prev.actions.map((action, idx) => ({
                          ...action,
                          result: earlier[idx]?.status === 'applied' ? earlier[idx] : undefined
                      }))
                  }
                : prev
        );

        /** Each change says that it is made as soon as it is, not when all of them are. */
        const showResult = (at: number): void => {
            ctx.setDirectivePlan?.((prev) =>
                prev
                    ? { ...prev, actions: prev.actions.map((action, idx) => (idx === at ? { ...action, result: results[at] } : action)) }
                    : prev
            );
        };

        const protectWrittenProse = ctx.getProtectWrittenProse?.() ?? true;
        const cascadeSceneChanges = ctx.getCascadeSceneChanges?.() ?? true;
        const directiveInput = ctx.getDirectiveInput?.() || '';
        const slopConfig = ctx.getSlopConfig();

        for (let i = 0; i < planActions.length; i++) {
            const action = planActions[i];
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

            const previous = earlier[i];
            if (previous?.status === 'applied') {
                results[i] = { ...previous };
                noteLayout(action, wholeNumber(action.target_sequence_idx ?? action.target_seq_idx), wholeNumber(action.target_scene_idx));
                continue;
            }
            try {
                if (action.skipped === true) {
                    results[i] = { status: 'skipped', message: 'Left out' };
                    continue;
                }

                const actIdx = wholeNumber(action.target_act_idx);
                const seqIdx = wholeNumber(action.target_sequence_idx ?? action.target_seq_idx);
                const rawSceneIdx = wholeNumber(action.target_scene_idx);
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
                const isBlocked = isActionBlockedByProtection(
                    { ...(action as DirectiveActionInput), target_scene_idx: sceneIdx },
                    currentStory as unknown as Partial<Story> & Record<string, unknown>,
                    { protectWrittenProse, cascadeSceneChanges }
                );
                if (isBlocked && action.allow_protected !== true) {
                    results[i] = { status: 'skipped', message: 'This part is already written' };
                    continue;
                }

                throwIfModelStopped();
                showWork(i);

                const proseEntry = asOptionalRecord(asRecord(currentStory.prose)[sId]);
                const proseBeforeAction = asString(proseEntry?.final);

                const handlerParams: DirectiveActionParams = {
                    ctx,
                    action,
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
                // A Stop between the scene's plan and its text leaves the text still to do.
                cascadeInstructions = outcome.cascadeInstructions || asString(previous?.pendingCascade);

                noteLayout(action, seqIdx, sceneIdx);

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
                    seqIdx,
                    sceneIdx,
                    sId,
                    cascadeInstructions,
                    cascadeSceneChanges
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
                if (isModelStop(err)) {
                    isStopped = true;
                    for (let rest = i; rest < planActions.length; rest++) {
                        results[rest] =
                            earlier[rest]?.status === 'applied'
                                ? (earlier[rest] as DirectiveActionExecutionResult)
                                : { status: 'stopped', message: 'Stopped' };
                    }
                    if (cascadeInstructions) results[i].pendingCascade = cascadeInstructions;
                    break;
                }
                const message = problemInWords(err);
                console.error(`Requested change ${i + 1} failed:`, err);
                results[i] = {
                    status: 'failed',
                    message,
                    ...(err instanceof LargeChangeError ? { isTooLarge: true } : {})
                };
                continue;
            } finally {
                showResult(i);
            }
        }

        const touchedInOrder = [...touchedProseScenes].sort((a, b) => {
            const [aSeq, aScene] = a.split('-').map(Number);
            const [bSeq, bScene] = b.split('-').map(Number);
            return aSeq - bSeq || aScene - bScene;
        });

        const currentPlan = ctx.getDirectivePlan?.() || null;
        let consistencyReview: DirectiveReviewResult | undefined;
        try {
            for (const sId of isStopped ? [] : touchedInOrder) {
                ctx.setLoadingStep(`Checking scene ${sId.split('-').map((n) => Number(n) + 1).join('.')}`);
                const verified = await verifyAndArchiveDirectiveScene(ctx, currentStory, sId);
                currentStory = verified.story;
                const lastIdx = lastProseActions.get(sId);
                if (lastIdx !== undefined && results[lastIdx]) results[lastIdx].review = verified.review;
                ctx.setStory(currentStory);
            }
            if (!isStopped && currentPlan?.scope_kind === 'arc' && touchedInOrder.length >= 2) {
                ctx.setLoadingStep('Checking that the scenes agree');
                consistencyReview = await reviewDirectiveConsistency(
                    ctx,
                    currentStory,
                    touchedInOrder,
                    currentPlan.consistency_notes
                );
            }
        } catch (err) {
            // The changes are made; a Stop only leaves them unchecked.
            if (!isModelStop(err)) throw err;
            isStopped = true;
        }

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

        const made = results.filter((result) => result?.status === 'applied').length;
        const wanted = planActions.filter((action) => action.skipped !== true).length;

        const prefetchCache = ctx.getPrefetchCacheRef?.();
        if (made > 0 && prefetchCache?.current) {
            prefetchCache.current.clear();
        }
        if (isStopped) return;
        // Each change on the page says that it is made; one that is not may be out of sight.
        if (made === wanted) reportStepDoneElsewhere(ctx, changesMadeText(made, wanted), 'directive');
        else if (made > 0) reportStepDone(ctx, changesMadeText(made, wanted), 'directive');
        else ctx.showToast('No change was made', 'error', { goTo: 'directive' });
    } catch (err) {
        reportStepFailure(ctx, 'Changes not finished', err);
    } finally {
        const after = ctx.getStory();
        storyAfterPlan = isWorkedOn ? ({ id: after.id } as PipelineStory) : after;
        ctx.setActivePipelineWork?.(null);
        ctx.setLoading(false);
        ctx.setIsExecutingDirective?.(false);
    }
}
