/**
 * @module pipeline/directiveScale4Prose
 * Directive Scale 4 prose handlers: SURGICAL_PATCH_PROSE, LINE_EDIT_PROSE,
 * REWRITE_PROSE, and the post-blueprint scene-to-prose cascade runner.
 */

import {
    applyParsedEdits,
    computeChangeRatio,
    SURGICAL_MAX_CHANGE_RATIO,
    type AppliedSurgicalEdit
} from '@/domain/editing';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import type { DirectiveLogFn } from './directiveConsistencyReview';
import type {
    DirectiveActionHandlerResult,
    DirectiveActionParams
} from './directiveExecutorTypes';
import type { DirectiveActionItem } from './directivePlanner';
import { writeSceneProse } from './prosePipeline';
import { applySurgicalProsePatch } from './surgicalPatch';

export async function runScale4ProseAction(
    params: DirectiveActionParams
): Promise<DirectiveActionHandlerResult> {
    const {
        ctx,
        action,
        actionNum,
        totalActions,
        seqIdx,
        sceneIdx,
        sceneKey,
        sId,
        details,
        logMessage
    } = params;
    let story: PipelineStory = params.currentStory;
    let resultMessage = '';
    let appliedEditsForAction: AppliedSurgicalEdit[] | undefined;

    if (action.action_type === 'SURGICAL_PATCH_PROSE') {
        logMessage(
            `[Action ${actionNum}/${totalActions}] Applying surgical prose patch to Scene ${sceneIdx + 1}...`,
            'running'
        );
        if (details.find_text && !details.instructions) {
            const proseMap = asRecord(story.prose);
            const proseObj = asRecord(proseMap[sId]);
            const currentProse =
                typeof proseMap[sId] === 'string'
                    ? asString(proseMap[sId])
                    : asString(proseObj.final);
            if (!currentProse.trim()) {
                throw new Error(
                    `Scene ${sceneIdx + 1} has no written prose yet. Generate prose first or use Write Prose.`
                );
            }
            const findText = asString(details.find_text);
            const report = applyParsedEdits(currentProse, [
                {
                    index: 0,
                    type: 'search_replace',
                    search: findText,
                    replace: asString(details.replace_text)
                }
            ]);
            if (!report.applied.length) {
                throw new Error(
                    `find_text not found in Scene ${sceneIdx + 1} prose: "${findText.slice(0, 60)}"`
                );
            }
            const changeRatio = computeChangeRatio(currentProse, report.text);
            if (
                changeRatio > SURGICAL_MAX_CHANGE_RATIO &&
                action.allow_large_change !== true
            ) {
                throw new Error(
                    `Edit rejected: would change ${Math.round(changeRatio * 100)}% of the scene (limit 60%)`
                );
            }
            const prose: Record<string, unknown> = { ...proseObj, final: report.text };
            delete prose.stale;
            story = {
                ...story,
                prose: { ...proseMap, [sId]: prose }
            };
            appliedEditsForAction = report.applied as AppliedSurgicalEdit[];
            resultMessage =
                report.summary ||
                `Applied direct patch to Scene ${sceneIdx + 1} prose.`;
        } else {
            const patched = await applySurgicalProsePatch(ctx, {
                story: story,
                sequenceIndex: seqIdx,
                sceneIdx,
                instructions:
                    asString(details.instructions) ||
                    action.description ||
                    'Apply surgical edits seamlessly.',
                allowLargeChange: action.allow_large_change,
                logName: 'Surgical Prose Editor'
            });
            story = patched.story;
            appliedEditsForAction = patched.appliedEdits;
            resultMessage = patched.message;
        }
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'LINE_EDIT_PROSE') {
        const proseMap = asRecord(story.prose);
        const proseObj = asRecord(proseMap[sId]);
        let currentProse =
            typeof proseMap[sId] === 'string'
                ? asString(proseMap[sId])
                : asString(proseObj.final);

        if (!currentProse.trim()) {
            throw new Error(`Scene ${sceneIdx + 1} has no written prose yet to line-edit.`);
        }

        const edits: Array<{ find: string; replace: string }> = [
            ...(details.find_text
                ? [{ find: asString(details.find_text), replace: asString(details.replace_text) }]
                : []),
            ...(Array.isArray(details.line_edits)
                ? details.line_edits.map((le) => {
                      const leRec = asRecord(le);
                      return {
                          find: asString(leRec.find),
                          replace: asString(leRec.replace)
                      };
                  })
                : [])
        ];
        const misses: string[] = [];
        let appliedEdits = 0;
        appliedEditsForAction = [];
        for (const [index, edit] of edits.entries()) {
            const report = applyParsedEdits(currentProse, [
                {
                    index,
                    type: 'search_replace',
                    search: edit.find,
                    replace: edit.replace || ''
                }
            ]);
            if (!report.applied.length) {
                misses.push(
                    `find_text not found in Scene ${sceneIdx + 1} prose: "${(edit.find || '').slice(0, 60)}"`
                );
                continue;
            }
            currentProse = report.text;
            appliedEditsForAction.push(...report.applied);
            appliedEdits++;
        }
        if (appliedEdits === 0) {
            throw new Error(
                misses.join('; ') || `No line edits provided for Scene ${sceneIdx + 1} prose.`
            );
        }
        resultMessage = `Applied ${appliedEdits} line edit(s) to Scene ${sceneIdx + 1} prose.${misses.length ? ` Misses: ${misses.join('; ')}` : ''}`;

        story = {
            ...story,
            prose: {
                ...proseMap,
                [sId]: { ...proseObj, final: currentProse }
            }
        };
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'REWRITE_PROSE') {
        logMessage(
            `[Action ${actionNum}/${totalActions}] Running Writing Agent for Scene ${sceneIdx + 1}...`,
            'running'
        );

        const modeToUse = details.mode_override || details.dominant_narrative_mode;
        if (modeToUse !== undefined) {
            const scenesMap = asRecord(story.scenes);
            const scenesList = [...asArray<Record<string, unknown>>(scenesMap[sceneKey])];
            if (scenesList[sceneIdx]) {
                scenesList[sceneIdx] = {
                    ...scenesList[sceneIdx],
                    dominant_narrative_mode: modeToUse === '' ? null : modeToUse
                };
                story = {
                    ...story,
                    scenes: { ...scenesMap, [sceneKey]: scenesList }
                };
                ctx.setStory(story);
            }
        }

        story =
            (await writeSceneProse(
                ctx,
                seqIdx,
                sceneIdx,
                story,
                true,
                asString(details.instructions),
                { forceFullRewrite: true }
            )) || story;
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: Rewrote prose for Scene ${sceneIdx + 1}.`,
            'success'
        );
    } else {
        return { handled: false, story };
    }

    return { handled: true, story, resultMessage, appliedEditsForAction };
}

export interface SceneCascadeResult {
    status: 'applied' | 'failed' | 'skipped';
    message: string;
    appliedEdits: AppliedSurgicalEdit[];
}

/** Cascades scene blueprint edits into written prose (or marks prose stale when skipped/failed). */
export async function applySceneCascadeToProse(args: {
    ctx: PipelineRuntimeContext;
    story: PipelineStory;
    action: DirectiveActionItem;
    actionNum: number;
    totalActions: number;
    seqIdx: number;
    sceneIdx: number;
    sId: string;
    cascadeInstructions: string;
    cascadeSceneChanges: boolean;
    logMessage: DirectiveLogFn;
}): Promise<{ story: PipelineStory; cascadeResult: SceneCascadeResult | undefined }> {
    const {
        ctx,
        action,
        actionNum,
        totalActions,
        seqIdx,
        sceneIdx,
        sId,
        cascadeInstructions,
        cascadeSceneChanges,
        logMessage
    } = args;
    let story: PipelineStory = args.story;
    let cascadeResult: SceneCascadeResult | undefined;

    const postCascadeCheckFinal = asString(
        asOptionalRecord(asRecord(story.prose)[sId])?.final
    );
    if (cascadeInstructions && postCascadeCheckFinal) {
        const cascadeLabel = `[Action ${actionNum}/${totalActions} · cascade]`;
        if (cascadeSceneChanges) {
            logMessage(
                `${cascadeLabel} Applying scene blueprint changes to written prose...`,
                'running'
            );
            try {
                const patched = await applySurgicalProsePatch(ctx, {
                    story: story,
                    sequenceIndex: seqIdx,
                    sceneIdx,
                    instructions: `The scene's blueprint has changed. Apply the following change to the written prose with minimal edits.\n${cascadeInstructions}`,
                    allowLargeChange: action.allow_large_change,
                    logName: 'Surgical Prose Editor (Scene Cascade)'
                });
                story = patched.story;
                cascadeResult = {
                    status: 'applied',
                    message: patched.message,
                    appliedEdits: patched.appliedEdits
                };
                logMessage(`${cascadeLabel} Success: ${patched.message}`, 'success');
            } catch (err) {
                const message = extractErrorMessage(err);
                cascadeResult = { status: 'failed', message, appliedEdits: [] };
                logMessage(`${cascadeLabel} Failed: ${message}`, 'error');
            }
        } else {
            cascadeResult = {
                status: 'skipped',
                message: 'Scene blueprint changes applied; prose cascade is disabled.',
                appliedEdits: []
            };
            logMessage(`${cascadeLabel} Skipped: ${cascadeResult.message}`, 'pending');
        }

        if (cascadeResult.status !== 'applied') {
            const existingMap = asRecord(story.prose);
            story = {
                ...story,
                prose: {
                    ...existingMap,
                    [sId]: {
                        ...asRecord(existingMap[sId]),
                        stale: {
                            reason:
                                cascadeResult.status === 'failed'
                                    ? 'Scene-to-prose cascade failed.'
                                    : 'Scene blueprint changed with prose cascade disabled.',
                            at: Date.now()
                        }
                    }
                }
            };
        }
        ctx.setStory(story);
    }

    return { story, cascadeResult };
}
