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
import { ensureStoryMemory } from './storyMemoryCore';

export interface SceneRecallSignals {
    /** Cosine similarity to the scene being written, by scene key. Empty without embeddings. */
    byMeaning?: ReadonlyMap<string, number>;
    /** Word-search score (0 to 1) against the scene being written, by scene key. */
    byWords?: ReadonlyMap<string, number>;
    /** Characters in the scene being written. */
    cast?: readonly string[];
    /** Plot threads each earlier scene shares with the scene being written, by scene key. */
    sharedThreads?: ReadonlyMap<string, readonly string[]>;
}

export interface RecalledScene {
    entry: StoryMemorySceneEntry;
    score: number;
    /** Ids of the plot threads this scene shares with the one being written. */
    threads?: readonly string[];
}

/** The plot threads a scene blueprint moves: its thread storylines and its active thread ids. */
export function sceneThreadIds(blueprint: unknown): string[] {
    if (!blueprint || typeof blueprint !== 'object') return [];
    const bp = blueprint as Record<string, unknown>;
    const ids: unknown[] = [
        ...(Array.isArray(bp.thread_storylines)
            ? bp.thread_storylines.map((t) => (t && typeof t === 'object' ? (t as Record<string, unknown>).thread_id : ''))
            : []),
        ...(Array.isArray(bp.active_thread_ids) ? bp.active_thread_ids : [])
    ];
    return Array.from(
        new Set(ids.filter((id): id is string => typeof id === 'string').map((id) => id.trim()).filter(Boolean))
    );
}

/**
 * For each earlier scene, the threads it shares with the scene being written. Read from the scene
 * blueprints, so it follows edits to the outline and works for scenes written before this existed.
 */
export function sharedThreadsByScene(
    scenesByKey: (key: string) => unknown,
    candidates: readonly StoryMemorySceneEntry[],
    currentThreads: readonly string[]
): Map<string, string[]> {
    const out = new Map<string, string[]>();
    if (currentThreads.length === 0) return out;
    const wanted = new Set(currentThreads);
    for (const entry of candidates) {
        const shared = sceneThreadIds(scenesByKey(entry.key)).filter((id) => wanted.has(id));
        if (shared.length > 0) out.set(entry.key, shared);
    }
    return out;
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
 * A scene must first be relevant: similar enough in meaning, a word match, or an earlier step of a
 * plot thread the new scene moves. Relevant scenes are then ordered by relevance, the Archivist's
 * importance rating, shared threads and shared cast. Recency earns nothing: recent scenes are the
 * ones Story So Far still spells out.
 */
export function rankSceneRecall(
    candidates: readonly StoryMemorySceneEntry[],
    { byMeaning = new Map(), byWords = new Map(), cast = [], sharedThreads = new Map() }: SceneRecallSignals,
    limit: number = SCENE_RECALL.limit
): RecalledScene[] {
    const w = SCENE_RECALL.weights;
    const ranked: RecalledScene[] = [];
    for (const entry of candidates) {
        const meaning = byMeaning.get(entry.key) ?? 0;
        const words = byWords.get(entry.key) ?? 0;
        const meaningHit = meaning >= SCENE_RECALL.minSimilarity;
        const wordHit = words >= SCENE_RECALL.minWordScore;
        const threads = sharedThreads.get(entry.key);
        if (!meaningHit && !wordHit && !threads) continue;
        const relevance = Math.min(
            1,
            Math.max(
                meaningHit ? meaning : 0,
                wordHit ? words * SCENE_RECALL.wordScoreScale : 0,
                threads ? SCENE_RECALL.threadRelevance : 0
            ) +
                (meaningHit && wordHit ? SCENE_RECALL.bothBonus : 0)
        );
        const importance = (entry.importance ?? SCENE_RECALL.defaultImportance) / 10;
        ranked.push({
            entry,
            score:
                w.relevance * relevance +
                w.importance * importance +
                w.cast * sharedCast(entry, cast) +
                (threads ? w.thread : 0),
            ...(threads ? { threads } : {})
        });
    }
    return ranked.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Renders recalled scenes for the writing prompt, in story order, so the steps of a thread read
 * as a chain. Empty string when none.
 */
export function formatRecalledScenes(
    recalled: readonly RecalledScene[],
    threadNames: ReadonlyMap<string, string> = new Map()
): string {
    return [...recalled]
        .sort((a, b) => a.entry.seqIdx - b.entry.seqIdx || a.entry.sceneIdx - b.entry.sceneIdx)
        .map(({ entry, threads }) => {
            const where = entry.place ? `; at ${entry.place}` : '';
            const thread = threads?.length
                ? ` [thread: ${threads.map((id) => threadNames.get(id) || id).join(', ')}]`
                : '';
            return `- Scene ${entry.sceneNumber} (${entry.title}${where})${thread}: ${entry.synopsis}`;
        })
        .join('\n');
}

/**
 * Compact 1-line index of earlier drafted scenes for `<earlier_scene_index>` so the Writing Agent
 * knows which coordinates exist to inspect via `read_earlier_scene`. Returns '' when none exist.
 */
export function formatRecalledSceneIndex(
    memoryInput: unknown,
    seqIdx: number,
    sceneIdx: number,
    limit = 12
): string {
    const memory: StoryMemory = ensureStoryMemory(memoryInput);
    const earlier = Object.values(memory.scenes)
        .filter((sc) => sc.seqIdx < seqIdx || (sc.seqIdx === seqIdx && sc.sceneIdx < sceneIdx))
        .sort((a, b) => a.seqIdx - b.seqIdx || a.sceneIdx - b.sceneIdx)
        .slice(-limit);
    if (earlier.length === 0) return '';
    return earlier
        .map((sc) => {
            const where = sc.place ? ` (${sc.place})` : '';
            return `- Scene ${sc.sceneNumber}: "${sc.title || 'Untitled'}"${where}`;
        })
        .join('\n');
}

function trimCallbackLine(line: string, maxChars = 220): string {
    const clean = line.trim();
    if (clean.length <= maxChars) return clean;
    const cut = clean.slice(0, maxChars);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}...`;
}

/**
 * Hybrid `<earlier_scene_index>` content: combines up to 3 high-signal recalled callback synopses
 * with the compact 1-line coordinate index of other earlier drafted scenes (deduplicated by coordinate).
 */
export function buildEarlierSceneIndexContent(
    memoryInput: unknown,
    seqIdx: number,
    sceneIdx: number,
    recalledCallbacks = '',
    limit = 12
): string {
    const callbacks = String(recalledCallbacks || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 3)
        .map((l) => trimCallbackLine(l));

    const recalledCoords = new Set<string>();
    for (const line of callbacks) {
        const m = /\bScene\s+(\d+\.\d+)\b/i.exec(line);
        if (m) recalledCoords.add(m[1]);
    }

    const indexLines = formatRecalledSceneIndex(memoryInput, seqIdx, sceneIdx, limit)
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => {
            if (!l) return false;
            const m = /\bScene\s+(\d+\.\d+)\b/i.exec(l);
            return !m || !recalledCoords.has(m[1]);
        });

    if (callbacks.length > 0 && indexLines.length > 0) {
        return `Key earlier callbacks relevant to this scene:\n${callbacks.join('\n')}\n\nOther earlier drafted scenes available via read_earlier_scene:\n${indexLines.join('\n')}`;
    }
    if (callbacks.length > 0) {
        return `Key earlier callbacks relevant to this scene (use read_earlier_scene for full prose):\n${callbacks.join('\n')}`;
    }
    if (indexLines.length > 0) {
        return `Earlier drafted scenes available via read_earlier_scene:\n${indexLines.join('\n')}`;
    }
    return '';
}
