/**
 * @module pipeline/sceneBlueprintPromptBuilder
 * Scene planner prompt assembly: static per-sequence context (length plan,
 * retrieved lore, serial plan) and the cache-ordered shared context delegation.
 */

import { type NarrativeModeDefinition } from '@/config';
import { planSerialSequence, type SerialSequencePlan } from '@/domain/serial';
import {
    computeSequenceLengthPlan,
    formatLoreForPrompt,
    storySequenceCount,
    type SequenceLengthPlan
} from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import type { LoreItem, Story } from '@/types';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';

export interface ScenePlannerPromptContext {
    lengthPlan: SequenceLengthPlan;
    targetFloor: number;
    targetIdeal: number;
    sequenceLoreBlock: string;
    serialPlan: SerialSequencePlan | null;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
}

export interface ScenePlannerPromptContextInput {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    seqIdx: number;
    currentSequence: Record<string, unknown>;
    currentSeqNum: number;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
}

export async function buildScenePlannerPromptContext(
    input: ScenePlannerPromptContextInput
): Promise<ScenePlannerPromptContext> {
    const { ctx, storyToUse, seqIdx, currentSequence, currentSeqNum, allNarrativeModes } = input;

    const lengthPlan = computeSequenceLengthPlan(
        storyToUse as Partial<Story> & Record<string, unknown>,
        seqIdx
    );
    const targetFloor = lengthPlan.floor;
    const targetIdeal = lengthPlan.idealScenes;

    const seqQuery = `Sequence ${currentSeqNum}: ${asString(currentSequence.title)}. ${asString(currentSequence.description) || asString(currentSequence.sequence_objective)}`;
    const seqLoreDocs = await ctx.retrieveContext(
        seqQuery,
        0.6,
        (meta) =>
            !meta ||
            !meta.valid_from_act ||
            Number(meta.valid_from_act) <= Number(currentSequence.parent_act || 1),
        asArray<LoreItem>(storyToUse.lore)
    );
    const sequenceLoreBlock = formatLoreForPrompt(null, seqLoreDocs);

    // A serial plans this sequence's episodes once, so every attempt sees the same plan.
    const serialPlan = planSerialSequence(
        (ctx.getStory() || storyToUse) as Partial<Story>,
        currentSeqNum,
        asArray((ctx.getStory() || storyToUse).sequences).length || storySequenceCount(storyToUse)
    );

    return {
        lengthPlan,
        targetFloor,
        targetIdeal,
        sequenceLoreBlock,
        serialPlan,
        allNarrativeModes
    };
}

export interface ScenePlannerAttemptPromptInput {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    seqIdx: number;
    currentSequence: Record<string, unknown>;
    currentSeqNum: number;
    attempts?: number;
    plannedSceneCount?: number;
    context: ScenePlannerPromptContext;
}

export function buildScenePlannerAttemptPrompt(input: ScenePlannerAttemptPromptInput): string {
    const { ctx, storyToUse, seqIdx, currentSequence, currentSeqNum, context } = input;
    const liveStoryForScenes = ctx.getStory() || storyToUse;

    return buildSceneSharedContext({
        story: liveStoryForScenes as Partial<Story> & Record<string, unknown>,
        seqIdx,
        currentSequence,
        currentSeqNum,
        allNarrativeModes: context.allNarrativeModes,
        lengthPlan: context.lengthPlan,
        sequenceLoreBlock: context.sequenceLoreBlock,
        serialPlan: context.serialPlan
    });
}
