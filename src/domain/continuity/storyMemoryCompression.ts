/**
 * @module domain/continuity/storyMemoryCompression
 * Detects fully drafted sequences and acts that still need compressed summaries in
 * `story_memory`.
 */

import { formOf } from '@/domain/story';
import {
    ensureStoryMemory,
    resolveSequenceParentAct
} from './storyMemoryCore';
import { getSeqScenesFromStory, isSequenceFullyDrafted } from './storyMemoryMutations';

/**
 * Finds sequence indices whose planned scenes are all drafted but lack an up-to-date
 * compressed sequence summary in `story_memory.sequences`.
 */
export function findCompletedUnsummarizedSequences(
    story: Record<string, unknown>,
    memoryInput: unknown
): number[] {
    const memory = ensureStoryMemory(memoryInput);
    const sequences = Array.isArray(story?.sequences) ? (story.sequences as Record<string, unknown>[]) : [];
    const pending: number[] = [];

    for (let seqIdx = 0; seqIdx < sequences.length; seqIdx++) {
        const seqScenes = getSeqScenesFromStory(story, seqIdx);
        if (seqScenes.length === 0) continue;
        if (!isSequenceFullyDrafted(story, seqIdx)) continue;

        const existing = memory.sequences[String(seqIdx)];
        if (!existing || !existing.summary || existing.sceneCount !== seqScenes.length) {
            pending.push(seqIdx);
        }
    }
    return pending;
}

/**
 * Finds Act numbers whose member sequences are all drafted and summarized in
 * `story_memory.sequences`, but which do not yet have a locked summary in `story_memory.acts`.
 */
export function findCompletedUnsummarizedActs(
    story: Record<string, unknown>,
    memoryInput: unknown
): number[] {
    const memory = ensureStoryMemory(memoryInput);
    const sequences = Array.isArray(story?.sequences) ? (story.sequences as Record<string, unknown>[]) : [];
    if (sequences.length === 0) return [];

    const seqsByAct = new Map<number, number[]>();
    sequences.forEach((seq, seqIdx) => {
        const actNum = resolveSequenceParentAct(seq, seqIdx, formOf(story));
        const list = seqsByAct.get(actNum) || [];
        list.push(seqIdx);
        seqsByAct.set(actNum, list);
    });

    const pendingActs: number[] = [];
    for (const [actNum, seqIndices] of seqsByAct.entries()) {
        if (seqIndices.length === 0) continue;
        if (memory.acts[String(actNum)]?.summary) continue;

        const allSequencesSummarized = seqIndices.every((seqIdx) => {
            if (!isSequenceFullyDrafted(story, seqIdx)) return false;
            const seqScenes = getSeqScenesFromStory(story, seqIdx);
            const seqSummary = memory.sequences[String(seqIdx)];
            return Boolean(seqSummary?.summary && seqSummary.sceneCount === seqScenes.length);
        });
        if (allSequencesSummarized) {
            pendingActs.push(actNum);
        }
    }

    return pendingActs.sort((a, b) => a - b);
}
