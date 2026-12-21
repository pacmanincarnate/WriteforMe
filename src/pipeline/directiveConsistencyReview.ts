/**
 * @module pipeline/directiveConsistencyReview
 * Directive review suite: post-edit prose verification with Archivist sync,
 * cross-scene consistency checks, and single-action surgical review repair.
 */

import { isAudioDramaScriptText, normalizeAudioDramaScript } from '@/domain/audio';
import {
    computeChangeRatio,
    SURGICAL_MAX_CHANGE_RATIO,
    type AppliedSurgicalEdit
} from '@/domain/editing';
import { PROMPTS } from '@/prompts';
import { escapeXml } from '@/utils';
import { runPostSceneMemoryUpdate } from './continuityPipeline';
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
    buildDirectiveReviewContext,
    directiveReviewFailure,
    parseDirectiveReview,
    type DirectiveReviewResult,
    type DirectiveReviewStoryState
} from './directiveReview';
import { applySurgicalEditsWithRetry } from './surgicalPatch';
import { syncStorySoFarAfterScene } from './storySoFar';
export type DirectiveLogFn = (text: string, status?: string) => void;

export interface DirectiveActionExecutionResult extends Record<string, unknown> {
    status: 'applied' | 'failed' | 'skipped';
    message: string;
    proseSceneId?: string;
    appliedEdits?: AppliedSurgicalEdit[];
    review?: DirectiveReviewResult;
    reviewFixAttempted?: boolean;
    cascade?: {
        status: 'applied' | 'failed' | 'skipped';
        message: string;
        appliedEdits: AppliedSurgicalEdit[];
    };
}

/** Verifies directive-modified prose against the scene blueprint & runs the Continuity Archivist. */
export async function verifyAndArchiveDirectiveScene(
    ctx: PipelineRuntimeContext,
    storyState: PipelineStory,
    sId: string,
    logMessage: DirectiveLogFn
): Promise<{ story: PipelineStory; review: DirectiveReviewResult }> {
    const [seqIdx, sceneIdx] = sId.split('-').map(Number);
    const label = `${seqIdx + 1}.${sceneIdx + 1}`;
    const enableReview = ctx.getEnableReview();
    let workingStory = storyState;
    let review: DirectiveReviewResult;

    if (!enableReview) {
        review = {
            status: 'PASS',
            critique: 'Review bypassed via settings',
            issues: [],
            error: false
        };
        logMessage(`[Verify] Scene ${label}: PASS (bypassed via settings)`, 'success');
    } else {
        try {
            const proseEntry = asOptionalRecord(asRecord(workingStory.prose)[sId]);
            const proseText =
                typeof asRecord(workingStory.prose)[sId] === 'string'
                    ? asString(asRecord(workingStory.prose)[sId])
                    : asString(proseEntry?.final);
            const isAudioMode =
                asString(workingStory.writing_mode) === 'audio_drama' ||
                isAudioDramaScriptText(proseText);
            const reviewSysPrompt = isAudioMode
                ? PROMPTS.audioDramaWritingReview
                : PROMPTS.writingReview;
            const output = await ctx.callAI(
                buildDirectiveReviewContext(
                    workingStory as unknown as DirectiveReviewStoryState,
                    seqIdx,
                    sceneIdx
                ),
                reviewSysPrompt,
                false,
                'Directive Prose Reviewer',
                'review'
            );
            review = parseDirectiveReview(output);
        } catch (err) {
            console.warn('Directive prose verification failed:', err);
            review = directiveReviewFailure(err);
        }
        logMessage(
            `[Verify] Scene ${label}: ${review.status === 'PASS' ? 'PASS' : `FAIL (${review.issues.length} issues)`}`,
            review.status === 'PASS' ? 'success' : 'error'
        );
    }

    if (!review.issues.some((issue) => issue.severity === 'CRITICAL')) {
        const archived = await runPostSceneMemoryUpdate(ctx, workingStory, seqIdx, sceneIdx);
        const synced = await syncStorySoFarAfterScene(ctx, archived, seqIdx, sceneIdx, {
            isAutopilot: true
        });
        logMessage(
            `[Archive] Scene ${label}: ${synced !== workingStory ? 'updated continuity' : 'no updates returned'}`,
            synced !== workingStory ? 'success' : 'pending'
        );
        workingStory = synced;
    }

    return { story: workingStory, review };
}

/** Runs cross-scene consistency verification across all arc-scoped touched scenes. */
export async function reviewDirectiveConsistency(
    ctx: PipelineRuntimeContext,
    storyState: PipelineStory,
    sceneIds: string[],
    consistencyNotes: string,
    logMessage: DirectiveLogFn
): Promise<DirectiveReviewResult> {
    if (!ctx.getEnableReview()) {
        const review: DirectiveReviewResult = {
            status: 'PASS',
            critique: 'Consistency review bypassed via settings',
            issues: [],
            error: false
        };
        logMessage('[Consistency] Cross-scene consistency: PASS (bypassed via settings)', 'success');
        return review;
    }

    let review: DirectiveReviewResult;
    try {
        const scenesMap = asRecord(storyState.scenes);
        const proseMap = asRecord(storyState.prose);
        const excerpts = sceneIds
            .map((sId) => {
                const [seqIdx, sceneIdx] = sId.split('-').map(Number);
                const scene = asOptionalRecord(asArray(scenesMap[`${seqIdx}`])[sceneIdx]);
                const rawProse = proseMap[sId];
                const proseRec = asOptionalRecord(rawProse);
                const prose =
                    typeof rawProse === 'string' ? rawProse : asString(proseRec?.final);
                return `<scene><number>${seqIdx + 1}.${sceneIdx + 1}</number><title>${escapeXml(asString(scene?.title))}</title><first>${escapeXml(prose.slice(0, 600))}</first><last>${escapeXml(prose.slice(-600))}</last></scene>`;
            })
            .join('\n');
        const output = await ctx.callAI(
            `<consistency_notes>\n${escapeXml(consistencyNotes || '')}\n</consistency_notes>\n<scene_excerpts>\n${excerpts}\n</scene_excerpts>`,
            PROMPTS.directiveConsistencyReview,
            false,
            'Directive Consistency Reviewer',
            'review'
        );
        review = parseDirectiveReview(output);
    } catch (err) {
        console.warn('Directive cross-scene review failed:', err);
        review = directiveReviewFailure(err);
    }

    logMessage(
        `[Consistency] Cross-scene consistency: ${review.status === 'PASS' ? 'PASS' : `FAIL (${review.issues.length} issues)`}`,
        review.status === 'PASS' ? 'success' : 'error'
    );
    return review;
}

/** Applies a targeted surgical prose repair for an action whose review verification flagged issues. */
export async function handleFixDirectiveReview(
    ctx: PipelineRuntimeContext,
    actionIdx: number
): Promise<void> {
    if (ctx.getIsPlanningDirective?.() || ctx.getIsExecutingDirective?.()) return;
    const directivePlan = ctx.getDirectivePlan?.() || null;
    const action = directivePlan?.actions[actionIdx];
    const result = action?.result as DirectiveActionExecutionResult | undefined;
    if (
        !result?.review?.issues?.length ||
        result.review.error ||
        result.reviewFixAttempted ||
        !result.proseSceneId
    ) {
        return;
    }

    const story = ctx.getStory();
    const sId = result.proseSceneId;
    const rawEntry = asRecord(story.prose)[sId];
    const entryRec = asOptionalRecord(rawEntry);
    const currentProse = typeof rawEntry === 'string' ? rawEntry : asString(entryRec?.final);
    if (!currentProse.trim()) return;

    ctx.setIsExecutingDirective?.(true);
    const updateResult = (updates: Partial<DirectiveActionExecutionResult>): void => {
        ctx.setDirectivePlan?.((prev) =>
            prev
                ? {
                      ...prev,
                      actions: prev.actions.map((item, idx) =>
                          idx === actionIdx
                              ? {
                                    ...item,
                                    result: {
                                        ...asRecord(item.result),
                                        ...updates
                                    }
                                }
                              : item
                      )
                  }
                : prev
        );
    };
    const logMessage: DirectiveLogFn = (text, status = 'pending') => {
        ctx.setDirectiveExecutionLogs?.((prev) => [
            ...prev,
            { id: Date.now() + Math.random(), text, status }
        ]);
    };

    updateResult({ reviewFixAttempted: true });
    try {
        const isAudioMode =
            asString(story.writing_mode) === 'audio_drama' ||
            isAudioDramaScriptText(currentProse);
        const surgicalSysPrompt = isAudioMode
            ? PROMPTS.audioDramaSurgicalEditorProse
            : PROMPTS.surgicalEditorProse;
        const output = await ctx.callAI(
            `<original_text>\n${currentProse}\n</original_text>\n<reviewer_feedback>\n${escapeXml(JSON.stringify(result.review.issues, null, 2))}\n</reviewer_feedback>`,
            surgicalSysPrompt,
            false,
            'Directive Surgical Review Fix',
            'review'
        );
        const report = await applySurgicalEditsWithRetry(ctx, {
            originalText: currentProse,
            blocksText: output,
            systemPrompt: surgicalSysPrompt,
            logName: 'Directive Surgical Review Fix',
            modelSize: 'review'
        });
        if (!report.applied.length) {
            throw new Error(report.summary || 'No surgical edits could be applied.');
        }
        const changeRatio = computeChangeRatio(currentProse, report.text);
        if (changeRatio > SURGICAL_MAX_CHANGE_RATIO && action?.allow_large_change !== true) {
            throw new Error(
                `Edit rejected: would change ${Math.round(changeRatio * 100)}% of the scene (limit 60%)`
            );
        }
        const finalFixedText = isAudioMode
            ? normalizeAudioDramaScript(report.text)
            : report.text;

        const nextStory = ctx.setStory((prev) => {
            const prevProseMap = asRecord(prev.prose);
            const prose: Record<string, unknown> = {
                ...asRecord(prevProseMap[sId]),
                final: finalFixedText
            };
            delete prose.stale;
            return { ...prev, prose: { ...prevProseMap, [sId]: prose } };
        });

        updateResult({
            appliedEdits: [...(result.appliedEdits || []), ...report.applied],
            review: undefined
        });
        ctx.setDirectivePlan?.((prev) =>
            prev ? { ...prev, consistencyReview: undefined } : prev
        );
        logMessage(`[Fix] ${report.summary}`, report.failed.length ? 'error' : 'success');

        const verified = await verifyAndArchiveDirectiveScene(ctx, nextStory, sId, logMessage);
        ctx.setStory(() => verified.story);
        updateResult({ review: verified.review });
        logMessage(
            `[Fix] Scene ${sId.split('-').map((n) => Number(n) + 1).join('.')}: ${verified.review.status}`,
            verified.review.status === 'PASS' ? 'success' : 'error'
        );
    } catch (err) {
        console.warn('Directive surgical review fix failed:', err);
        logMessage(`[Fix] Failed: ${extractErrorMessage(err)}`, 'error');
    } finally {
        ctx.setIsExecutingDirective?.(false);
    }
}
