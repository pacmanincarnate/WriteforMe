/**
 * @module services/rag/vectorStore
 * IndexedDB-backed semantic vector store supporting storyId-scoped cosine search,
 * incremental deletion, and redundancy checks.
 */

import { IDB_DATABASES } from '@/config';
import { cosineSimilarity } from '@/domain/lore';
import { ResilientIdbStore } from '@/services/storage';

const VECTOR_DB = IDB_DATABASES.vector;
const VECTORS_STORE = VECTOR_DB.stores.vectors;

export interface VectorRecord<TMeta = Record<string, unknown>> {
    id: string;
    storyId?: string;
    text: string;
    vector: number[];
    metadata: TMeta;
    timestamp: number;
}

export interface ScoredVectorRecord<TMeta = Record<string, unknown>> extends VectorRecord<TMeta> {
    score: number;
}

/** IndexedDB semantic vector store backed by `ResilientIdbStore`. */
export class VectorStore extends ResilientIdbStore {
    constructor(dbName: string = VECTOR_DB.name, version: number = VECTOR_DB.version) {
        super(dbName, version);
    }

    override onUpgrade(db: IDBDatabase, event: IDBVersionChangeEvent): void {
        let store: IDBObjectStore;
        if (!db.objectStoreNames.contains(VECTORS_STORE)) {
            store = db.createObjectStore(VECTORS_STORE, { keyPath: 'id' });
        } else {
            const tx = (event.target as IDBOpenDBRequest | null)?.transaction;
            if (!tx) return;
            store = tx.objectStore(VECTORS_STORE);
        }
        if (this.version >= 2 && !store.indexNames.contains('storyId')) {
            store.createIndex('storyId', 'storyId', { unique: false });
        }
    }

    async add<TMeta = Record<string, unknown>>(
        id: string,
        text: string,
        vector: number[],
        metadata: TMeta = {} as TMeta,
        storyId?: string
    ): Promise<void> {
        const metaStoryId =
            metadata && typeof metadata === 'object' && typeof (metadata as { storyId?: unknown }).storyId === 'string'
                ? (metadata as unknown as { storyId: string }).storyId
                : undefined;
        const resolvedStoryId = storyId ?? metaStoryId;
        return this.runTransaction<void>(VECTORS_STORE, 'readwrite', (tx, _db, resolve) => {
            const record: VectorRecord<TMeta> = {
                id,
                ...(resolvedStoryId ? { storyId: resolvedStoryId } : {}),
                text,
                vector,
                metadata,
                timestamp: Date.now()
            };
            tx.objectStore(VECTORS_STORE).put(record);
            tx.oncomplete = () => resolve();
        });
    }

    async getAll<TMeta = Record<string, unknown>>(): Promise<VectorRecord<TMeta>[]> {
        return this.runTransaction<VectorRecord<TMeta>[]>(
            VECTORS_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const request = tx.objectStore(VECTORS_STORE).getAll();
                request.onsuccess = () =>
                    resolve((request.result as VectorRecord<TMeta>[] | undefined) || []);
                request.onerror = () => reject(request.error);
            }
        );
    }

    async getByStory<TMeta = Record<string, unknown>>(
        storyId: string
    ): Promise<VectorRecord<TMeta>[]> {
        if (!storyId) return [];
        return this.runTransaction<VectorRecord<TMeta>[]>(
            VECTORS_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const store = tx.objectStore(VECTORS_STORE);
                if (store.indexNames.contains('storyId')) {
                    const request = store.index('storyId').getAll(IDBKeyRange.only(storyId));
                    request.onsuccess = () =>
                        resolve((request.result as VectorRecord<TMeta>[] | undefined) || []);
                    request.onerror = () => reject(request.error);
                    return;
                }
                const request = store.getAll();
                request.onsuccess = () => {
                    const all = (request.result as VectorRecord<TMeta>[] | undefined) || [];
                    resolve(
                        all.filter((rec) => {
                            const metaSid =
                                rec.metadata && typeof rec.metadata === 'object'
                                    ? (rec.metadata as { storyId?: unknown }).storyId
                                    : undefined;
                            return rec.storyId === storyId || metaSid === storyId;
                        })
                    );
                };
                request.onerror = () => reject(request.error);
            }
        );
    }

    async search<TMeta = Record<string, unknown>>(
        queryVector: number[],
        limit = 5,
        threshold = 0.0,
        filterFn: ((metadata: TMeta) => boolean) | null = null,
        storyId?: string
    ): Promise<ScoredVectorRecord<TMeta>[]> {
        const items = storyId
            ? await this.getByStory<TMeta>(storyId)
            : await this.getAll<TMeta>();
        const scored: ScoredVectorRecord<TMeta>[] = items.map((item) => ({
            ...item,
            score: cosineSimilarity(queryVector, item.vector)
        }));

        const filtered = scored.filter(
            (i) => i.score >= threshold && (!filterFn || filterFn(i.metadata))
        );
        filtered.sort((a, b) => b.score - a.score);

        return filtered.slice(0, limit);
    }

    async checkRedundancy<TMeta = Record<string, unknown>>(
        queryVector: number[],
        threshold = 0.85,
        storyId?: string,
        filterFn: ((metadata: TMeta) => boolean) | null = null
    ): Promise<ScoredVectorRecord<TMeta> | null> {
        const results = await this.search<TMeta>(queryVector, 1, threshold, filterFn, storyId);
        return results.length > 0 ? results[0] : null;
    }

    async deleteById(id: string): Promise<void> {
        if (!id) return;
        return this.runTransaction<void>(VECTORS_STORE, 'readwrite', (tx, _db, resolve) => {
            tx.objectStore(VECTORS_STORE).delete(id);
            tx.oncomplete = () => resolve();
        });
    }

    async clearStory(storyId: string): Promise<void> {
        if (!storyId) return;
        const records = await this.getByStory(storyId);
        if (records.length === 0) return;
        return this.runTransaction<void>(VECTORS_STORE, 'readwrite', (tx, _db, resolve) => {
            const store = tx.objectStore(VECTORS_STORE);
            for (const rec of records) {
                store.delete(rec.id);
            }
            tx.oncomplete = () => resolve();
        });
    }

    async clear(): Promise<void> {
        return this.runTransaction<void>(VECTORS_STORE, 'readwrite', (tx, _db, resolve) => {
            tx.objectStore(VECTORS_STORE).clear();
            tx.oncomplete = () => resolve();
        });
    }
}
