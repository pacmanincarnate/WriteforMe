/**
 * @module services/rag/sceneMemoryIndex
 * Embeddings of a story's scene notes, kept apart from the lore index (which is cleared on every
 * lore rebuild). Indexing is lazy: a note is embedded the first time recall needs it, and again
 * when its text or the embedding model changes, so nothing else has to keep the index in step.
 */

import { IDB_DATABASES, SCENE_RECALL } from '@/config';
import { compareSceneCoordinates } from '@/domain/continuity';
import { cosineSimilarity } from '@/domain/lore';
import type { StoryMemorySceneEntry } from '@/types';
import type { EmbeddingService } from './embeddingService';
import { VectorStore, type VectorRecord } from './vectorStore';

interface SceneVectorMeta {
    storyId: string;
    key: string;
    /** Hash of the embedded text plus the embedding model, so either changing re-embeds. */
    stamp: string;
}

type SceneVectorBackend = Pick<VectorStore, 'add' | 'getAll'>;
type Embedder = Pick<EmbeddingService, 'isConfigured' | 'getEmbedding' | 'getProviderLabel'>;

let sharedStore: VectorStore | null = null;
function defaultStore(): VectorStore {
    if (!sharedStore) {
        sharedStore = new VectorStore(
            IDB_DATABASES.sceneVector.name,
            IDB_DATABASES.sceneVector.version
        );
    }
    return sharedStore;
}

function hash(text: string): string {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
}

export function getDefaultSceneVectorStore(): VectorStore {
    return defaultStore();
}

/** Clears all scene recall vectors for `storyId`, or clears the entire scene vector DB when omitted. */
export async function clearSceneMemoryVectors(
    storyId?: string,
    store: Pick<VectorStore, 'clear' | 'clearStory'> = defaultStore()
): Promise<void> {
    if (storyId) {
        await store.clearStory(storyId);
    } else {
        await store.clear();
    }
}

/** Deletes scene recall vectors belonging to a specific 0-based `seqIdx` for `storyId`. */
export async function deleteSceneMemoryVectorsForSequence(
    storyId: string,
    seqIdx: number,
    store: Pick<VectorStore, 'getByStory' | 'deleteById'> = defaultStore()
): Promise<void> {
    if (!storyId) return;
    const records = await store.getByStory<SceneVectorMeta>(storyId);
    const prefix = `${seqIdx}-`;
    for (const rec of records) {
        const key = String(rec.metadata?.key || '');
        if (key.startsWith(prefix) || key === String(seqIdx)) {
            await store.deleteById(rec.id);
        }
    }
}

/** Deletes scene recall vectors for `storyId` at or after `cutoffCoord` (e.g. `'3.1'`). */
export async function deleteSceneMemoryVectorsFromCoord(
    storyId: string,
    cutoffCoord: string,
    store: Pick<VectorStore, 'getByStory' | 'deleteById'> = defaultStore()
): Promise<void> {
    if (!storyId || !cutoffCoord) return;
    const records = await store.getByStory<SceneVectorMeta>(storyId);
    for (const rec of records) {
        const key = String(rec.metadata?.key || '');
        const m = /^(\d+)(?:-0)?-(\d+)$/.exec(key);
        if (!m) continue;
        const recCoord = `${parseInt(m[1], 10) + 1}.${parseInt(m[2], 10) + 1}`;
        if (compareSceneCoordinates(recCoord, cutoffCoord) >= 0) {
            await store.deleteById(rec.id);
        }
    }
}

/** The text embedded for a scene note. */
export function sceneNoteText(entry: StoryMemorySceneEntry): string {
    return `${entry.title}: ${entry.synopsis}`;
}

/**
 * Returns each indexed scene's similarity to `query`, embedding up to `SCENE_RECALL.indexBatch`
 * notes that are missing or stale first. Scenes still unindexed after that are simply absent, and
 * the caller's word search covers them.
 */
export async function sceneSimilarities(
    storyId: string,
    entries: readonly StoryMemorySceneEntry[],
    query: string,
    embedder: Embedder,
    store: SceneVectorBackend = defaultStore()
): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (!storyId || entries.length === 0 || !embedder.isConfigured()) return out;

    const label = embedder.getProviderLabel();
    const stampOf = (entry: StoryMemorySceneEntry) => `${hash(sceneNoteText(entry))}|${label}`;

    const all = await store.getAll<SceneVectorMeta>();
    const current = new Map<string, VectorRecord<SceneVectorMeta>>();
    for (const rec of all) {
        if (rec.metadata?.storyId === storyId) current.set(rec.metadata.key, rec);
    }

    const vectors = new Map<string, number[]>();
    const missing: StoryMemorySceneEntry[] = [];
    for (const entry of entries) {
        const rec = current.get(entry.key);
        if (rec && rec.metadata.stamp === stampOf(entry)) vectors.set(entry.key, rec.vector);
        else missing.push(entry);
    }

    const queue = missing.slice(0, SCENE_RECALL.indexBatch);
    const worker = async () => {
        for (let entry = queue.shift(); entry; entry = queue.shift()) {
            const text = sceneNoteText(entry);
            const vector = await embedder.getEmbedding(text, 'document');
            if (!vector || vector.length === 0) continue;
            await store.add<SceneVectorMeta>(`${storyId}::${entry.key}`, text, vector, {
                storyId,
                key: entry.key,
                stamp: stampOf(entry)
            });
            vectors.set(entry.key, vector);
        }
    };
    await Promise.all(Array.from({ length: SCENE_RECALL.indexConcurrency }, worker));

    if (vectors.size === 0) return out;
    const queryVector = await embedder.getEmbedding(query, 'query');
    if (!queryVector || queryVector.length === 0) return out;
    for (const [key, vector] of vectors) out.set(key, cosineSimilarity(queryVector, vector));
    return out;
}
