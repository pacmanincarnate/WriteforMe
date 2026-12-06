/**
 * @module domain/continuity/sceneRecall
 * Picks the earlier scenes worth reminding the writer of before a new scene is drafted.
 *
 * Story So Far folds finished sequences into summaries, so a detail from an early scene reaches a
 * late one only if it survived two rounds of compression. The scene notes themselves are kept;
 * this ranks them against the scene about to be written and returns the few that bear on it.
 */

import { SCENE_RECALL } from '@/config';
import type { StoryMemory, StoryMemorySceneEntry } from '@/types';
import { ensureStoryMemory } from './storyMemory';

export interface SceneRecallSignals {
    /** Cosine similarity to the scene being written, by scene key. Empty without embeddings. */
    byMeaning?: ReadonlyMap<string, number>;
    /** Word-search score (0 to 1) against the scene being written, by scene key. */
    byWords?: ReadonlyMap<string, number>;
    /** Characters in the scene being written. */
    cast?: readonly string[];
}

export interface RecalledScene {
    entry: StoryMemorySceneEntry;
    score: number;
}

/**
 * Scene notes from sequences before `seqIdx`, oldest first. The current sequence is left out:
 * Story So Far already lists its scenes one by one.
 */
export function sceneRecallCandidates(memoryInput: unknown, seqIdx: number): StoryMemorySceneEntry[] {
    const memory: StoryMemory = ensureStoryMemory(memoryInput);
    return Object.values(memory.scenes)
        .filter((sc) => sc.seqIdx < seqIdx)
        .sort((a, b) => a.seqIdx - b.seqIdx || a.sceneIdx - b.sceneIdx);
}

/** Share of the new scene's cast who were also in the earlier one, 0 to 1. */
function sharedCast(entry: StoryMemorySceneEntry, cast: readonly string[]): number {
    if (!entry.characters?.length || cast.length === 0) return 0;
    const then = new Set(entry.characters.map((c) => c.toLowerCase()));
    return cast.filter((c) => then.has(c.toLowerCase())).length / cast.length;
}

/**
 * Ranks earlier scenes for the scene about to be written.
 *
 * A scene must first be relevant: similar enough in meaning, or a word match. Relevant scenes are
 * then ordered by relevance, the Archivist's importance rating and shared cast. Recency earns
 * nothing: recent scenes are the ones Story So Far still spells out.
 */
export function rankSceneRecall(
    candidates: readonly StoryMemorySceneEntry[],
    { byMeaning = new Map(), byWords = new Map(), cast = [] }: SceneRecallSignals,
    limit: number = SCENE_RECALL.limit
): RecalledScene[] {
    const w = SCENE_RECALL.weights;
    const ranked: RecalledScene[] = [];
    for (const entry of candidates) {
        const meaning = byMeaning.get(entry.key) ?? 0;
        const words = byWords.get(entry.key) ?? 0;
        const meaningHit = meaning >= SCENE_RECALL.minSimilarity;
        const wordHit = words >= SCENE_RECALL.minWordScore;
        if (!meaningHit && !wordHit) continue;
        const relevance = Math.min(
            1,
            Math.max(meaningHit ? meaning : 0, wordHit ? words * SCENE_RECALL.wordScoreScale : 0) +
                (meaningHit && wordHit ? SCENE_RECALL.bothBonus : 0)
        );
        const importance = (entry.importance ?? SCENE_RECALL.defaultImportance) / 10;
        ranked.push({
            entry,
            score: w.relevance * relevance + w.importance * importance + w.cast * sharedCast(entry, cast)
        });
    }
    return ranked.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Renders recalled scenes for the writing prompt, in story order. Empty string when none. */
export function formatRecalledScenes(recalled: readonly RecalledScene[]): string {
    return [...recalled]
        .sort((a, b) => a.entry.seqIdx - b.entry.seqIdx || a.entry.sceneIdx - b.entry.sceneIdx)
        .map(({ entry }) => {
            const where = entry.place ? `; at ${entry.place}` : '';
            return `- Scene ${entry.sceneNumber} (${entry.title}${where}): ${entry.synopsis}`;
        })
        .join('\n');
}
