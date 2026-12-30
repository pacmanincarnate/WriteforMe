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
    auditScenePlanCoherence,
    ensureCharacter,
    formOf,
    formSequenceCount,
    getRevealSeq,
    parseActNumber,
    withScenesAddedMeanwhile
} from '@/domain/story';
import {
    renderStorySoFar
} from '@/domain/continuity';
import { rollbackStoryForSequence } from '@/domain/lifecycle';
import { applySerialSequencePlan } from '@/domain/serial';
import { PROMPTS } from '@/prompts';
import { deleteSceneMemoryVectorsForSequence } from '@/services/rag';
import { storyStore } from '@/services/storage';
import type { CastMember, SceneBlueprint, Story } from '@/types';
import {
    asArray,
    asRecord,
    asString,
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
import { reportStepDone, reportStepFailure } from './stepNotices';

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
        await markRestorePoint(ctx, `Before re-weaving the scenes of Sequence ${seqIdx + 1}`, storyToUse);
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
            startedAt: Date.now()
        });
        ctx.setGeneratingSceneKey?.(`${seqIdx}`);
        ctx.setLoadingStep(`Planning the scenes of Sequence ${currentSeqNum}`);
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
            gateFn: async (genOutput, parsedData) => {
                const liveNow = liveStoryFn() as PipelineStory;
                const errors = auditScenePlanCoherence(
                    (parsedData?.scenes || []) as Array<Record<string, unknown>>,
                    liveNow,
                    currentSeqNum,
                    form
                );
                if (currentSeqNum === formSequenceCount(form)) {
                    const contractErrors = await auditTextAgainstContract(
                        ctx,
                        liveNow,
                        genOutput,
                        'plan'
                    );
                    errors.push(...contractErrors);
                }
                return errors;
            },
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
            const rolledBack = rollbackStoryForSequence(
                prev as Record<string, unknown>,
                seqIdx
            ) as PipelineStory;
            const prevCast = asArray<CastMember>(rolledBack.cast);
            const nextCast = [...prevCast];
            const seqSpawnCoord = `${currentSeqNum}.0`;
            for (const sc of newScenes) {
                const rec = asRecord(sc);
                const present =
                    asArray(rec.characters_present).length > 0
                        ? asArray(rec.characters_present)
                        : asArray(rec.cast_ids);
                for (const cid of present) {
                    ensureCharacter(cid, nextCast, seqSpawnCoord);
                }
            }
            const prevLengthCtrl = asRecord(rolledBack.length_control);
            const updatedLengthControl = {
                ...prevLengthCtrl,
                sequences: {
                    ...asRecord(prevLengthCtrl.sequences),
                    [`${seqIdx}`]: seqLengthEntry
                }
            };
            const nextScenes = {
                ...asRecord(rolledBack.scenes),
                // Autopilot only plans a sequence that was empty: anything in it now is the author's.
                [`${seqIdx}`]: isAutopilot
                    ? withScenesAddedMeanwhile(
                          newScenes,
                          asRecord(prev.scenes)[`${seqIdx}`],
                          currentSeqNum
                      )
                    : newScenes
            };
            const nextSoFar = renderStorySoFar(rolledBack.story_memory, {
                ...rolledBack,
                scenes: nextScenes
            });
            return {
                ...rolledBack,
                ...(nextCast.length > prevCast.length ? { cast: nextCast } : {}),
                ...applySerialSequencePlan(rolledBack as Partial<Story>, serialPlan),
                length_control: updatedLengthControl,
                scenes: nextScenes,
                story_so_far: nextSoFar
            };
        });

        const nextId = asString(nextStory.id);
        if (nextId) {
            try {
                await deleteSceneMemoryVectorsForSequence(nextId, seqIdx);
            } catch (vecErr) {
                console.warn('Scene vector cleanup skipped:', vecErr);
            }
            try {
                await storyStore.saveStory(nextId, nextStory);
            } catch (saveErr) {
                console.warn('Failed saving scenes to store:', saveErr);
            }
        }

        if (!isAutopilot) {
            reportStepDone(ctx, `${newScenes.length} scenes planned for Sequence ${currentSeqNum}`, 'structure');
        }
        if (isAutopilot) return nextStory;
        return undefined;
    } catch (err) {
        if (isModelStop(err)) throw err;
        // Autopilot says why it stopped itself.
        if (isAutopilot) throw err;
        reportStepFailure(ctx, 'Scenes not planned', err);
        return undefined;
    } finally {
        if (!isAutopilot && !isPrefetch) ctx.setLoading(false);
    }
}
