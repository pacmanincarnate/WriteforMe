/**
 * @module pipeline/sequenceWeaver
 * TIER 3.1 & 3.2: the Sequence Weaver — standalone re-weave of sequences onto existing acts.
 */

import { isModelStop } from '@/services/llm';
import { createEmptyStoryMemory } from '@/domain/continuity';
import {
    filterActLoreItems,
    formOf,
    formatLoreForPrompt,
    normalizeSequences,
    storyBookends,
    storySequenceCount
} from '@/domain/story';
import { storyStore } from '@/services/storage';
import type { LoreItem } from '@/types';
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

        const threads = asArray<Record<string, unknown>>(storyToUse.threads);
        const threadSummary = threads.map((t) => asString(t.name)).filter(Boolean).join(' ');
        const actWorldDevs = asArray<Record<string, unknown>>(storyToUse.acts)
            .map((a) => asString(a.world_building_developments))
            .filter(Boolean)
            .join(' ');
        const seqLoreQuery = `Sequence Architecture Objectives: ${asString(storyToUse.concept)} ${asString(storyToUse.heart_of_the_dilemma)} ${asString(storyToUse.core_thematic_argument)} ${threadSummary} ${actWorldDevs}`.trim();
        const filteredSeqLore = filterActLoreItems(asArray<LoreItem>(storyToUse.lore));
        const seqLoreDocs = await ctx.retrieveContext(
            seqLoreQuery,
            0.6,
            (meta) => {
                const topic = asString(meta?.topic).toLowerCase();
                return topic !== 'status quo setting' && topic !== 'world bible setting';
            },
            filteredSeqLore
        );
        const seqLoreBlocks = formatLoreForPrompt(
            asString(storyToUse.world_primer) || null,
            seqLoreDocs
        );

        const plannedSequences = await planFormSequences(ctx, {
            context: storyToUse,
            isAutopilot,
            loreBlocks: seqLoreBlocks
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
