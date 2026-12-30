/**
 * @module services/storage/sceneAudioStorage
 * Scene-level audio persistence for the audio store: MP3-normalized saves with quota
 * eviction and Disk Vault fallback, metadata listing, and scene deletion.
 */

import { ensureMp3AudioBlob } from '@/services/audio/codec';
import { SCENE_AUDIO_STORE } from './audioStoreTypes';
import type {
    SceneAudioConfig,
    SceneAudioMeta,
    SceneAudioRecord,
    SceneAudioSaveOptions
} from './audioStoreTypes';
import { isQuotaExceededIdbError, type ResilientIdbStore } from './idbBase';
import { studioCacheStore } from './studioCacheStore';
import { probeLocalVaultAvailability } from './vaultDetector';
import { fetchAudioFromDisk, fetchAudioMetaFromDisk, uploadAudioToDisk } from './audioVaultSync';

export async function evictOldestIdbSceneAudio(
    store: ResilientIdbStore,
    countToEvict = 3
): Promise<number> {
    try {
        const entries = await store.runTransaction<Array<{ id: string; updatedAt: number }>>(
            SCENE_AUDIO_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const list: Array<{ id: string; updatedAt: number }> = [];
                const req = tx.objectStore(SCENE_AUDIO_STORE).openCursor();
                req.onsuccess = (e) => {
                    const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
                    if (cursor) {
                        const val = cursor.value as { updatedAt?: unknown } | undefined;
                        list.push({
                            id: String(cursor.key),
                            updatedAt: Number(val?.updatedAt) || 0
                        });
                        cursor.continue();
                    } else {
                        resolve(list);
                    }
                };
                req.onerror = () => reject(req.error);
            }
        );
        if (entries.length === 0) return 0;
        entries.sort((a, b) => a.updatedAt - b.updatedAt);
        const toDelete = entries.slice(0, Math.min(countToEvict, entries.length)).map((e) => e.id);
        await store.runTransaction<void>(SCENE_AUDIO_STORE, 'readwrite', (tx, _db, resolve) => {
            const store = tx.objectStore(SCENE_AUDIO_STORE);
            for (const id of toDelete) store.delete(id);
            tx.oncomplete = () => resolve();
        });
        return toDelete.length;
    } catch {
        return 0;
    }
}

export async function saveSceneAudioRecord(
    store: ResilientIdbStore,
    storyIdOrConfig: string | SceneAudioConfig,
    argSeqIdx?: number,
    argSceneIdx?: number,
    argBlob?: Blob,
    argOpts: SceneAudioSaveOptions = {}
): Promise<SceneAudioRecord> {
    let storyId: string | undefined;
    let seqIdx: number | undefined;
    let sceneIdx: number | undefined;
    let blob: Blob | undefined;
    let configuredMime: string | undefined;
    let durationSec: number;
    let textHash: string;
    let voiceSigHash: string;
    let cueCount: number;
    let cueTimeline: unknown[] | null;

    if (
        typeof storyIdOrConfig === 'object' &&
        storyIdOrConfig !== null &&
        !(storyIdOrConfig instanceof Blob)
    ) {
        storyId = storyIdOrConfig.storyId;
        seqIdx = storyIdOrConfig.seqIdx;
        sceneIdx = storyIdOrConfig.sceneIdx;
        blob = storyIdOrConfig.blob;
        configuredMime = storyIdOrConfig.mimeType;
        durationSec = storyIdOrConfig.durationSec || 0;
        textHash = storyIdOrConfig.textHash || '';
        voiceSigHash = storyIdOrConfig.voiceSigHash || '';
        cueCount = storyIdOrConfig.cueCount || 0;
        cueTimeline = Array.isArray(storyIdOrConfig.cueTimeline)
            ? storyIdOrConfig.cueTimeline
            : null;
    } else {
        storyId = typeof storyIdOrConfig === 'string' ? storyIdOrConfig : undefined;
        seqIdx = argSeqIdx;
        sceneIdx = argSceneIdx;
        blob = argBlob;
        configuredMime = argOpts?.mimeType;
        durationSec = argOpts?.durationSec || 0;
        textHash = argOpts?.textHash || '';
        voiceSigHash = argOpts?.voiceSigHash || '';
        cueCount = argOpts?.cueCount || 0;
        cueTimeline = Array.isArray(argOpts?.cueTimeline) ? argOpts.cueTimeline : null;
    }

    if (!storyId || typeof storyId !== 'string') {
        throw new Error('AudioStore.saveSceneAudio requires a valid storyId.');
    }
    const numSeq = Number(seqIdx);
    const numScene = Number(sceneIdx);
    if (!Number.isFinite(numSeq) || !Number.isFinite(numScene)) {
        throw new Error('AudioStore.saveSceneAudio requires valid seqIdx and sceneIdx.');
    }
    if (!(blob instanceof Blob) || blob.size <= 0) {
        throw new Error('AudioStore.saveSceneAudio requires a non-empty audio Blob.');
    }

    if (blob.type !== 'audio/mpeg' && blob.type !== 'audio/mp3') {
        blob = await ensureMp3AudioBlob(blob, 128);
    }

    const mimeType = blob.type || configuredMime || 'audio/mpeg';
    const id = `${storyId}:${numSeq}:${numScene}`;
    const updatedAt = (typeof storyIdOrConfig === 'object' && storyIdOrConfig.updatedAt) || Date.now();
    const record: SceneAudioRecord = {
        id,
        storyId,
        seqIdx: numSeq,
        sceneIdx: numScene,
        blob,
        mimeType,
        durationSec: Number(durationSec) || 0,
        textHash: String(textHash || ''),
        voiceSigHash: String(voiceSigHash || ''),
        cueCount: Number(cueCount) || (cueTimeline ? cueTimeline.length : 0),
        cueTimeline,
        sizeBytes: blob.size,
        updatedAt
    };

    const diskOk = await uploadAudioToDisk(
        `/api/storage/audio/${encodeURIComponent(storyId)}/scene/${numSeq}/${numScene}`,
        blob,
        {
            id,
            storyId,
            seqIdx: numSeq,
            sceneIdx: numScene,
            mimeType,
            durationSec: record.durationSec,
            textHash: record.textHash,
            voiceSigHash: record.voiceSigHash,
            cueCount: record.cueCount,
            cueTimeline: record.cueTimeline,
            updatedAt
        }
    );

    const writeOnce = (): Promise<SceneAudioRecord> =>
        store.runTransaction<SceneAudioRecord>(SCENE_AUDIO_STORE, 'readwrite', (tx, _db, resolve) => {
            tx.objectStore(SCENE_AUDIO_STORE).put(record);
            tx.oncomplete = () => resolve(record);
        });
    try {
        return await writeOnce();
    } catch (err) {
        if (isQuotaExceededIdbError(err)) {
            console.warn(
                '[AudioStore] QuotaExceededError saving scene audio — clearing disposable segment cache and retrying...'
            );
            await studioCacheStore.clearAllRenders();
            try {
                return await writeOnce();
            } catch {
                // Retry failed; evict oldest scene audio below
            }
            const evicted = await evictOldestIdbSceneAudio(store, 3);
            if (evicted > 0) {
                try {
                    return await writeOnce();
                } catch {
                    // Retry after eviction failed
                }
            }
            if (diskOk) {
                console.warn(
                    '[AudioStore] Browser IndexedDB quota full; scene audio safely saved to Local Disk Vault.'
                );
                return record;
            }
        }
        if (diskOk) return record;
        throw err;
    }
}

export async function getSceneAudioRecord(
    store: ResilientIdbStore,
    storyId: string,
    seqIdx: number,
    sceneIdx: number
): Promise<SceneAudioRecord | null> {
    if (!storyId) return null;
    const numSeq = Number(seqIdx);
    const numScene = Number(sceneIdx);
    const id = `${storyId}:${numSeq}:${numScene}`;
    let idbRec: SceneAudioRecord | null;
    try {
        idbRec = await store.runTransaction<SceneAudioRecord | null>(
            SCENE_AUDIO_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const request = tx.objectStore(SCENE_AUDIO_STORE).get(id);
                request.onsuccess = () =>
                    resolve((request.result as SceneAudioRecord | undefined) || null);
                request.onerror = () => reject(request.error);
            }
        );
    } catch {
        idbRec = null;
    }
    if (idbRec && idbRec.blob) return idbRec;

    const diskRec = await fetchAudioFromDisk(
        `/api/storage/audio/${encodeURIComponent(storyId)}/scene/${numSeq}/${numScene}`,
        { id, storyId, seqIdx: numSeq, sceneIdx: numScene }
    );
    return (diskRec as SceneAudioRecord | null) || idbRec;
}

export async function listStorySceneAudioMeta(
    store: ResilientIdbStore,
    storyId: string
): Promise<SceneAudioMeta[]> {
    if (!storyId) return [];
    const [idbMeta, diskMeta] = await Promise.all([
        store.runTransaction<SceneAudioMeta[]>(
            SCENE_AUDIO_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const index = tx.objectStore(SCENE_AUDIO_STORE).index('storyId');
                const metaList: SceneAudioMeta[] = [];
                // Stream via cursor so metadata refreshes never hold all multi-MB scene blobs in RAM at once
                const request = index.openCursor(IDBKeyRange.only(storyId));
                request.onsuccess = (event) => {
                    const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>)
                        .result;
                    if (cursor) {
                        const r = cursor.value as SceneAudioRecord | undefined;
                        if (r) {
                            metaList.push({
                                id: r.id,
                                storyId: r.storyId,
                                seqIdx: r.seqIdx,
                                sceneIdx: r.sceneIdx,
                                sceneId: `${r.seqIdx}-${r.sceneIdx}`,
                                mimeType: r.mimeType,
                                durationSec: r.durationSec,
                                textHash: r.textHash,
                                voiceSigHash: r.voiceSigHash || '',
                                cueCount: r.cueCount,
                                hasCueTimeline:
                                    Array.isArray(r.cueTimeline) && r.cueTimeline.length > 0,
                                sizeBytes: r.sizeBytes,
                                updatedAt: r.updatedAt
                            });
                        }
                        cursor.continue();
                    } else {
                        resolve(metaList);
                    }
                };
                request.onerror = () => reject(request.error);
            }
        ).catch(() => []),
        fetchAudioMetaFromDisk(storyId)
    ]);

    const bySceneId = new Map<string, SceneAudioMeta>();
    for (const m of idbMeta) {
        if (m && m.sceneId) bySceneId.set(m.sceneId, m);
    }
    for (const m of diskMeta?.scenes || []) {
        const seqIdx = Number(m.seqIdx);
        const sceneIdx = Number(m.sceneIdx);
        const sceneId = m.sceneId || `${seqIdx}-${sceneIdx}`;
        const normalized: SceneAudioMeta = {
            ...m,
            id: m.id || `${storyId}:${seqIdx}:${sceneIdx}`,
            storyId,
            seqIdx,
            sceneIdx,
            sceneId,
            hasCueTimeline: Boolean(
                m.hasCueTimeline || (Array.isArray(m.cueTimeline) && m.cueTimeline.length > 0)
            )
        };
        const prev = bySceneId.get(sceneId);
        if (!prev || (Number(normalized.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
            bySceneId.set(sceneId, normalized);
        }
    }
    return Array.from(bySceneId.values());
}

export async function countStorySceneAudio(
    store: ResilientIdbStore,
    storyId: string
): Promise<number> {
    if (!storyId) return 0;
    const meta = await listStorySceneAudioMeta(store, storyId);
    return meta.length;
}

export async function getAllStorySceneAudioRecords(
    store: ResilientIdbStore,
    storyId: string
): Promise<SceneAudioRecord[]> {
    if (!storyId) return [];
    const idbRecords = await store.runTransaction<SceneAudioRecord[]>(
        SCENE_AUDIO_STORE,
        'readonly',
        (tx, _db, resolve, reject) => {
            const index = tx.objectStore(SCENE_AUDIO_STORE).index('storyId');
            const request = index.getAll(storyId);
            request.onsuccess = () =>
                resolve((request.result as SceneAudioRecord[] | undefined) || []);
            request.onerror = () => reject(request.error);
        }
    ).catch(() => []);

    const bySceneId = new Map<string, SceneAudioRecord>();
    for (const r of idbRecords) {
        if (r && r.blob) bySceneId.set(`${r.seqIdx}-${r.sceneIdx}`, r);
    }

    const diskMeta = await fetchAudioMetaFromDisk(storyId);
    for (const m of diskMeta?.scenes || []) {
        const seqIdx = Number(m.seqIdx);
        const sceneIdx = Number(m.sceneIdx);
        const key = `${seqIdx}-${sceneIdx}`;
        if (!bySceneId.has(key)) {
            const diskRec = await getSceneAudioRecord(store, storyId, seqIdx, sceneIdx);
            if (diskRec && diskRec.blob) bySceneId.set(key, diskRec);
        }
    }
    return Array.from(bySceneId.values());
}

export async function deleteSceneAudioRecord(
    store: ResilientIdbStore,
    storyId: string,
    seqIdx: number,
    sceneIdx: number
): Promise<void> {
    if (!storyId) return;
    const numSeq = Number(seqIdx);
    const numScene = Number(sceneIdx);
    const id = `${storyId}:${numSeq}:${numScene}`;
    const vaultAvailable = await probeLocalVaultAvailability();
    await Promise.all([
        vaultAvailable
            ? fetch(
                  `/api/storage/audio/${encodeURIComponent(storyId)}/scene/${numSeq}/${numScene}`,
                  { method: 'DELETE' }
              ).catch(() => null)
            : Promise.resolve(null),
        store.runTransaction<void>(SCENE_AUDIO_STORE, 'readwrite', (tx, _db, resolve) => {
            tx.objectStore(SCENE_AUDIO_STORE).delete(id);
            tx.oncomplete = () => resolve();
        }).catch(() => {})
    ]);
}
