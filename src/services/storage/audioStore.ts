/**
 * @module services/storage/audioStore
 * Hybrid Disk-Vault + IndexedDB store for Audio Drama scene and full-sequence MP3 renders.
 */

import {
    AUDIO_DB,
    SCENE_AUDIO_STORE,
    SEQUENCE_AUDIO_STORE,
    type SceneAudioConfig,
    type SceneAudioMeta,
    type SceneAudioRecord,
    type SceneAudioSaveOptions,
    type SequenceAudioConfig,
    type SequenceAudioMeta,
    type SequenceAudioRecord
} from './audioStoreTypes';
import { ResilientIdbStore } from './idbBase';
import {
    countStorySceneAudio,
    deleteSceneAudioRecord,
    getAllStorySceneAudioRecords,
    getSceneAudioRecord,
    listStorySceneAudioMeta,
    saveSceneAudioRecord
} from './sceneAudioStorage';
import {
    deleteSequenceAudioRecord,
    getAllStorySequenceAudioRecords,
    getSequenceAudioRecord,
    listStorySequenceAudioMeta,
    saveSequenceAudioRecord
} from './sequenceAudioStorage';
import { probeLocalVaultAvailability } from './vaultDetector';

/** Hybrid Disk-Vault + IndexedDB audio drama scene & sequence audio persistence. */
export class AudioStore extends ResilientIdbStore {
    constructor(dbName: string = AUDIO_DB.name) {
        super(dbName, AUDIO_DB.version);
    }
    override onUpgrade(db: IDBDatabase): void {
        if (!db.objectStoreNames.contains(SCENE_AUDIO_STORE)) {
            const store = db.createObjectStore(SCENE_AUDIO_STORE, { keyPath: 'id' });
            store.createIndex('storyId', 'storyId', { unique: false });
            store.createIndex('story_seq_scene', ['storyId', 'seqIdx', 'sceneIdx'], {
                unique: true
            });
        }
        if (!db.objectStoreNames.contains(SEQUENCE_AUDIO_STORE)) {
            const seqStore = db.createObjectStore(SEQUENCE_AUDIO_STORE, { keyPath: 'id' });
            seqStore.createIndex('storyId', 'storyId', { unique: false });
            seqStore.createIndex('story_seq', ['storyId', 'seqIdx'], { unique: true });
        }
    }

    async clearLocalIdbCache(): Promise<void> {
        try {
            await this.runTransaction<void>(
                (db) =>
                    db.objectStoreNames.contains(SEQUENCE_AUDIO_STORE)
                        ? [SCENE_AUDIO_STORE, SEQUENCE_AUDIO_STORE]
                        : [SCENE_AUDIO_STORE],
                'readwrite',
                (tx, _db, resolve) => {
                    Array.from(tx.objectStoreNames).forEach((storeName) =>
                        tx.objectStore(storeName).clear()
                    );
                    tx.oncomplete = () => resolve();
                }
            );
        } catch {
            // Ignore cache clear failures
        }
    }

    async saveSceneAudio(
        storyIdOrConfig: string | SceneAudioConfig,
        argSeqIdx?: number,
        argSceneIdx?: number,
        argBlob?: Blob,
        argOpts: SceneAudioSaveOptions = {}
    ): Promise<SceneAudioRecord> {
        return saveSceneAudioRecord(this, storyIdOrConfig, argSeqIdx, argSceneIdx, argBlob, argOpts);
    }

    async getSceneAudio(
        storyId: string,
        seqIdx: number,
        sceneIdx: number
    ): Promise<SceneAudioRecord | null> {
        return getSceneAudioRecord(this, storyId, seqIdx, sceneIdx);
    }

    async listStoryAudioMeta(storyId: string): Promise<SceneAudioMeta[]> {
        return listStorySceneAudioMeta(this, storyId);
    }

    async countStoryAudio(storyId: string): Promise<number> {
        return countStorySceneAudio(this, storyId);
    }

    async getAllStoryAudioRecords(storyId: string): Promise<SceneAudioRecord[]> {
        return getAllStorySceneAudioRecords(this, storyId);
    }

    async deleteSceneAudio(storyId: string, seqIdx: number, sceneIdx: number): Promise<void> {
        return deleteSceneAudioRecord(this, storyId, seqIdx, sceneIdx);
    }

    async saveSequenceAudio(config: SequenceAudioConfig): Promise<SequenceAudioRecord | null> {
        return saveSequenceAudioRecord(this, config);
    }

    async getSequenceAudio(
        storyId: string,
        seqIdx: number
    ): Promise<SequenceAudioRecord | null> {
        return getSequenceAudioRecord(this, storyId, seqIdx);
    }

    async listStorySequenceAudioMeta(storyId: string): Promise<SequenceAudioMeta[]> {
        return listStorySequenceAudioMeta(this, storyId);
    }

    async getAllStorySequenceAudioRecords(storyId: string): Promise<SequenceAudioRecord[]> {
        return getAllStorySequenceAudioRecords(this, storyId);
    }

    async deleteSequenceAudio(storyId: string, seqIdx: number): Promise<void> {
        return deleteSequenceAudioRecord(this, storyId, seqIdx);
    }
    async deleteStoryAudio(storyId: string): Promise<void> {
        if (!storyId) return;
        const vaultAvailable = await probeLocalVaultAvailability();
        await Promise.all([
            vaultAvailable
                ? fetch(`/api/storage/audio/${encodeURIComponent(storyId)}`, {
                      method: 'DELETE'
                  }).catch(() => null)
                : Promise.resolve(null),
            this.runTransaction<void>(
                (db) =>
                    db.objectStoreNames.contains(SEQUENCE_AUDIO_STORE)
                        ? [SCENE_AUDIO_STORE, SEQUENCE_AUDIO_STORE]
                        : [SCENE_AUDIO_STORE],
                'readwrite',
                (tx, _db, resolve, reject) => {
                    Array.from(tx.objectStoreNames).forEach((storeName) => {
                        const store = tx.objectStore(storeName);
                        const index = store.index('storyId');
                        const request = index.openKeyCursor(IDBKeyRange.only(storyId));
                        request.onsuccess = (event) => {
                            const cursor = (event.target as IDBRequest<IDBCursor | null>).result;
                            if (cursor) {
                                store.delete(cursor.primaryKey);
                                cursor.continue();
                            }
                        };
                        request.onerror = () => reject(request.error);
                    });
                    tx.oncomplete = () => resolve();
                }
            ).catch(() => {})
        ]);
    }

    async clear(): Promise<void> {
        return this.runTransaction<void>(
            (db) =>
                db.objectStoreNames.contains(SEQUENCE_AUDIO_STORE)
                    ? [SCENE_AUDIO_STORE, SEQUENCE_AUDIO_STORE]
                    : [SCENE_AUDIO_STORE],
            'readwrite',
            (tx, _db, resolve) => {
                Array.from(tx.objectStoreNames).forEach((storeName) =>
                    tx.objectStore(storeName).clear()
                );
                tx.oncomplete = () => resolve();
            }
        );
    }
}

export const audioStore = new AudioStore();

export type {
    SceneAudioConfig,
    SceneAudioMeta,
    SceneAudioRecord,
    SceneAudioSaveOptions,
    SequenceAudioConfig,
    SequenceAudioMeta,
    SequenceAudioRecord
} from './audioStoreTypes';
