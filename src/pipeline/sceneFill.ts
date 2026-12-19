/**
 * @module pipeline/sceneFill
 * Fills in the scenes of the Story Board that have a title and no plan: one call per sequence
 * that holds any, so each call sees the whole row the scenes sit in. See `docs/STORY_BOARD.md`.
 */
import {
    applySceneFill,
    buildSceneFillPrompt,
    parseSceneFill,
    unplannedSceneCounts,
    type SceneEditableStory
} from '@/domain/story';
import { STORY_BOARD_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import { asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { markRestorePoint } from './restorePoint';

/** Fills every title-only scene of the story. Returns how many scenes were filled. */
export async function fillEmptyScenes(ctx: PipelineRuntimeContext): Promise<number> {
    const todo = unplannedSceneCounts(ctx.getStory());
    const total = [...todo.values()].reduce((sum, n) => sum + n, 0);
    if (total === 0) return 0;
    const before = ctx.getStory();
    await markRestorePoint(ctx, 'Before planning the scenes started on the Story Board', before);
    ctx.setLoading(true);
    let filled = 0;
    try {
        for (const seqIdx of todo.keys()) {
            ctx.setLoadingStep(`Planning scenes of Sequence ${seqIdx + 1}...`);
            // A reply can be cut short or miss a scene: the second call sees what the first
            // filled as planned scenes, and is asked only for the rest.
            let updated = ctx.getStory();
            for (let attempt = 1; attempt <= 2; attempt += 1) {
                if (!unplannedSceneCounts(ctx.getStory()).has(seqIdx)) break;
                const fills = parseSceneFill(
                    await ctx.callAI(
                        buildSceneFillPrompt(ctx.getStory(), seqIdx),
                        STORY_BOARD_PROMPTS.sceneFiller,
                        false,
                        attempt === 1 ? 'Scene Filler' : 'Scene Filler (Retry)',
                        'dev'
                    )
                );
                updated = ctx.setStory((prev) => {
                    const result = applySceneFill(prev as SceneEditableStory, seqIdx, fills);
                    filled += result.filled;
                    return result.story as PipelineStory;
                });
            }
            const id = asString(updated.id);
            if (id) await storyStore.saveStory(id, updated);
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
