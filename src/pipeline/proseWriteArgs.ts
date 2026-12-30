/**
 * @module pipeline/proseWriteArgs
 * Argument parser for writeSceneProse and blueprint-to-prose cascade handler.
 */

import {
    formatSceneSummary,
    locateScene,
    proseEntryText,
    withSceneProseEdited,
    type SceneEditableStory
} from '@/domain/story';
import { storyStore } from '@/services/storage';
import { useUiStore } from '@/stores';
import type { SceneBlueprint } from '@/types';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { reportStepFailure } from './stepNotices';
import { markRestorePoint } from './restorePoint';
import { syncStorySoFarAfterScene } from './storySoFar';
import { applySurgicalProsePatch } from './surgicalPatch';

export interface CascadeSceneOptions {
    allowLargeChange?: boolean;
}

export interface AutoGenerateSceneOptions {
    forceFullRewrite?: boolean;
}

export interface ParsedWriteSceneArgs {
    seq: number;
    s: number;
    cStory: PipelineStory | null;
    autoP: boolean;
    dInst: string;
    forceFullRewrite: boolean;
}

export function parseWriteSceneArgs(
    args: unknown[],
    ctx: PipelineRuntimeContext
): ParsedWriteSceneArgs {
    let seq = 0;
    let s = 0;
    let cStory: PipelineStory | null = null;
    let autoP = false;
    let dInst = '';
    let forceFullRewrite = false;

    const optsArg = args.find((a) => {
        const rec = asOptionalRecord(a);
        return (
            rec &&
            (rec.forceFullRewrite !== undefined ||
                rec.fullRewrite !== undefined ||
                rec.forceRewrite !== undefined)
        );
    });
    if (optsArg) {
        const optsRec = asRecord(optsArg);
        forceFullRewrite = Boolean(
            optsRec.forceFullRewrite || optsRec.fullRewrite || optsRec.forceRewrite
        );
    }

    const storyArgIdx = args.findIndex((a) => {
        const rec = asOptionalRecord(a);
        return rec && (rec.beats || rec.scenes || rec.acts || rec.title);
    });
    if (storyArgIdx !== -1) {
        cStory = args[storyArgIdx] as PipelineStory;
        const numArgs = args.slice(0, storyArgIdx).filter((a): a is number => typeof a === 'number');
        if (numArgs.length >= 3) {
            seq = numArgs[1];
            s = numArgs[2];
        } else if (numArgs.length === 2) {
            seq = numArgs[0];
            s = numArgs[1];
        } else if (numArgs.length === 1) {
            seq = numArgs[0];
            s = 0;
        }
        const remainingArgs = args.slice(storyArgIdx + 1);
        remainingArgs.forEach((arg) => {
            if (typeof arg === 'boolean') {
                if (!autoP) autoP = arg;
                else forceFullRewrite = arg;
            } else if (typeof arg === 'string') {
                dInst = arg;
            } else {
                const rec = asOptionalRecord(arg);
                if (
                    rec &&
                    (rec.forceFullRewrite !== undefined ||
                        rec.fullRewrite !== undefined ||
                        rec.forceRewrite !== undefined)
                ) {
                    forceFullRewrite = Boolean(
                        rec.forceFullRewrite || rec.fullRewrite || rec.forceRewrite
                    );
                }
            }
        });
    } else {
        const numArgs = args.filter((a): a is number => typeof a === 'number');
        if (numArgs.length >= 3) {
            seq = numArgs[1];
            s = numArgs[2];
        } else if (numArgs.length === 2) {
            seq = numArgs[0];
            s = numArgs[1];
        } else if (numArgs.length === 1) {
            seq = numArgs[0];
            s = 0;
        }
        args.forEach((arg) => {
            if (typeof arg === 'boolean') {
                if (!autoP) autoP = arg;
                else forceFullRewrite = arg;
            } else if (typeof arg === 'string') {
                dInst = arg;
            } else {
                const rec = asOptionalRecord(arg);
                if (
                    rec &&
                    (rec.forceFullRewrite !== undefined ||
                        rec.fullRewrite !== undefined ||
                        rec.forceRewrite !== undefined)
                ) {
                    forceFullRewrite = Boolean(
                        rec.forceFullRewrite || rec.fullRewrite || rec.forceRewrite
                    );
                }
            }
        });
    }

    if (seq === undefined || seq === null) {
        const selSeq = ctx.getSelectedSequence?.() ?? null;
        seq = selSeq !== null ? selSeq : 0;
    }
    if (s === undefined || s === null) {
        const selSc = ctx.getSelectedScene?.() ?? null;
        s = selSc !== null ? selSc : 0;
    }

    return { seq, s, cStory, autoP, dInst, forceFullRewrite };
}

/** What to patch in a scene that was written for another place: how it begins and ends. */
function movedSceneInstructions(
    story: PipelineStory,
    seqIdx: number,
    sceneIdx: number,
    sceneLabel: string
): string {
    const textAt = (idx: number): string => proseEntryText(asRecord(story.prose)[`${seqIdx}-${idx}`]);
    const before = textAt(sceneIdx - 1).slice(-1500);
    const after = textAt(sceneIdx + 1).slice(0, 1500);
    return [
        `Scene ${sceneLabel} was written for another place in the sequence and has been moved. Change only what no longer follows: how it picks up from the scene before it, references to events that have not happened yet or are already over, times of day, and how it hands over to the scene after it. Leave every other passage as it is.`,
        before && `The end of the scene that now comes before it:\n${before}`,
        after && `The start of the scene that now comes after it:\n${after}`
    ]
        .filter(Boolean)
        .join('\n\n');
}

/** Cascades manual scene blueprint changes surgically into existing written prose. */
export async function handleCascadeSceneToProse(
    ctx: PipelineRuntimeContext,
    sequenceIndex?: number | null,
    sceneIdx?: number | null,
    options: CascadeSceneOptions = {}
): Promise<void> {
    const selSeq = ctx.getSelectedSequence?.() ?? 0;
    const selSc = ctx.getSelectedScene?.() ?? 0;
    const sIdx = typeof sequenceIndex === 'number' ? sequenceIndex : selSeq !== null ? selSeq : 0;
    const scIdx = typeof sceneIdx === 'number' ? sceneIdx : selSc !== null ? selSc : 0;
    const liveStory = ctx.getStory();
    const sId = `${sIdx}-${scIdx}`;
    const scenesArr = asArray<Record<string, unknown>>(asRecord(liveStory.scenes)[`${sIdx}`]);
    const sceneObj = asOptionalRecord(scenesArr[scIdx]);
    const proseEntry = asOptionalRecord(asRecord(liveStory.prose)[sId]);
    if (
        !sceneObj ||
        !(
            asString(proseEntry?.final) ||
            asString(proseEntry?.prose) ||
            asString(proseEntry?.draft)
        )
    ) {
        ctx.showToast('This scene has no text yet', 'warning');
        return;
    }

    const before = proseEntryText(proseEntry);
    const sceneLabel = asString(sceneObj.number) || `${sIdx + 1}.${scIdx + 1}`;
    const staleInfo = asOptionalRecord(proseEntry?.stale);
    const changedFields = asArray<string>(staleInfo?.changedFields);
    const isMoved = Boolean(staleInfo?.moved_from);
    const fieldDetails =
        changedFields.length > 0
            ? changedFields
                  .map((f) => {
                      const val = sceneObj[f];
                      const formatted =
                          val && typeof val === 'object'
                              ? JSON.stringify(val)
                              : String(val || '');
                      return `- ${f}: ${formatted}`;
                  })
                  .join('\n')
            : formatSceneSummary(sceneObj as unknown as SceneBlueprint);

    const instructions = [
        isMoved && movedSceneInstructions(liveStory, sIdx, scIdx, sceneLabel),
        (!isMoved || changedFields.length > 0) &&
            `The user manually updated this Scene Blueprint. Surgically update the written prose so every edited blueprint detail below is faithfully dramatized with minimal disruption to unrelated passages:\n\nUpdated / Active Scene Blueprint (${sceneLabel}: "${asString(sceneObj.title) || 'Scene'}"):\n${fieldDetails}\n\nPOV Character: ${asString(sceneObj.pov_character) || 'Unspecified'}\nSetting: ${asString(sceneObj.setting) || 'Unspecified'}\nObjective: ${asString(sceneObj.objective || sceneObj.goal)}\nScene Events:\n${asString(sceneObj.scene_events)}\nEntrance Conditions: ${asString(sceneObj.entrance_conditions)}\nExit Conditions: ${asString(sceneObj.exit_conditions)}\nExit Hook: ${asString(sceneObj.exit_hook)}`
    ]
        .filter(Boolean)
        .join('\n\n');

    ctx.setLoading(true);
    ctx.setLoadingStep(`Fitting scene ${sceneLabel} to its new plan`);
    try {
        await markRestorePoint(ctx, `Before fitting scene ${sceneLabel} to its new plan`, liveStory);
        const patched = await applySurgicalProsePatch(ctx, {
            story: liveStory,
            sequenceIndex: sIdx,
            sceneIdx: scIdx,
            instructions,
            allowLargeChange: Boolean(options.allowLargeChange),
            logName: 'Surgical Prose Editor (Scene Blueprint Cascade)'
        });
        const text = asString(asRecord(asRecord(patched.story.prose)[sId]).final);
        const storyId = asString(liveStory.id);
        /** Replaces the scene's entry, unless its text is no longer `expected` or another story is open. */
        const replaceEntry = (
            expected: string,
            next: (story: PipelineStory, key: string) => Record<string, unknown>
        ): PipelineStory | null => {
            let result: PipelineStory | null = null;
            ctx.setStory((prev) => {
                // The scene may have been moved while the call ran.
                const key = `${sIdx}-${locateScene(prev as SceneEditableStory, sIdx, scIdx, sceneObj)}`;
                const prose = asRecord(prev.prose);
                if (asString(prev.id) !== storyId || proseEntryText(prose[key]) !== expected) return prev;
                result = { ...prev, prose: { ...prose, [key]: next(prev, key) } };
                return result;
            });
            return result;
        };
        const save = async (story: PipelineStory): Promise<void> => {
            if (storyId) await storyStore.saveStory(storyId, story);
        };
        const updated = replaceEntry(before, (prev, key) => ({
            ...asRecord(asRecord(withSceneProseEdited(prev as SceneEditableStory, key, text).prose)[key]),
            // Changes marks what this patch did, not what was edited before it.
            before_edits: before
        }));
        if (!updated) {
            ctx.showToast(`Scene ${sceneLabel} changed meanwhile, so the fix was not used`, 'warning', {
                durationMs: 0
            });
            return;
        }
        const synced = await syncStorySoFarAfterScene(ctx, updated, sIdx, scIdx, { isAutopilot: true });
        await save(synced);
        // For now only: the author's own choice in the Writer is what is remembered.
        useUiStore.setState({ isShowingSceneEdits: true });
        const count = patched.appliedEdits.length;
        ctx.showToast(`Scene ${sceneLabel} updated: ${count} ${count === 1 ? 'change' : 'changes'}`, 'success', {
            durationMs: 0,
            actionLabel: 'Undo',
            onAction: () => {
                const undone = replaceEntry(text, () => asRecord(proseEntry));
                if (undone) void save(undone);
                else ctx.showToast(`Scene ${sceneLabel} has changed since`, 'warning');
            }
        });
    } catch (err) {
        reportStepFailure(ctx, `Scene ${sceneLabel} not updated`, err);
    } finally {
        ctx.setLoading(false);
        ctx.setLoadingStep('');
    }
}
