/**
 * @module pipeline/sequenceWeaver
 * TIER 3.1 & 3.2: the Sequence Weaver — standalone re-weave of sequences onto existing acts.
 */

import { isModelStop } from '@/services/llm';
import {
    buildSequencePromptContext,
    createEmptyStoryMemory,
    type ContinuityStoryState
} from '@/domain/continuity';
import {
    formOf,
    normalizeSequences,
    storyBookends,
    storySequenceCount
} from '@/domain/story';
import { formatSeriesSequenceHints } from '@/domain/series';
import { storyStore } from '@/services/storage';
import type { LoreItem, Story } from '@/types';
import {
    asArray,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { bookendsWanted, clearBookends, planDestination, planSpine } from './bookendPipeline';
import { planFormSequences } from './sequencePlanning';

/** TIER 3.1 & 3.2 Standalone Sequence Weaver (re-weaves sequences onto existing Acts). */
export async function generateSequences(
    ctx: PipelineRuntimeContext,
    currentStory?: PipelineStory | null,
    isAutopilot = false
): Promise<PipelineStory | undefined> {
    const storyToUse = currentStory || ctx.getStory();
    if (asArray(storyToUse.acts).length === 0) {
        ctx.showToast('Structure the acts before weaving sequences', 'warning', {
            goTo: 'structure'
        });
        return undefined;
    }

    ctx.setLoading(true);
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 3,
        elementType: 'sequence',
        title: `${storySequenceCount(ctx.getStory())}-Sequence Framework`,
        subStep: 'Weaving Sequences (Tier 3.1 & 3.2)',
        startedAt: Date.now()
    });
    ctx.setLoadingStep('Weaving Sequences across the novel (Tier 3.1 & 3.2)...');

    try {
        // Bookends: keep the fixed points the acts were built on, and anchor the sequences again.
        if (!bookendsWanted()) await clearBookends(ctx);
        else if (storyBookends(ctx.getStory()) || (await planDestination(ctx))) await planSpine(ctx);
        ctx.setLoadingStep('Weaving Sequences across the novel (Tier 3.1 & 3.2)...');

        const seqLoreDocs = await ctx.retrieveContext(
            `Sequence Architecture Objectives: ${asString(storyToUse.concept)} ${asString(storyToUse.core_thematic_argument)}`,
            0.6,
            null,
            asArray<LoreItem>(storyToUse.lore)
        );
        const getSequenceContext = () => {
            const liveStory = ctx.getStory() || storyToUse;
            const seriesHints = formatSeriesSequenceHints(liveStory);
            return `${buildSequencePromptContext(
                liveStory as Partial<Story> & ContinuityStoryState,
                null,
                null,
                1,
                seqLoreDocs
            )}${seriesHints ? `\n\n${seriesHints}` : ''}`;
        };

        const plannedSequences = await planFormSequences(ctx, {
            context: storyToUse,
            isAutopilot,
            getSequenceContext
        });

        const nextStory = ctx.setStory((prev) => ({
            ...prev,
            sequences: normalizeSequences(plannedSequences, formOf(prev)),
            scenes: {},
            beats: {},
            prose: {},
            story_so_far:
                prev.story_so_far && prev.story_so_far !== storyToUse.story_so_far
                    ? prev.story_so_far
                    : '',
            story_memory:
                prev.story_so_far && prev.story_so_far !== storyToUse.story_so_far
                    ? prev.story_memory || createEmptyStoryMemory()
                    : createEmptyStoryMemory()
        }));

        const nextId = asString(nextStory.id);
        if (nextId) {
            await storyStore.saveStory(nextId, nextStory);
        }
        ctx.showToast('All sequences woven successfully!', 'success');
        return nextStory;
    } catch (e) {
        // A Stop press is not a failure: leave quietly.
        if (isModelStop(e)) throw e;
        const msg = extractErrorMessage(e);
        console.error('Sequence generation failed:', e);
        ctx.showToast(`Sequence generation failed: ${msg}`, 'error');
        if (!isAutopilot) {
            if (ctx.notifyAlert) ctx.notifyAlert(`Sequence generation failed: ${msg}`);
            else if (typeof window !== 'undefined' && typeof window.alert === 'function') {
                window.alert(`Sequence generation failed: ${msg}`);
            }
        }
        throw e;
    } finally {
        if (!isAutopilot) ctx.setLoading(false);
    }
}
