/**
 * @module services/rag/canonEmbeddings
 * Contextualized embedding formatting and hash-stamped incremental per-story sync
 * for `story.memory.canon_entries`. Fixes `"Imported Lore Segment"` body shadowing.
 */

import type { CanonEntry, TrackedEntity } from '@/types/memory';
import type { EmbeddingService } from './embeddingService';
import type { VectorRecord, VectorStore } from './vectorStore';

export interface CanonVectorMeta {
    kind: 'canon';
    storyId: string;
    canonId: string;
    category: string;
    entityIds: string[];
    authority: 'user_canon' | 'prose_derived';
    stamp: string;
}

export type CanonVectorBackend = Pick<
    VectorStore,
    'add' | 'getByStory' | 'deleteById' | 'search' | 'checkRedundancy'
>;

export type CanonEmbedder = Pick<
    EmbeddingService,
    'isConfigured' | 'getEmbedding' | 'getProviderLabel'
>;

const SYNC_CONCURRENCY = 4;

function djb2Hash(text: string): string {
    let h = 5381;
    for (let i = 0; i < text.length; i++) {
        h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36);
}

/** Canonical vector record ID for a story's canon entry. */
export function canonVectorId(storyId: string, canonId: string): string {
    return `${storyId}::canon::${canonId}`;
}

/**
 * Formats a canon entry with category and resolved entity names so embeddings always
 * encode semantic context rather than boilerplate segment descriptions.
 */
export function formatCanonForEmbedding(
    entry: Pick<CanonEntry, 'category' | 'entity_ids' | 'topic' | 'statement'> &
        Partial<Pick<CanonEntry, 'facet'>>,
    entityMap: Readonly<Record<string, TrackedEntity>> = {}
): string {
    const category = String(entry.category || 'general').trim() || 'general';
    const facetTag = entry.facet ? `:${entry.facet}` : '';
    const names = (entry.entity_ids || [])
        .map((id) => entityMap[id]?.canonical_name || (id === 'world_main' ? '' : id))
        .map((n) => n.trim())
        .filter(Boolean);
    const entityLabel = names.length > 0 ? names.join(', ') : 'Global';
    const body = entry.topic
        ? `${entry.topic.trim()}: ${entry.statement.trim()}`
        : entry.statement.trim();
    return `${category}${facetTag} | Entities: ${entityLabel} | ${body}`;
}

export interface SyncCanonResult {
    indexed: number;
    reused: number;
    removed: number;
    skipped: boolean;
}

/**
 * Incrementally syncs active `canon_entries` embeddings for `storyId`, reusing unchanged
 * hash-stamped records and deleting vectors for removed or superseded entries.
 */
export async function syncCanonEmbeddings(
    storyId: string,
    entries: readonly CanonEntry[],
    entityMap: Readonly<Record<string, TrackedEntity>>,
    embedder: CanonEmbedder | null | undefined,
    vectorStore: CanonVectorBackend | null | undefined,
    options: { maxBatch?: number; isCurrent?: () => boolean } = {}
): Promise<SyncCanonResult> {
    if (!storyId || !embedder?.isConfigured() || !vectorStore) {
        return { indexed: 0, reused: 0, removed: 0, skipped: true };
    }

    const label = embedder.getProviderLabel();
    const active = entries.filter((e) => e && e.status === 'active' && e.statement.trim().length > 0);
    const activeIds = new Set(active.map((e) => e.id));

    const existing = await vectorStore.getByStory<CanonVectorMeta>(storyId);
    const currentByCanonId = new Map<string, VectorRecord<CanonVectorMeta>>();
    let removed = 0;

    for (const rec of existing) {
        if (rec.metadata?.kind !== 'canon') continue;
        const cid = rec.metadata.canonId;
        if (!activeIds.has(cid)) {
            await vectorStore.deleteById(rec.id);
            removed++;
            continue;
        }
        currentByCanonId.set(cid, rec);
    }

    let reused = 0;
    const toEmbed: Array<{ entry: CanonEntry; text: string; stamp: string }> = [];
    for (const entry of active) {
        const text = formatCanonForEmbedding(entry, entityMap);
        const stamp = `${djb2Hash(text)}|${label}`;
        const prev = currentByCanonId.get(entry.id);
        if (prev && prev.metadata?.stamp === stamp) {
            reused++;
            continue;
        }
        toEmbed.push({ entry, text, stamp });
    }

    const batch = typeof options.maxBatch === 'number'
        ? toEmbed.slice(0, Math.max(0, options.maxBatch))
        : toEmbed;
    const queue = [...batch];
    let indexed = 0;

    const worker = async () => {
        while (queue.length > 0) {
            if (options.isCurrent && !options.isCurrent()) return;
            const item = queue.shift();
            if (!item) return;
            const vector = await embedder.getEmbedding(item.text, 'document');
            if (!vector || vector.length === 0) continue;
            if (options.isCurrent && !options.isCurrent()) return;
            await vectorStore.add<CanonVectorMeta>(
                canonVectorId(storyId, item.entry.id),
                item.text,
                vector,
                {
                    kind: 'canon',
                    storyId,
                    canonId: item.entry.id,
                    category: item.entry.category,
                    entityIds: [...item.entry.entity_ids],
                    authority: item.entry.authority,
                    stamp: item.stamp
                },
                storyId
            );
            indexed++;
        }
    };

    await Promise.all(
        Array.from({ length: Math.min(SYNC_CONCURRENCY, Math.max(1, batch.length)) }, worker)
    );

    return { indexed, reused, removed, skipped: false };
}
