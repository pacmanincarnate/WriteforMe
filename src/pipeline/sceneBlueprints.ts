/**
 * @module pipeline/sceneBlueprints
 * Tier 4.1–4.4 Scene Planner orchestrator: plans scene blueprints for a sequence
 * via `runAgentWithEscalation` with unified Scene Reviewer + surgical repair,
 * blind-until-reveal secret checks, and upstream place-name audit.
 */

import { isModelStop } from '@/services/llm';
import { markRestorePoint } from './restorePoint';
import { NARRATIVE_MODES, type NarrativeModeDefinition } from '@/config';
import {
    actForSequence,
    activeBookSecrets,
    ensureCharacter,
    formOf,
    formSequenceCount,
    getRevealSeq,
    parseActNumber
} from '@/domain/story';
import {
    pruneStoryMemoryForSequence,
    renderStorySoFar,
    resolveSequenceParentAct
} from '@/domain/continuity';
import { applySerialSequencePlan } from '@/domain/serial';
import { PROMPTS } from '@/prompts';
import { storyStore } from '@/services/storage';
import type { CastMember, SceneBlueprint, Story } from '@/types';
import {
    asArray,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runAgentWithEscalation } from './escalation';
import { scenePlannerFormat, sceneReviewFormat } from './plannerFormats';
import { auditSceneUpstreamPlaceNames } from './sceneBlueprintAudits';
import { parseSceneBlueprints } from './sceneBlueprintParser';
import {
    buildScenePlannerAttemptPrompt,
    buildScenePlannerPromptContext
} from './sceneBlueprintPromptBuilder';
import { auditTextAgainstContract } from './seriesPipeline';

export interface PrefetchScenesResult {
    scenes: Record<string, SceneBlueprint[]>;
    length_control: {
        sequences: Record<string, Record<string, unknown>>;
    };
}

/** TIER 4.1–4.4: Plans scene blueprints for a sequence with unified review, surgical repair, and name audits. */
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
    const activeActNum = parseActNumber(
        currentSequence.parent_act,
        actForSequence(seqIdx + 1, formOf(storyToUse))
    );

    if (!isPrefetch) {
        ctx.setLoading(true);
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 3,
            elementType: 'sequence',
            actNumber: activeActNum,
            seqIdx,
            seqNumber: currentSeqNum,
            seqTitle: asString(currentSequence.title) || `Sequence ${seqIdx + 1}`,
            title: `Sequence ${currentSeqNum}: ${asString(currentSequence.title)}`,
            subStep: 'Planning Scene Blueprints (Tier 4.1–4.4)',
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

        const liveStoryFn = () => (ctx.getStory() || storyToUse) as Partial<Story> & Record<string, unknown>;
        const sharedContextFn = () =>
            buildScenePlannerAttemptPrompt({
                ctx,
                storyToUse: liveStoryFn() as PipelineStory,
                seqIdx,
                currentSequence,
                currentSeqNum,
                context: promptContext
            });

        const liveInitial = liveStoryFn();
        const threads = asArray<Record<string, unknown>>(liveInitial.threads).map((t) => ({
            id: asString(t.id),
            name: asString(t.name)
        }));
        const castNames = asArray<CastMember>(liveInitial.cast)
            .map((c) => asString(c.name))
            .filter(Boolean);
        const form = formOf(liveInitial);
        const hasRevealsDue = activeBookSecrets(liveInitial).some(
            (sec) => getRevealSeq(sec, form) === currentSeqNum
        );

        const formatArgs = {
            seqNumber: currentSeqNum,
            idealScenes: lengthPlan.idealScenes,
            floor: lengthPlan.floor,
            rangeMin: lengthPlan.rangeMin,
            rangeMax: lengthPlan.rangeMax,
            threads,
            castNames,
            hasRevealsDue
        };

        const escalationResult = await runAgentWithEscalation<{
            scenes: Array<SceneBlueprint & Record<string, unknown>>;
        }>(ctx, {
            tierName: 'Scene Agent',
            modelSize: 'dev',
            isAutopilot,
            activeActNum,
            context: {
                ...liveInitial,
                cast: liveInitial.cast,
                secret_vault: liveInitial.secret_vault,
                length_floor: lengthPlan.floor,
                length_max: lengthPlan.rangeMax,
                sequence_number: currentSeqNum,
                enforceRichSceneSchema: true,
                story: liveInitial
            },
            generatorPromptFn: () => `${sharedContextFn()}

${scenePlannerFormat(formatArgs)}

BEGIN PLANNING SCENES FOR SEQUENCE ${currentSeqNum}`,
            systemPrompt: PROMPTS.scenePlannerAgent,
            reviewerSystemPrompt: PROMPTS.sceneReview,
            reviewerPromptFn: (genOutput) => `${sharedContextFn()}

${sceneReviewFormat({
    seqNumber: currentSeqNum,
    floor: lengthPlan.floor,
    rangeMax: lengthPlan.rangeMax,
    threads
})}

<generated_scenes>
${genOutput}
</generated_scenes>

BEGIN SCENE BLUEPRINT CRITIQUE REVIEW`,
            surgicalContextFn: () => `${sharedContextFn()}

${scenePlannerFormat(formatArgs)}`,
            parserFn: (raw) => ({
                scenes: parseSceneBlueprints({
                    rawText: raw,
                    storyToUse: liveStoryFn() as PipelineStory,
                    seqIdx,
                    currentSeqNum,
                    allNarrativeModes
                })
            }),
            gateFn:
                currentSeqNum === formSequenceCount(form)
                    ? (genOutput) =>
                          auditTextAgainstContract(
                              ctx,
                              liveStoryFn() as PipelineStory,
                              genOutput,
                              'plan'
                          )
                    : undefined,
            spawningContext: `Sequence ${currentSeqNum} Scene Blueprints`,
            parentTierFailFn: async (reasons) => {
                ctx.setFeedbackLedger((prev) => ({
                    ...prev,
                    'Sequence Agent': reasons
                }));
            }
        });

        let newScenes = escalationResult.parsedData.scenes || [];
        if (newScenes.length < targetFloor) {
            throw new Error(
                `Scene planning underflow: Generated ${newScenes.length} scenes, but at least ${targetFloor} are required.`
            );
        }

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
            const prevCast = asArray<CastMember>(prev.cast);
            const nextCast = [...prevCast];
            for (const sc of newScenes) {
                const rec = asRecord(sc);
                const present =
                    asArray(rec.characters_present).length > 0
                        ? asArray(rec.characters_present)
                        : asArray(rec.cast_ids);
                for (const cid of present) {
                    ensureCharacter(cid, nextCast);
                }
            }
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
                ...(nextCast.length > prevCast.length ? { cast: nextCast } : {}),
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
        if (isModelStop(err)) throw err;
        console.error(err);
        ctx.showToast(`Error generating scenes: ${extractErrorMessage(err)}`, 'error');
        if (isAutopilot) throw err;
        return undefined;
    } finally {
        if (!isAutopilot && !isPrefetch) ctx.setLoading(false);
    }
}
