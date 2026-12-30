/**
 * @module pipeline/autopilotSceneWeaving
 * Autopilot's scene-planning step for one sequence, and the background planning of the next
 * sequence while the last scene of this one is being written. See `docs/AUTOPILOT.md`.
 */

import { withScenesAddedMeanwhile } from '@/domain/story';
import { isLocalProvider } from '@/types';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import { problemInWords } from '@/utils';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { coolDown, stopAutopilotOnError } from './autopilotPause';
import { generateScenes } from './sceneBlueprints';
import { planAroundAuthorScenes } from './sceneFill';

/** Prefetches scene blueprints for the next sequence while the current sequence's last scene drafts. */
export function prefetchScenesForSequence(
    ctx: PipelineRuntimeContext,
    seqIdx: number,
    currentStory: PipelineStory
): void {
    const apiProvider = ctx.getApiProvider();
    if (isLocalProvider(apiProvider)) return;

    const prefetchCache = ctx.getPrefetchCacheRef?.();
    const continuousRef = ctx.getContinuousAutopilotRef?.();
    if (!prefetchCache?.current) return;

    const key = `scenes:${seqIdx}`;
    if (prefetchCache.current.has(key)) return;

    const prefetchPromise = (async (): Promise<PipelineStory | null> => {
        try {
            if (continuousRef && !continuousRef.current) throw new Error('Autopilot stopped');
            const updatedStory = await generateScenes(ctx, seqIdx, currentStory, true, true);
            if (!continuousRef || continuousRef.current) {
                return updatedStory ? (updatedStory as unknown as PipelineStory) : null;
            }
            throw new Error('Autopilot stopped');
        } catch (err) {
            console.warn(`[Prefetch] Scene generation failed for Sequence ${seqIdx + 1}:`, err);
            return null;
        }
    })();

    prefetchCache.current.set(key, prefetchPromise);
}

/** Consumes a pending prefetched sequence scene-weaving promise if cached. */
function consumePrefetch(
    ctx: PipelineRuntimeContext,
    key: string
): Promise<PipelineStory | null> | null {
    const prefetchCache = ctx.getPrefetchCacheRef?.();
    if (prefetchCache?.current?.has(key)) {
        const data = prefetchCache.current.get(key) || null;
        prefetchCache.current.delete(key);
        return data;
    }
    return null;
}

/** Puts scenes planned ahead of time into the story. False when there were none to use. */
async function takePrefetchedScenes(ctx: PipelineRuntimeContext, seqIdx: number): Promise<boolean> {
    const pending = consumePrefetch(ctx, `scenes:${seqIdx}`);
    if (!pending) return false;
    const prefetched = await pending;
    const planned = asArray(asRecord(prefetched?.scenes)[`${seqIdx}`]);
    if (planned.length === 0) return false;
    const lengthPlan = asRecord(asRecord(prefetched?.length_control).sequences)[`${seqIdx}`];

    const updated = ctx.setStory((prev) => {
        const withoutSequence = (map: unknown): Record<string, unknown> =>
            Object.fromEntries(
                Object.entries(asRecord(map)).filter(
                    ([key]) => !key.startsWith(`${seqIdx}-`) && key !== `${seqIdx}`
                )
            );
        const lengthControl = asRecord(prev.length_control);
        const scenes = asRecord(prev.scenes);
        const seqNumber = Number(asRecord(asArray(prev.sequences)[seqIdx]).number) || seqIdx + 1;
        return {
            ...prev,
            ...(lengthPlan
                ? {
                      length_control: {
                          ...lengthControl,
                          sequences: {
                              ...asRecord(lengthControl.sequences),
                              [`${seqIdx}`]: lengthPlan
                          }
                      }
                  }
                : {}),
            scenes: {
                ...scenes,
                [`${seqIdx}`]: withScenesAddedMeanwhile(planned, scenes[`${seqIdx}`], seqNumber)
            },
            beats: withoutSequence(prev.beats),
            prose: withoutSequence(prev.prose)
        };
    });
    const id = asString(updated.id);
    if (id) {
        storyStore
            .saveStory(id, updated)
            .catch((err) => console.warn('Failed saving prefetch scenes to store:', err));
    }
    return true;
}

/**
 * Plans one sequence for Autopilot. An empty sequence is planned whole, from scenes prepared
 * ahead of time when there are some. In one that already holds scenes they stay, and the plan
 * goes around them. Every path completes the Autopilot step.
 */
export async function planSequenceForAutopilotStep(
    ctx: PipelineRuntimeContext,
    seqIdx: number
): Promise<boolean> {
    const story = ctx.getStory();
    const hasScenes = asArray(asRecord(story.scenes)[`${seqIdx}`]).length > 0;
    const isStopped = (): boolean => ctx.getContinuousAutopilotRef?.()?.current === false;
    ctx.setLoading(true);
    ctx.setLoadingStep(`Planning the scenes of Sequence ${seqIdx + 1}`);
    try {
        if (hasScenes) await planAroundAuthorScenes(ctx, seqIdx);
        else if (!(await takePrefetchedScenes(ctx, seqIdx))) await generateScenes(ctx, seqIdx, story, true);
    } catch (err) {
        if (isModelStop(err) || isStopped()) {
            ctx.setLoading(false);
            return false;
        }
        console.error('Autopilot scene planning error:', err);
        ctx.logPipelineError(
            `Scene Agent (Sequence ${seqIdx + 1})`,
            problemInWords(err)
        );
        return stopAutopilotOnError(ctx, `while planning Sequence ${seqIdx + 1}`, err);
    }
    return coolDown(ctx, 3000);
}
