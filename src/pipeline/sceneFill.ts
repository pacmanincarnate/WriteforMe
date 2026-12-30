/**
 * @module pipeline/sceneFill
 * Plans around the author's own scenes: fills in the ones that have a title and no plan, and
 * for Autopilot adds the scenes a hand-started sequence still needs. One call per sequence, so
 * each call sees the whole row the scenes sit in. See `docs/STORY_BOARD.md`.
 */
import {
    applyNewScenes,
    applySceneFill,
    buildSceneFillPrompt,
    computeSequenceLengthPlan,
    missingSceneCount,
    parseNewScenes,
    parseSceneFill,
    unplannedSceneCounts,
    type SceneEditableStory
} from '@/domain/story';
import { STORY_BOARD_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import { asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { keepSceneOpen } from './openScene';
import { markRestorePoint } from './restorePoint';

/** Asks for one sequence's missing plans, and new scenes if any are wanted, and saves them. */
async function planAroundScenes(
    ctx: PipelineRuntimeContext,
    seqIdx: number,
    wanted = 0
): Promise<{ filled: number; added: number }> {
    let filled = 0;
    let added = 0;
    let updated = ctx.getStory();
    // A reply can be cut short or miss a scene: the second call sees what the first filled as
    // planned scenes, and is asked only for the rest.
    for (let attempt = 1; attempt <= 2; attempt += 1) {
        if (!unplannedSceneCounts(ctx.getStory()).has(seqIdx) && added >= wanted) break;
        const reply = await ctx.callAI(
            buildSceneFillPrompt(ctx.getStory(), seqIdx, wanted - added),
            STORY_BOARD_PROMPTS.sceneFiller,
            false,
            attempt === 1 ? 'Scene Filler' : 'Scene Filler (Retry)',
            'dev'
        );
        let movedTo: number[] = [];
        updated = ctx.setStory((prev) => {
            const fill = applySceneFill(prev as SceneEditableStory, seqIdx, parseSceneFill(reply));
            const more = applyNewScenes(fill.story, seqIdx, parseNewScenes(reply), wanted - added);
            filled += fill.filled;
            added += more.added;
            movedTo = more.movedTo;
            return more.story as PipelineStory;
        });
        keepSceneOpen(seqIdx, (sceneIdx) => movedTo[sceneIdx] ?? sceneIdx);
    }
    const id = asString(updated.id);
    if (id) await storyStore.saveStory(id, updated);
    return { filled, added };
}

/** Whether Autopilot has planning left to do in a sequence that already holds scenes. */
export function sequenceNeedsPlanning(story: PipelineStory, seqIdx: number): boolean {
    return unplannedSceneCounts(story).has(seqIdx) || missingSceneCount(story, seqIdx) > 0;
}

/**
 * Autopilot's planning step for a sequence the author started by hand: their scenes stay, the
 * empty ones are planned and the missing ones are added around them. Throws when a scene is
 * still without a plan afterwards, so a run stops instead of asking again for ever.
 */
export async function planAroundAuthorScenes(
    ctx: PipelineRuntimeContext,
    seqIdx: number
): Promise<void> {
    const before = ctx.getStory();
    const lengthPlan = computeSequenceLengthPlan(before, seqIdx);
    ctx.setGeneratingSceneKey?.(`${seqIdx}`);
    await markRestorePoint(ctx, `Before planning around your scenes in Sequence ${seqIdx + 1}`, before);
    await planAroundScenes(ctx, seqIdx, missingSceneCount(before, seqIdx));
    if (unplannedSceneCounts(ctx.getStory()).has(seqIdx)) {
        throw new Error('a scene came back without a plan');
    }
    const planned = ctx.setStory((prev) => {
        const lengthControl = asRecord(prev.length_control);
        const scenes = asRecord(prev.scenes)[`${seqIdx}`] as unknown[];
        return {
            ...prev,
            length_control: {
                ...lengthControl,
                sequences: {
                    ...asRecord(lengthControl.sequences),
                    [`${seqIdx}`]: {
                        ...lengthPlan,
                        actualPlannedScenes: scenes.length,
                        plannedAt: Date.now()
                    }
                }
            }
        };
    });
    const id = asString(planned.id);
    if (id) await storyStore.saveStory(id, planned);
}

/** Fills every title-only scene of the story. Returns how many scenes were filled. */
export async function fillEmptyScenes(ctx: PipelineRuntimeContext): Promise<number> {
    const todo = unplannedSceneCounts(ctx.getStory());
    const total = [...todo.values()].reduce((sum, n) => sum + n, 0);
    if (total === 0) return 0;
    const before = ctx.getStory();
    await markRestorePoint(ctx, 'Before planning the scenes started on the Board', before);
    ctx.setLoading(true);
    let filled = 0;
    try {
        for (const seqIdx of todo.keys()) {
            ctx.setLoadingStep(`Planning the scenes of Sequence ${seqIdx + 1}`);
            filled += (await planAroundScenes(ctx, seqIdx)).filled;
        }
        ctx.showToast(
            filled === total
                ? `Planned ${filled} ${filled === 1 ? 'scene' : 'scenes'}`
                : `Planned ${filled} of ${total} scenes`,
            filled === total ? 'success' : 'warning',
            {
                actionLabel: 'Undo',
                onAction: () => ctx.setStory((prev) => ({ ...prev, scenes: before.scenes }))
            }
        );
    } catch (e) {
        if (!isModelStop(e)) {
            console.warn('[Scene Filler] Stopped early:', e);
            ctx.showToast(`Could not plan every scene. ${filled} of ${total} planned.`, 'error');
        }
    } finally {
        ctx.setLoading(false);
        ctx.setLoadingStep('');
    }
    return filled;
}
