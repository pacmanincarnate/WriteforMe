/**
 * @module domain/continuity/storyMemoryMutations
 * Scene delta upsert with stale summary invalidation, sequence pruning, and
 * drafted-prose completeness detection.
 */

import type { StoryMemory, StoryMemorySceneEntry } from '@/types';
import {
    ensureStoryMemory,
    extractProseText,
    sanitizeScenePlotDelta,
    sceneRecallFields
} from './storyMemoryCore';

/**
 * Inserts or overwrites a keyed scene delta in `story_memory` and invalidates any stale
 * sequence/act summaries that depended on that sequence when a scene is rewritten or added.
 */
export function upsertSceneMemoryDelta(
    memoryInput: unknown,
    entry: Omit<StoryMemorySceneEntry, 'updatedAt'> & {
        parentAct: number;
        totalScenesInSeq: number;
    }
): StoryMemory {
    const memory = ensureStoryMemory(memoryInput);
    const cleanSynopsis = sanitizeScenePlotDelta(entry.synopsis);
    if (!cleanSynopsis) return memory;

    const nextScenes: Record<string, StoryMemorySceneEntry> = {
        ...memory.scenes,
        [entry.key]: {
            key: entry.key,
            seqIdx: entry.seqIdx,
            sceneIdx: entry.sceneIdx,
            sceneNumber: entry.sceneNumber,
            title: entry.title,
            synopsis: cleanSynopsis,
            updatedAt: Date.now(),
            // A later upsert of the same scene (the Story So Far sync) keeps what the Archivist recorded.
            ...sceneRecallFields((memory.scenes[entry.key] ?? {}) as unknown as Record<string, unknown>),
            ...sceneRecallFields(entry as unknown as Record<string, unknown>)
        }
    };

    const nextSequences = { ...memory.sequences };
    const nextActs = { ...memory.acts };
    const seqKey = String(entry.seqIdx);
    const actKey = String(entry.parentAct);

    // If this sequence was already compressed (e.g., user force-rewrote a scene or added a scene),
    // invalidate the sequence summary and its parent act summary so they re-compress cleanly.
    if (nextSequences[seqKey] || nextActs[actKey]) {
        delete nextSequences[seqKey];
        delete nextActs[actKey];
    }

    return {
        ...memory,
        acts: nextActs,
        sequences: nextSequences,
        scenes: nextScenes
    };
}

/**
 * Prunes all `story_memory` entries belonging to `seqIdx` and invalidates its parent Act
 * summary (used when re-weaving scenes for a sequence).
 */
export function pruneStoryMemoryForSequence(
    memoryInput: unknown,
    sequenceIndex: number,
    parentAct: number
): StoryMemory {
    const memory = ensureStoryMemory(memoryInput);
    const prefix = `${sequenceIndex}-`;
    const nextScenes: Record<string, StoryMemorySceneEntry> = {};
    Object.entries(memory.scenes).forEach(([k, v]) => {
        if (!k.startsWith(prefix)) {
            nextScenes[k] = v;
        }
    });
    const nextSequences = { ...memory.sequences };
    delete nextSequences[String(sequenceIndex)];

    const nextActs = { ...memory.acts };
    delete nextActs[String(parentAct)];

    return {
        ...memory,
        acts: nextActs,
        sequences: nextSequences,
        scenes: nextScenes
    };
}

/** Helper to read the scene array for a sequence index from `story.scenes`. */
export function getSeqScenesFromStory(story: Record<string, unknown>, seqIdx: number): Record<string, unknown>[] {
    const scenesMap =
        story?.scenes && typeof story.scenes === 'object'
            ? (story.scenes as Record<string, unknown>)
            : {};
    const raw =
        scenesMap[`${seqIdx}`] ||
        scenesMap[`${seqIdx}-0`] ||
        scenesMap[`0-${seqIdx}`];
    return Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
}

/** Checks whether every planned scene in `seqIdx` currently has drafted prose. */
export function isSequenceFullyDrafted(story: Record<string, unknown>, sequenceIndex: number): boolean {
    const seqScenes = getSeqScenesFromStory(story, sequenceIndex);
    if (seqScenes.length === 0) return false;
    const proseMap =
        story?.prose && typeof story.prose === 'object'
            ? (story.prose as Record<string, unknown>)
            : {};
    for (let sIdx = 0; sIdx < seqScenes.length; sIdx++) {
        const proseEntry = proseMap[`${sequenceIndex}-${sIdx}`] || proseMap[`${sequenceIndex}-0-${sIdx}`];
        if (!extractProseText(proseEntry)) {
            return false;
        }
    }
    return true;
}
