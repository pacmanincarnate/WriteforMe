/**
 * @module pipeline/storySoFar
 * Telescoping Pyramid "Story So Far" compression orchestrator:
 * - Backfills missing causal scene deltas from drafted scenes / event log
 * - Compresses completed sequences via Sequence Compressor Agent (`PROMPTS.sequenceCompressorAgent`)
 * - Compresses completed acts via Act Compressor Agent (`PROMPTS.actCompressorAgent`)
 * - Synchronizes `story_memory` and renders compact `story.story_so_far`
 */

import {
    buildFallbackSceneDelta,
    ensureStoryMemory,
    extractProseText,
    findCompletedUnsummarizedActs,
    findCompletedUnsummarizedSequences,
    renderStorySoFar,
    resolveSequenceParentAct,
    sanitizeScenePlotDelta,
    upsertSceneMemoryDelta
} from '@/domain/continuity';
import { sweepDuplicateEntitiesAtSequenceBoundary } from '@/domain/memory';
import { formOf, parseActNumber } from '@/domain/story';
import { storyStore } from '@/services/storage';
import type { StoryMemory, UnifiedStoryMemory } from '@/types';
import { countWords } from '@/utils';
import {
    asArray,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { condenseDueCastEvents } from './castDigest';
import {
    backfillDraftedSceneDeltas,
    compressCompletedAct,
    compressCompletedSequence,
    getScenesListForSeq
} from './storySoFarCompression';

export {
    backfillDraftedSceneDeltas,
    compressCompletedAct,
    compressCompletedSequence
} from './storySoFarCompression';
/**
 * Runs post-scene telescoping synchronization:
 * 1. Ensures the just-drafted scene (and any unindexed prior drafted scenes) has a delta in `story_memory`.
 * 2. Compresses any completed sequences missing a sequence summary.
 * 3. Compresses any completed acts whose sequences are all summarized.
 * 4. Renders `story.story_so_far` and commits both fields via `ctx.setStory`.
 */
export async function syncStorySoFarAfterScene(
    ctx: PipelineRuntimeContext,
    currentStory: PipelineStory,
    sequenceIndex: number,
    sceneIdx: number,
    options: { isAutopilot?: boolean; sceneSynopsis?: string } = {}
): Promise<PipelineStory> {
    const isAutopilot = Boolean(options.isAutopilot);
    let workingStory: PipelineStory = { ...currentStory };
    let memory = ensureStoryMemory(workingStory.story_memory);

    const sequences = asArray<Record<string, unknown>>(workingStory.sequences);
    const seqObj = sequences[sequenceIndex];
    const seqScenes = getScenesListForSeq(workingStory, sequenceIndex);
    const sceneObj = asRecord(seqScenes[sceneIdx] || {});
    const proseMap = asRecord(workingStory.prose);
    const key = `${sequenceIndex}-${sceneIdx}`;
    const proseText = extractProseText(proseMap[key] || proseMap[`${sequenceIndex}-0-${sceneIdx}`]);

    if (proseText) {
        const providedSynopsis = sanitizeScenePlotDelta(asString(options.sceneSynopsis));
        const existingSynopsis = memory.scenes[key]?.synopsis;
        const effectiveSynopsis =
            providedSynopsis.length >= 15
                ? providedSynopsis
                : existingSynopsis || buildFallbackSceneDelta(sceneObj, sequenceIndex, sceneIdx, proseText);

        memory = upsertSceneMemoryDelta(memory, {
            key,
            seqIdx: sequenceIndex,
            sceneIdx,
            sceneNumber:
                asString(sceneObj.number) ||
                `${Number(seqObj?.number || sequenceIndex + 1)}.${sceneIdx + 1}`,
            title: asString(sceneObj.title) || `Scene ${sequenceIndex + 1}.${sceneIdx + 1}`,
            synopsis: effectiveSynopsis,
            parentAct: resolveSequenceParentAct(seqObj, sequenceIndex, formOf(workingStory)),
            totalScenesInSeq: seqScenes.length
        });
    }

    memory = backfillDraftedSceneDeltas(workingStory, memory);
    workingStory = { ...workingStory, story_memory: memory };

    const pendingSeqs = findCompletedUnsummarizedSequences(workingStory, memory);
    for (const doneSeqIdx of pendingSeqs) {
        const doneSeqObj = sequences[doneSeqIdx];
        const doneSeqNum = Number(doneSeqObj?.number) || doneSeqIdx + 1;
        const doneParentAct = resolveSequenceParentAct(doneSeqObj, doneSeqIdx, formOf(workingStory));
        const doneScenes = getScenesListForSeq(workingStory, doneSeqIdx);
        const summary = await compressCompletedSequence(ctx, workingStory, doneSeqIdx, isAutopilot);
        if (summary) {
            memory = {
                ...memory,
                sequences: {
                    ...memory.sequences,
                    [String(doneSeqIdx)]: {
                        seqIdx: doneSeqIdx,
                        seqNumber: doneSeqNum,
                        parentAct: doneParentAct,
                        title: asString(doneSeqObj?.title) || `Sequence ${doneSeqNum}`,
                        summary,
                        sceneCount: doneScenes.length,
                        updatedAt: Date.now()
                    }
                }
            };
            if (memory.manualBaseText) {
                delete memory.manualBaseText;
            }
            workingStory = { ...workingStory, story_memory: memory };
        }
        const unifiedMem = workingStory.memory as UnifiedStoryMemory | undefined;
        if (unifiedMem && unifiedMem.version === 1) {
            sweepDuplicateEntitiesAtSequenceBoundary(
                unifiedMem,
                workingStory.epistemic_graph as {
                    propositions?: Record<string, { subject_id: string; object_id: string }>;
                } | null
            );
        }
    }

    const pendingActs = findCompletedUnsummarizedActs(workingStory, memory);
    const actsArr = asArray<Record<string, unknown>>(workingStory.acts);
    for (const doneActNum of pendingActs) {
        const actObj = actsArr.find(
            (a, idx) => parseActNumber(a?.number != null ? a.number : idx + 1, idx + 1) === doneActNum
        );
        const summary = await compressCompletedAct(ctx, workingStory, doneActNum, isAutopilot);
        if (summary) {
            memory = {
                ...memory,
                acts: {
                    ...memory.acts,
                    [String(doneActNum)]: {
                        actNumber: doneActNum,
                        title: asString(actObj?.title) || `Act ${doneActNum}`,
                        summary,
                        updatedAt: Date.now()
                    }
                }
            };
            workingStory = { ...workingStory, story_memory: memory };
        }
        const unifiedMem = workingStory.memory as UnifiedStoryMemory | undefined;
        if (unifiedMem && unifiedMem.version === 1) {
            sweepDuplicateEntitiesAtSequenceBoundary(
                unifiedMem,
                workingStory.epistemic_graph as {
                    propositions?: Record<string, { subject_id: string; object_id: string }>;
                } | null
            );
        }
    }

    const renderedSoFar = renderStorySoFar(memory, workingStory);
    const committedStory = ctx.setStory((prev) => ({
        ...prev,
        ...(workingStory.memory !== undefined ? { memory: workingStory.memory } : {}),
        ...(workingStory.epistemic_graph !== undefined ? { epistemic_graph: workingStory.epistemic_graph } : {}),
        story_memory: memory,
        story_so_far: renderedSoFar
    }));

    return condenseDueCastEvents(
        ctx,
        {
            ...workingStory,
            ...committedStory,
            story_memory: memory,
            story_so_far: renderedSoFar
        },
        isAutopilot
    );
}

/**
 * Rebuilds and compresses the entire `story_so_far` hierarchy from drafted scenes on demand
 * (for cleaning up existing in-progress novels with oversized tactical handoff logs).
 */
export async function rebuildStorySoFar(
    ctx: PipelineRuntimeContext,
    targetStory?: PipelineStory | null,
    isAutopilot = false
): Promise<PipelineStory> {
    const baseStory = targetStory || ctx.getStory();
    const beforeWords = countWords(asString(baseStory?.story_so_far));

    const proseMap = asRecord(baseStory?.prose);
    const hasDrafted = Object.values(proseMap).some((p) => Boolean(extractProseText(p)));
    if (!hasDrafted) {
        ctx.showToast?.('Draft at least one scene before compressing Story So Far.', 'info');
        return baseStory;
    }

    if (!isAutopilot) ctx.setLoading(true);
    ctx.setLoadingStep('Rebuilding & compressing Story So Far memory...');

    try {
        const existingMem = ensureStoryMemory(baseStory.story_memory);
        const freshBase: StoryMemory = {
            acts: {},
            sequences: {},
            scenes: existingMem.scenes,
            ...(existingMem.lastHandoffDossier
                ? { lastHandoffDossier: existingMem.lastHandoffDossier }
                : {})
        };
        let memory = backfillDraftedSceneDeltas(baseStory, freshBase);
        let workingStory: PipelineStory = { ...baseStory, story_memory: memory };

        const sequences = asArray<Record<string, unknown>>(workingStory.sequences);
        const actsArr = asArray<Record<string, unknown>>(workingStory.acts);

        const pendingSeqs = findCompletedUnsummarizedSequences(workingStory, memory);
        for (const seqIdx of pendingSeqs) {
            const seqObj = sequences[seqIdx];
            const seqNum = Number(seqObj?.number) || seqIdx + 1;
            const parentAct = resolveSequenceParentAct(seqObj, seqIdx, formOf(workingStory));
            const seqScenes = getScenesListForSeq(workingStory, seqIdx);
            const summary = await compressCompletedSequence(ctx, workingStory, seqIdx, isAutopilot);
            if (summary) {
                memory = {
                    ...memory,
                    sequences: {
                        ...memory.sequences,
                        [String(seqIdx)]: {
                            seqIdx,
                            seqNumber: seqNum,
                            parentAct,
                            title: asString(seqObj?.title) || `Sequence ${seqNum}`,
                            summary,
                            sceneCount: seqScenes.length,
                            updatedAt: Date.now()
                        }
                    }
                };
                workingStory = { ...workingStory, story_memory: memory };
            }
        }

        const pendingActs = findCompletedUnsummarizedActs(workingStory, memory);
        for (const actNum of pendingActs) {
            const actObj = actsArr.find(
                (a, idx) => parseActNumber(a?.number != null ? a.number : idx + 1, idx + 1) === actNum
            );
            const summary = await compressCompletedAct(ctx, workingStory, actNum, isAutopilot);
            if (summary) {
                memory = {
                    ...memory,
                    acts: {
                        ...memory.acts,
                        [String(actNum)]: {
                            actNumber: actNum,
                            title: asString(actObj?.title) || `Act ${actNum}`,
                            summary,
                            updatedAt: Date.now()
                        }
                    }
                };
                workingStory = { ...workingStory, story_memory: memory };
            }
        }

        const nextSoFar = renderStorySoFar(memory, workingStory);
        const afterWords = countWords(nextSoFar);

        const committed = ctx.setStory((prev) => ({
            ...prev,
            story_memory: memory,
            story_so_far: nextSoFar
        }));

        const committedId = asString(committed.id);
        if (committedId) {
            try {
                await storyStore.saveStory(committedId, committed);
            } catch (saveErr) {
                console.warn('[rebuildStorySoFar] Failed persisting compressed story_so_far:', saveErr);
            }
        }

        ctx.showToast(
            beforeWords > afterWords && beforeWords > 0
                ? `Compressed Story So Far from ${beforeWords.toLocaleString()} to ${afterWords.toLocaleString()} words!`
                : `Rebuilt Story So Far (${afterWords.toLocaleString()} words).`,
            'success'
        );

        return committed;
    } catch (err) {
        const msg = extractErrorMessage(err);
        console.error('[rebuildStorySoFar] Compression failed:', err);
        ctx.showToast(`Failed compressing Story So Far: ${msg}`, 'error');
        return baseStory;
    } finally {
        if (!isAutopilot) {
            ctx.setLoading(false);
            ctx.setLoadingStep('');
        }
    }
}
