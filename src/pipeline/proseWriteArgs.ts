/**
 * @module pipeline/proseWriteArgs
 * Argument parser for writeSceneProse and blueprint-to-prose cascade handler.
 */

import { formatSceneSummary } from '@/domain/story';
import { storyStore } from '@/services/storage';
import type { SceneBlueprint } from '@/types';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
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
        ctx.showToast('No written prose found for this scene to patch.', 'warning');
        return;
    }

    const staleInfo = asOptionalRecord(proseEntry?.stale);
    const changedFields = asArray<string>(staleInfo?.changedFields);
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

    const instructions = `The user manually updated this Scene Blueprint. Surgically update the written prose so every edited blueprint detail below is faithfully dramatized with minimal disruption to unrelated passages:\n\nUpdated / Active Scene Blueprint (${asString(sceneObj.number) || `${sIdx + 1}.${scIdx + 1}`}: "${asString(sceneObj.title) || 'Scene'}"):\n${fieldDetails}\n\nPOV Character: ${asString(sceneObj.pov_character) || 'Unspecified'}\nSetting: ${asString(sceneObj.setting) || 'Unspecified'}\nObjective: ${asString(sceneObj.objective || sceneObj.goal)}\nScene Events:\n${asString(sceneObj.scene_events)}\nEntrance Conditions: ${asString(sceneObj.entrance_conditions)}\nExit Conditions: ${asString(sceneObj.exit_conditions)}\nExit Hook: ${asString(sceneObj.exit_hook)}`;

    ctx.setLoading(true);
    ctx.setLoadingStep(
        `Surgical Editor: Cascading blueprint changes to Scene ${asString(sceneObj.number) || `${sIdx + 1}.${scIdx + 1}`} prose...`
    );
    try {
        const patched = await applySurgicalProsePatch(ctx, {
            story: liveStory,
            sequenceIndex: sIdx,
            sceneIdx: scIdx,
            instructions,
            allowLargeChange: Boolean(options.allowLargeChange),
            logName: 'Surgical Prose Editor (Scene Blueprint Cascade)'
        });
        const patchedProseMap = asRecord(patched.story.prose);
        const nextProseEntry: Record<string, unknown> = { ...asRecord(patchedProseMap[sId]) };
        delete nextProseEntry.stale;
        const finalStory: PipelineStory = {
            ...patched.story,
            prose: {
                ...patchedProseMap,
                [sId]: nextProseEntry
            }
        };
        ctx.setStory(finalStory);
        const syncedCascadeStory = await syncStorySoFarAfterScene(ctx, finalStory, sIdx, scIdx, {
            isAutopilot: true
        });
        const finalId = asString(syncedCascadeStory.id);
        if (finalId) {
            await storyStore.saveStory(finalId, syncedCascadeStory);
        }
        ctx.showToast(
            patched.message || 'Scene prose updated to match blueprint changes!',
            'success'
        );
    } catch (err) {
        console.error('Cascade scene-to-prose error:', err);
        ctx.showToast(
            `Failed cascading blueprint changes to prose: ${extractErrorMessage(err)}`,
            'error'
        );
    } finally {
        ctx.setLoading(false);
        ctx.setLoadingStep('');
    }
}
