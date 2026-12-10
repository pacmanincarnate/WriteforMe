/**
 * @module pipeline/sceneBlueprints
 * Tier 4.1–4.4 Scene Planner orchestrator: plans scene blueprints for a
 * sequence with boundary continuity & name audits.
 */

import { isModelStop } from '@/services/llm';
import { markRestorePoint } from './restorePoint';
import { NARRATIVE_MODES, type NarrativeModeDefinition } from '@/config';
import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import {
    pruneStoryMemoryForSequence,
    renderStorySoFar,
    resolveSequenceParentAct
} from '@/domain/continuity';
import { applySerialSequencePlan } from '@/domain/serial';
import { PROMPTS } from '@/prompts';
import { storyStore } from '@/services/storage';
import type { SceneBlueprint, Story } from '@/types';
import {
    asArray,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { auditSceneBoundaryContinuity, auditSceneUpstreamPlaceNames } from './sceneBlueprintAudits';
import { parseSceneBlueprints } from './sceneBlueprintParser';
import {
    buildScenePlannerAttemptPrompt,
    buildScenePlannerPromptContext
} from './sceneBlueprintPromptBuilder';

export interface PrefetchScenesResult {
    scenes: Record<string, SceneBlueprint[]>;
    length_control: {
        sequences: Record<string, Record<string, unknown>>;
    };
}

/** TIER 4.1–4.4: Plans scene blueprints for a sequence with boundary continuity & name audits. */
export async function generateScenes(
    ctx: PipelineRuntimeContext,
    sequenceIndex?: number | null,
    currentStory?: PipelineStory | null,
    isAutopilot = false,
    isPrefetch = false
): Promise<PipelineStory | PrefetchScenesResult | undefined> {
    const selectedSeq = ctx.getSelectedSequence?.() ?? null;
    const seqIdx =
        typeof sequenceIndex === 'number'
            ? sequenceIndex
            : selectedSeq !== null
              ? selectedSeq
              : 0;
    const storyToUse = ctx.getStory() || currentStory || {};
    const sequences = asArray<Record<string, unknown>>(storyToUse.sequences);
    if (!isPrefetch && asArray(asRecord(storyToUse.scenes)[`${seqIdx}`]).length > 0) {
        await markRestorePoint(ctx, `Before re-planning the scenes of Sequence ${seqIdx + 1}`, storyToUse);
    }

    if (sequences.length === 0) {
        if (!isAutopilot) {
            ctx.showToast('Weave sequences first', 'warning', { goTo: 'structure' });
            return undefined;
        }
    }

    const currentSequence = sequences[seqIdx] || {
        number: seqIdx + 1,
        title: `Sequence ${seqIdx + 1}`,
        description: asString(storyToUse.concept)
    };
    const currentSeqNum = Number(currentSequence.number || seqIdx + 1);

    if (!isPrefetch) {
        ctx.setLoading(true);
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 3,
            elementType: 'sequence',
            actNumber: parseActNumber(currentSequence.parent_act, actForSequence(seqIdx + 1, formOf(storyToUse))),
            seqIdx,
            seqNumber: currentSeqNum,
            seqTitle: asString(currentSequence.title) || `Sequence ${seqIdx + 1}`,
            title: `Sequence ${currentSeqNum}: ${asString(currentSequence.title)}`,
            subStep: 'Planning Scene Blueprints (Tier 4.1–4.3)',
            startedAt: Date.now()
        });
        ctx.setLoadingStep(`Planning Scenes for Sequence ${currentSeqNum}...`);
    }

    const allNarrativeModes: Record<string, NarrativeModeDefinition> =
        ctx.getAllNarrativeModes?.() || NARRATIVE_MODES;

    try {
        const promptContext = await buildScenePlannerPromptContext({
            ctx,
            storyToUse,
            seqIdx,
            currentSequence,
            currentSeqNum,
            allNarrativeModes
        });
        const { targetFloor, lengthPlan, serialPlan } = promptContext;

        let newScenes: Array<SceneBlueprint & Record<string, unknown>> = [];
        let attempts = 0;
        let lastOutput = '';

        while (attempts < 3 && newScenes.length < targetFloor) {
            attempts++;
            const prompt = buildScenePlannerAttemptPrompt({
                ctx,
                storyToUse,
                seqIdx,
                currentSequence,
                currentSeqNum,
                attempts,
                plannedSceneCount: newScenes.length,
                context: promptContext
            });
            const output = await ctx.callAI(
                prompt,
                PROMPTS.scenePlannerAgent,
                false,
                attempts === 1 ? 'Scene Planner' : `Scene Planner (Retry ${attempts})`,
                'dev'
            );
            lastOutput = output;
            newScenes = parseSceneBlueprints({
                rawText: output,
                storyToUse,
                seqIdx,
                currentSeqNum,
                allNarrativeModes
            });
        }

        if (newScenes.length < targetFloor) {
            console.error(
                `[Scene Planner] Underflow error: Only generated ${newScenes.length} scenes (min ${targetFloor} required):`,
                lastOutput
            );
            throw new Error(
                `Scene planning underflow: Generated ${newScenes.length} scenes, but at least ${targetFloor} are required.`
            );
        }

        await auditSceneBoundaryContinuity({
            ctx,
            newScenes,
            storyToUse,
            seqIdx,
            currentSequence,
            currentSeqNum,
            isPrefetch,
            allNarrativeModes
        });

        newScenes = await auditSceneUpstreamPlaceNames({
            ctx,
            newScenes,
            storyToUse,
            currentSeqNum,
            currentSequence
        });

        const seqLengthEntry = {
            ...lengthPlan,
            actualPlannedScenes: newScenes.length,
            plannedAt: Date.now()
        };

        if (isPrefetch) {
            return {
                scenes: { [`${seqIdx}`]: newScenes },
                length_control: {
                    sequences: { [`${seqIdx}`]: seqLengthEntry }
                }
            };
        }

        const nextStory = ctx.setStory((prev) => {
            const prevLengthCtrl = asRecord(prev.length_control);
            const updatedLengthControl = {
                ...prevLengthCtrl,
                sequences: {
                    ...asRecord(prevLengthCtrl.sequences),
                    [`${seqIdx}`]: seqLengthEntry
                }
            };
            const cleanedBeats = { ...asRecord(prev.beats) };
            const cleanedProse = { ...asRecord(prev.prose) };
            Object.keys(cleanedBeats).forEach((k) => {
                if (k.startsWith(`${seqIdx}-`) || k === `${seqIdx}`) delete cleanedBeats[k];
            });
            Object.keys(cleanedProse).forEach((k) => {
                if (k.startsWith(`${seqIdx}-`) || k === `${seqIdx}`) delete cleanedProse[k];
            });
            const nextScenes = {
                ...asRecord(prev.scenes),
                [`${seqIdx}`]: newScenes
            };
            const nextMemory = pruneStoryMemoryForSequence(
                prev.story_memory,
                seqIdx,
                resolveSequenceParentAct(currentSequence, seqIdx, formOf(prev))
            );
            const nextSoFar = renderStorySoFar(nextMemory, {
                ...prev,
                scenes: nextScenes,
                prose: cleanedProse
            });
            return {
                ...prev,
                // The episode plan the planner just used, kept so prose follows the same one.
                ...applySerialSequencePlan(prev as Partial<Story>, serialPlan),
                length_control: updatedLengthControl,
                scenes: nextScenes,
                beats: cleanedBeats,
                prose: cleanedProse,
                story_memory: nextMemory,
                story_so_far: nextSoFar
            };
        });

        const nextId = asString(nextStory.id);
        if (nextId) {
            try {
                await storyStore.saveStory(nextId, nextStory);
            } catch (saveErr) {
                console.warn('Failed saving scenes to store:', saveErr);
            }
        }

        ctx.showToast(
            `Planned ${newScenes.length} scenes for Sequence ${currentSeqNum} (${lengthPlan.sceneRegister.name} register)`,
            'success'
        );
        if (isAutopilot) return nextStory;
        return undefined;
    } catch (err) {
        // A Stop press is not a failure: leave quietly.
        if (isModelStop(err)) throw err;
        console.error(err);
        ctx.showToast(`Error generating scenes: ${extractErrorMessage(err)}`, 'error');
        if (isAutopilot) throw err;
        return undefined;
    } finally {
        if (!isAutopilot && !isPrefetch) ctx.setLoading(false);
    }
}
