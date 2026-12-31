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
import { clearSceneMemoryVectors } from '@/services/rag';
import { storyStore } from '@/services/storage';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { bookendsWanted, clearBookends, planDestination, planSpine } from './bookendPipeline';
import { markRestorePoint } from './restorePoint';
import { retrievePlannerCanon } from './sceneMemoryAssembly';
import { replanFrom } from './replanFrom';
import { planFormSequences } from './sequencePlanning';
import { reportStepDone, reportStepFailure } from './stepNotices';

export interface GenerateSequencesOptions {
    /** Re-weave only this act's sequences while preserving earlier acts' sequences, scenes, and prose. */
    onlyActNumber?: number;
}

function pruneFromSequenceIndex<T>(
    map: Record<string, T> | undefined,
    firstSeqIdx: number,
    keyToSeqIdx: (key: string) => number | null
): Record<string, T> {
    const out: Record<string, T> = {};
    for (const [key, val] of Object.entries(asRecord(map))) {
        const idx = keyToSeqIdx(key);
        if (idx === null || idx < firstSeqIdx) {
            out[key] = val as T;
        }
    }
    return out;
}

/** TIER 3.1 & 3.2 Standalone Sequence Weaver (re-weaves all sequences or a single act's sequences onto existing Acts). */
export async function generateSequences(
    ctx: PipelineRuntimeContext,
    currentStory?: PipelineStory | null,
    isAutopilot = false,
    options: GenerateSequencesOptions = {}
): Promise<PipelineStory | undefined> {
    const storyToUse = currentStory || ctx.getStory();
    if (asArray(storyToUse.acts).length === 0) {
        ctx.showToast('Weave acts and sequences first', 'warning', {
            goTo: 'structure'
        });
        return undefined;
    }

    const form = formOf(storyToUse);
    const onlyActNumber = options.onlyActNumber;
    const targetFormAct =
        onlyActNumber !== undefined
            ? form.acts.find((a) => a.number === onlyActNumber)
            : undefined;
    if (onlyActNumber !== undefined && !targetFormAct) {
        ctx.showToast(`Act ${onlyActNumber} is not in this story form`, 'warning', {
            goTo: 'structure'
        });
        return undefined;
    }

    ctx.setLoading(true);
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 3,
        elementType: 'sequence',
        title: targetFormAct
            ? `Act ${targetFormAct.number} Sequences`
            : `${storySequenceCount(ctx.getStory())}-Sequence Framework`,
        startedAt: Date.now()
    });
    ctx.setLoadingStep(
        targetFormAct ? `Planning Act ${targetFormAct.number} sequences` : 'Planning the sequences'
    );

    try {
        const firstSeqIdx = targetFormAct ? targetFormAct.sequences[0].number - 1 : 0;
        const parseNumericKey = (key: string): number | null => {
            const m = /^(\d+)(?:$|-)/.exec(key);
            return m ? parseInt(m[1], 10) : null;
        };

        const replan = targetFormAct ? null : await replanFrom(ctx, 'sequences');
        if (targetFormAct) {
            await markRestorePoint(ctx, `Before re-weaving Act ${targetFormAct.number} sequences`, storyToUse);
        }
        const workingCtx = replan ? replan.ctx : ctx;

        // Bookends: keep the fixed points the acts were built on, and anchor the sequences again on full re-weave.
        if (!targetFormAct) {
            if (!bookendsWanted()) await clearBookends(ctx);
            else if (storyBookends(ctx.getStory()) || (await planDestination(workingCtx))) {
                await planSpine(workingCtx);
            }
            ctx.setLoadingStep('Planning the sequences');
        }

        const liveForSeq = workingCtx.getStory() || storyToUse;
        const threads = asArray<Record<string, unknown>>(liveForSeq.threads);
        const threadSummary = threads.map((t) => asString(t.name)).filter(Boolean).join(' ');
        const actWorldDevs = asArray<Record<string, unknown>>(liveForSeq.acts)
            .map((a) => asString(a.world_building_developments))
            .filter(Boolean)
            .join(' ');
        const seqLoreQuery = `Sequence Architecture Objectives: ${asString(liveForSeq.concept)} ${asString(liveForSeq.heart_of_the_dilemma)} ${asString(liveForSeq.core_thematic_argument)} ${threadSummary} ${actWorldDevs}`.trim();
        const seqLoreDocs = await retrievePlannerCanon(workingCtx, liveForSeq, seqLoreQuery, {
            excludeGlobalStatusQuo: true
        });
        const seqLoreBlocks = formatLoreForPrompt(
            asString(liveForSeq.world_primer) || null,
            seqLoreDocs
        );

        const plannedSequences = await planFormSequences(workingCtx, {
            context: liveForSeq,
            isAutopilot,
            loreBlocks: seqLoreBlocks,
            ...(targetFormAct ? { onlyActNumber: targetFormAct.number } : {})
        });

        const nextStory = ctx.setStory((prev) => {
            if (!targetFormAct) {
                return {
                    ...replan!.clear(prev),
                    sequences: normalizeSequences(plannedSequences, formOf(prev)),
                    sequence_draft: undefined,
                    scenes: {},
                    beats: {},
                    prose: {},
                    // Nothing is written yet, so there is nothing to sum up.
                    story_so_far: '',
                    story_memory: createEmptyStoryMemory()
                };
            }
            const keptScenes = pruneFromSequenceIndex(
                asRecord(prev.scenes),
                firstSeqIdx,
                parseNumericKey
            );
            const keptBeats = pruneFromSequenceIndex(
                asRecord(prev.beats),
                firstSeqIdx,
                parseNumericKey
            );
            const keptProse = pruneFromSequenceIndex(
                asRecord(prev.prose),
                firstSeqIdx,
                parseNumericKey
            );
            const hasEarlierProse = Object.keys(keptProse).length > 0;
            return {
                ...prev,
                sequences: normalizeSequences(plannedSequences, formOf(prev)),
                sequence_draft: undefined,
                scenes: keptScenes,
                beats: keptBeats,
                prose: keptProse,
                ...(hasEarlierProse
                    ? {}
                    : { story_so_far: '', story_memory: createEmptyStoryMemory() })
            };
        });

        const nextId = asString(nextStory.id);
        if (nextId) {
            await storyStore.saveStory(nextId, nextStory);
        }
        if (replan) {
            await replan.forget();
        } else if (firstSeqIdx === 0) {
            await clearSceneMemoryVectors(asString(storyToUse.id)).catch((err) =>
                console.warn('Scene recall cleanup skipped:', err)
            );
        }
        if (!isAutopilot) {
            reportStepDone(
                ctx,
                targetFormAct
                    ? `Act ${targetFormAct.number} sequences planned`
                    : 'Sequences planned',
                'structure'
            );
        }
        return nextStory;
    } catch (e) {
        // Autopilot says why it stopped itself.
        if (!isAutopilot) reportStepFailure(ctx, 'Sequences not planned', e);
        throw e;
    } finally {
        if (!isAutopilot) ctx.setLoading(false);
    }
}
