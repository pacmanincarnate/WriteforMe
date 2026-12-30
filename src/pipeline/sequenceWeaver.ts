/**
 * @module pipeline/sequenceWeaver
 * TIER 3.1 & 3.2: the Sequence Weaver — standalone re-weave of sequences onto existing acts.
 */

import { createEmptyStoryMemory } from '@/domain/continuity';
import {
    formOf,
    formatLoreForPrompt,
    normalizeSequences,
    storyBookends,
    storySequenceCount
} from '@/domain/story';
import { storyStore } from '@/services/storage';
import {
    asArray,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { bookendsWanted, clearBookends, planDestination, planSpine } from './bookendPipeline';
import { retrievePlannerCanon } from './sceneMemoryAssembly';
import { replanFrom } from './replanFrom';
import { planFormSequences } from './sequencePlanning';
import { reportStepDone, reportStepFailure } from './stepNotices';

/** TIER 3.1 & 3.2 Standalone Sequence Weaver (re-weaves sequences onto existing Acts). */
export async function generateSequences(
    ctx: PipelineRuntimeContext,
    currentStory?: PipelineStory | null,
    isAutopilot = false
): Promise<PipelineStory | undefined> {
    const storyToUse = currentStory || ctx.getStory();
    if (asArray(storyToUse.acts).length === 0) {
        ctx.showToast('Weave acts and sequences first', 'warning', {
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
        startedAt: Date.now()
    });
    ctx.setLoadingStep('Planning the sequences');

    try {
        const replan = await replanFrom(ctx, 'sequences');
        // Bookends: keep the fixed points the acts were built on, and anchor the sequences again.
        if (!bookendsWanted()) await clearBookends(ctx);
        else if (storyBookends(ctx.getStory()) || (await planDestination(replan.ctx))) {
            await planSpine(replan.ctx);
        }
        ctx.setLoadingStep('Planning the sequences');

        const liveForSeq = replan.ctx.getStory() || storyToUse;
        const threads = asArray<Record<string, unknown>>(liveForSeq.threads);
        const threadSummary = threads.map((t) => asString(t.name)).filter(Boolean).join(' ');
        const actWorldDevs = asArray<Record<string, unknown>>(liveForSeq.acts)
            .map((a) => asString(a.world_building_developments))
            .filter(Boolean)
            .join(' ');
        const seqLoreQuery = `Sequence Architecture Objectives: ${asString(liveForSeq.concept)} ${asString(liveForSeq.heart_of_the_dilemma)} ${asString(liveForSeq.core_thematic_argument)} ${threadSummary} ${actWorldDevs}`.trim();
        const seqLoreDocs = await retrievePlannerCanon(replan.ctx, liveForSeq, seqLoreQuery, {
            excludeGlobalStatusQuo: true
        });
        const seqLoreBlocks = formatLoreForPrompt(
            asString(liveForSeq.world_primer) || null,
            seqLoreDocs
        );

        const plannedSequences = await planFormSequences(replan.ctx, {
            context: liveForSeq,
            isAutopilot,
            loreBlocks: seqLoreBlocks
        });

        const nextStory = ctx.setStory((prev) => ({
            ...replan.clear(prev),
            sequences: normalizeSequences(plannedSequences, formOf(prev)),
            sequence_draft: undefined,
            scenes: {},
            beats: {},
            prose: {},
            // Nothing is written yet, so there is nothing to sum up.
            story_so_far: '',
            story_memory: createEmptyStoryMemory()
        }));

        const nextId = asString(nextStory.id);
        if (nextId) {
            await storyStore.saveStory(nextId, nextStory);
        }
        await replan.forget();
        if (!isAutopilot) reportStepDone(ctx, 'Sequences planned', 'structure');
        return nextStory;
    } catch (e) {
        // Autopilot says why it stopped itself.
        if (!isAutopilot) reportStepFailure(ctx, 'Sequences not planned', e);
        throw e;
    } finally {
        if (!isAutopilot) ctx.setLoading(false);
    }
}
