/**
 * @module pipeline/sceneRecall
 * Finds the earlier scenes that bear on the scene about to be written. See docs/SCENE_RECALL.md.
 */

import { formatRecalledScenes, rankSceneRecall, sceneRecallCandidates } from '@/domain/continuity';
import { searchLoreLexical, sceneSimilarities } from '@/services/rag';
import { asString, type PipelineRuntimeContext, type PipelineStory } from './context';

export interface SceneRecallInput {
    story: PipelineStory;
    /** Index of the sequence being written; only scenes from earlier sequences are recalled. */
    seqIdx: number;
    /** What the new scene is about: its title, goal, events and setting. */
    query: string;
    /** Characters in the new scene. */
    cast: string[];
}

/**
 * Returns a ready-to-insert list of earlier scenes for the writing prompt, or '' when the story
 * has none worth recalling. Never throws: recall is a help, not a gate, so a failed embedding
 * call falls back to the word search and anything else returns nothing.
 */
export async function recallEarlierScenes(
    ctx: Pick<PipelineRuntimeContext, 'getEmbeddingService'>,
    { story, seqIdx, query, cast }: SceneRecallInput
): Promise<string> {
    try {
        const candidates = sceneRecallCandidates(story.story_memory, seqIdx);
        if (candidates.length === 0 || !query.trim()) return '';

        const byWords = new Map<string, number>();
        searchLoreLexical(
            query,
            candidates.map((sc) => ({ id: sc.key, topic: sc.title, detail: sc.synopsis })),
            { limit: candidates.length, threshold: 0 }
        ).forEach((hit) => byWords.set(hit.id, hit.score));

        let byMeaning = new Map<string, number>();
        const embedder = ctx.getEmbeddingService();
        if (embedder) {
            try {
                byMeaning = await sceneSimilarities(asString(story.id), candidates, query, embedder);
            } catch (e) {
                console.warn('[sceneRecall] Embedding search failed, using the word search alone:', e);
            }
        }

        return formatRecalledScenes(rankSceneRecall(candidates, { byMeaning, byWords, cast }));
    } catch (e) {
        console.warn('[sceneRecall] Skipped:', e);
        return '';
    }
}
