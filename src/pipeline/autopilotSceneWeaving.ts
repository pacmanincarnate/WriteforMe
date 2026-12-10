/**
 * @module pipeline/autopilotSceneWeaving
 * Autopilot scene-weaving step: consumes prefetched sequence scenes or weaves a
 * sequence's scenes inline, plus the background blueprint prefetch helpers.
 */

import { isLocalProvider } from '@/types';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import {
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { generateScenes } from './sceneBlueprints';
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
            ctx.logPipelineDelay?.(
                'Pipeline',
                0,
                `[Prefetch] Starting scene generation for Sequence ${seqIdx + 1}`
            );
            const updatedStory = await generateScenes(ctx, seqIdx, currentStory, true, true);
            if (!continuousRef || continuousRef.current) {
                ctx.logPipelineDelay?.(
                    'Pipeline',
                    0,
                    `[Prefetch] Finished scene generation for Sequence ${seqIdx + 1}`
                );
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

interface AutopilotSceneWeavingStepInput {
    ctx: PipelineRuntimeContext;
    seqIdx: number;
    currentStory: PipelineStory;
    sequence: Record<string, unknown>;
    scenes: Record<string, unknown>[];
    minRequiredScenes: number;
    hasProseForSequence: boolean;
    isStopped: () => boolean;
}

/** Weaves (or consumes prefetched) scenes for one sequence; every path completes the autopilot step. */
export async function weaveScenesForAutopilotStep({
    ctx,
    seqIdx,
    currentStory,
    sequence,
    scenes,
    minRequiredScenes,
    hasProseForSequence,
    isStopped
}: AutopilotSceneWeavingStepInput): Promise<boolean> {
    const prefetchCache = ctx.getPrefetchCacheRef?.();
    const continuousRef = ctx.getContinuousAutopilotRef?.();
    if (scenes.length > 0 && scenes.length < minRequiredScenes && !hasProseForSequence) {
        console.log(
            `[Autopilot] Sequence ${seqIdx + 1} has only ${scenes.length} scenes (min ${minRequiredScenes} required). Re-weaving scenes for full novel length.`
        );
        ctx.showToast(
            `Re-weaving Sequence ${seqIdx + 1} to meet novel-length scene count (${minRequiredScenes}+ scenes)...`,
            'info'
        );
    }

    const prefetchKey = `scenes:${seqIdx}`;
    if (prefetchCache?.current?.has(prefetchKey)) {
        const prefetchPromise = consumePrefetch(ctx, prefetchKey);
        ctx.logPipelineDelay?.(
            'Pipeline',
            0,
            `[Prefetch HIT] Awaiting prefetched scenes for Sequence ${seqIdx + 1}`
        );
        const resolvedStory = prefetchPromise ? await prefetchPromise : null;
        const resolvedScenes = asRecord(resolvedStory?.scenes);
        const resolvedSeqScenes = resolvedScenes[`${seqIdx}`] || resolvedScenes[seqIdx];
        if (resolvedStory && resolvedSeqScenes) {
            // The returned story is committed via ctx.setStory; the local copy is never read (we return right after).
            ctx.setStory((prev) => {
                const cleanedBeats = { ...asRecord(prev.beats) };
                const cleanedProse = { ...asRecord(prev.prose) };
                Object.keys(cleanedBeats).forEach((k) => {
                    if (k.startsWith(`${seqIdx}-`) || k === `${seqIdx}`) {
                        delete cleanedBeats[k];
                    }
                });
                Object.keys(cleanedProse).forEach((k) => {
                    if (k.startsWith(`${seqIdx}-`) || k === `${seqIdx}`) {
                        delete cleanedProse[k];
                    }
                });
                const prefetchedLengthCtrl = asRecord(
                    asOptionalRecord(resolvedStory.length_control)?.sequences
                );
                const prefetchedLengthSeq =
                    prefetchedLengthCtrl[`${seqIdx}`] || prefetchedLengthCtrl[seqIdx];
                const prevLengthCtrl = asOptionalRecord(prev.length_control);
                const updatedLengthControl = prefetchedLengthSeq
                    ? {
                          ...(prevLengthCtrl || {}),
                          sequences: {
                              ...asRecord(prevLengthCtrl?.sequences),
                              [`${seqIdx}`]: prefetchedLengthSeq
                          }
                      }
                    : prev.length_control;

                const updated: PipelineStory = {
                    ...prev,
                    ...(updatedLengthControl ? { length_control: updatedLengthControl } : {}),
                    scenes: {
                        ...asRecord(prev.scenes),
                        [`${seqIdx}`]: resolvedSeqScenes
                    },
                    beats: cleanedBeats,
                    prose: cleanedProse
                };
                const updId = asString(updated.id);
                if (updId) {
                    storyStore
                        .saveStory(updId, updated)
                        .catch((err) =>
                            console.warn('Failed saving prefetch scenes to store:', err)
                        );
                }
                return updated;
            });
            await new Promise((resolve) => setTimeout(resolve, 1000));
            ctx.setLoading(false);
            return true;
        }
    }

    if (!ctx.isAutopilotProtectedView?.()) {
        ctx.setSelectedSequence?.(seqIdx);
        ctx.setView?.('sequence_dashboard');
    }
    ctx.setLoadingStep(
        `Autopilot: Weaving scenes for Sequence ${seqIdx + 1} (${asString(sequence.title)})...`
    );
    try {
        const woven = await generateScenes(ctx, seqIdx, ctx.getStory() || currentStory, true);
        if (woven) {
            currentStory = woven as unknown as PipelineStory;
        }
    } catch (err) {
        if (isModelStop(err) || isStopped()) {
            ctx.setLoading(false);
            return false;
        }
        const msg = extractErrorMessage(err);
        console.error('Autopilot scene generation error:', err);
        ctx.showToast(
            `Autopilot scene planning failed for Sequence ${seqIdx + 1}: ${msg}`,
            'error',
            { durationMs: 0 }
        );
        ctx.logPipelineError(
            `Autopilot Scene Planner (Sequence ${seqIdx + 1})`,
            msg,
            err instanceof Error ? err.stack || null : null
        );
        ctx.setContinuousAutopilot?.(false);
        if (continuousRef) continuousRef.current = false;
        ctx.setLoading(false);
        return false;
    }
    if (isStopped()) {
        ctx.setLoading(false);
        return false;
    }
    ctx.showToast(`Sequence ${seqIdx + 1} scenes wove! Cooling down...`);
    ctx.logPipelineDelay?.(
        'Autopilot Cooldown',
        3000,
        `Inter-step delay after weaving scenes for Sequence ${seqIdx + 1}`
    );
    await new Promise((resolve) => setTimeout(resolve, 3000));
    ctx.setLoading(false);
    return true;
}
