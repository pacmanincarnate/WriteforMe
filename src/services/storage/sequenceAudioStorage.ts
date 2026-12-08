/**
 * @module services/storage/sequenceAudioStorage
 * Full-sequence audio persistence for the audio store: MP3-normalized saves with quota
 * fallback to the Disk Vault, metadata listing, and sequence deletion.
 */

import { ensureMp3AudioBlob } from '@/services/audio/codec';
import { SEQUENCE_AUDIO_STORE } from './audioStoreTypes';
import type { SequenceAudioConfig, SequenceAudioMeta, SequenceAudioRecord } from './audioStoreTypes';
import { isQuotaExceededIdbError, type ResilientIdbStore } from './idbBase';
import { studioCacheStore } from './studioCacheStore';
import { probeLocalVaultAvailability } from './vaultDetector';
import { fetchAudioFromDisk, fetchAudioMetaFromDisk, uploadAudioToDisk } from './audioVaultSync';

export async function saveSequenceAudioRecord(
    store: ResilientIdbStore,
    {
        storyId,
        seqIdx,
        blob,
        mimeType,
        durationSec = 0,
        includedSceneIndices = [],
        totalScenesInStructure = 0,
        sceneHashes = {}
    }: SequenceAudioConfig
): Promise<SequenceAudioRecord | null> {
    if (!storyId || typeof storyId !== 'string') {
        throw new Error('AudioStore.saveSequenceAudio requires a valid storyId.');
    }
    const safeSeqIdx = Number(seqIdx);
    if (!Number.isFinite(safeSeqIdx)) {
        throw new Error('AudioStore.saveSequenceAudio requires a valid seqIdx.');
    }
    if (!(blob instanceof Blob) || blob.size <= 0) {
        throw new Error('AudioStore.saveSequenceAudio requires a non-empty audio Blob.');
    }
    if (blob.type !== 'audio/mpeg' && blob.type !== 'audio/mp3') {
        blob = await ensureMp3AudioBlob(blob, 128);
    }
    const resolvedMime = blob.type || mimeType || 'audio/mpeg';
    const id = `${storyId}:seq:${safeSeqIdx}`;
    const cleanIndices = Array.from(
        new Set((includedSceneIndices || []).map(Number).filter((n) => !isNaN(n) && n >= 0))
    ).sort((a, b) => a - b);
    const updatedAt = Date.now();
    const record: SequenceAudioRecord = {
        id,
        storyId,
        seqIdx: safeSeqIdx,
        blob,
        mimeType: resolvedMime,
        durationSec: Number(durationSec) || 0,
        includedSceneIndices: cleanIndices,
        totalScenesInStructure: Number(totalScenesInStructure) || 0,
        sceneHashes: sceneHashes || {},
        sizeBytes: blob.size,
        updatedAt
    };

    const diskOk = await uploadAudioToDisk(
        `/api/storage/audio/${encodeURIComponent(storyId)}/sequence/${safeSeqIdx}`,
        blob,
        {
            id,
            storyId,
            seqIdx: safeSeqIdx,
            mimeType: resolvedMime,
            durationSec: record.durationSec,
            includedSceneIndices: cleanIndices,
            totalScenesInStructure: record.totalScenesInStructure,
            sceneHashes: record.sceneHashes,
            updatedAt
        }
    );

    const writeOnce = (): Promise<SequenceAudioRecord | null> =>
        store.runTransaction<SequenceAudioRecord | null>(
            SEQUENCE_AUDIO_STORE,
            'readwrite',
            (tx, _db, resolve) => {
                tx.objectStore(SEQUENCE_AUDIO_STORE).put(record);
                tx.oncomplete = () => resolve(record);
            },
            { skipIfMissing: true, fallbackValue: null }
        );
    try {
        return await writeOnce();
    } catch (err) {
        if (isQuotaExceededIdbError(err)) {
            console.warn(
                '[AudioStore] QuotaExceededError saving sequence audio — clearing disposable segment cache and retrying...'
            );
            await studioCacheStore.clearAllRenders();
            try {
                return await writeOnce();
            } catch {
                // Fallback below
            }
            if (diskOk) {
                console.warn(
                    '[AudioStore] Browser IndexedDB quota full; sequence audio safely saved to Local Disk Vault.'
                );
                return record;
            }
        }
        if (diskOk) return record;
        throw err;
    }
}

export async function getSequenceAudioRecord(
    store: ResilientIdbStore,
    storyId: string,
    seqIdx: number
): Promise<SequenceAudioRecord | null> {
    if (!storyId) return null;
    const safeSeqIdx = Number(seqIdx);
    const id = `${storyId}:seq:${safeSeqIdx}`;
    let idbRec: SequenceAudioRecord | null;
    try {
        idbRec = await store.runTransaction<SequenceAudioRecord | null>(
            SEQUENCE_AUDIO_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const request = tx.objectStore(SEQUENCE_AUDIO_STORE).get(id);
                request.onsuccess = () =>
                    resolve((request.result as SequenceAudioRecord | undefined) || null);
                request.onerror = () => reject(request.error);
            },
            { skipIfMissing: true, fallbackValue: null }
        );
    } catch {
        idbRec = null;
    }
    if (idbRec && idbRec.blob) return idbRec;

    const diskRec = await fetchAudioFromDisk(
        `/api/storage/audio/${encodeURIComponent(storyId)}/sequence/${safeSeqIdx}`,
        { id, storyId, seqIdx: safeSeqIdx }
    );
    return (diskRec as SequenceAudioRecord | null) || idbRec;
}

export async function listStorySequenceAudioMeta(
    store: ResilientIdbStore,
    storyId: string
): Promise<SequenceAudioMeta[]> {
    if (!storyId) return [];
    const [idbMeta, diskMeta] = await Promise.all([
        store.runTransaction<SequenceAudioMeta[]>(
            SEQUENCE_AUDIO_STORE,
            'readonly',
            (tx, _db, resolve, reject) => {
                const index = tx.objectStore(SEQUENCE_AUDIO_STORE).index('storyId');
                const metaList: SequenceAudioMeta[] = [];
                const request = index.openCursor(IDBKeyRange.only(storyId));
                request.onsuccess = (event) => {
                    const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>)
                        .result;
                    if (cursor) {
                        const r = cursor.value as SequenceAudioRecord | undefined;
                        if (r) {
                            metaList.push({
                                id: r.id,
                                storyId: r.storyId,
                                seqIdx: r.seqIdx,
                                mimeType: r.mimeType,
                                durationSec: r.durationSec,
                                includedSceneIndices: Array.isArray(r.includedSceneIndices)
                                    ? r.includedSceneIndices
                                    : [],
                                totalScenesInStructure: r.totalScenesInStructure || 0,
                                sceneHashes: r.sceneHashes || {},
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
            },
            { skipIfMissing: true, fallbackValue: [] }
        ).catch(() => []),
        fetchAudioMetaFromDisk(storyId)
    ]);

    const bySeq = new Map<number, SequenceAudioMeta>();
    for (const m of idbMeta) {
        if (m && m.seqIdx !== undefined) bySeq.set(Number(m.seqIdx), m);
    }
    for (const m of diskMeta?.sequences || []) {
        const seqNum = Number(m.seqIdx);
        const normalized: SequenceAudioMeta = {
            ...m,
            id: m.id || `${storyId}:seq:${seqNum}`,
            storyId,
            seqIdx: seqNum,
            includedSceneIndices: Array.isArray(m.includedSceneIndices)
                ? m.includedSceneIndices
                : [],
            totalScenesInStructure: m.totalScenesInStructure || 0,
            sceneHashes: m.sceneHashes || {}
        };
        const prev = bySeq.get(seqNum);
        if (!prev || (Number(normalized.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
            bySeq.set(seqNum, normalized);
        }
    }
    return Array.from(bySeq.values());
}

export async function getAllStorySequenceAudioRecords(
    store: ResilientIdbStore,
    storyId: string
): Promise<SequenceAudioRecord[]> {
    if (!storyId) return [];
    const idbRecords = await store.runTransaction<SequenceAudioRecord[]>(
        SEQUENCE_AUDIO_STORE,
        'readonly',
        (tx, _db, resolve, reject) => {
            const index = tx.objectStore(SEQUENCE_AUDIO_STORE).index('storyId');
            const request = index.getAll(storyId);
            request.onsuccess = () =>
                resolve((request.result as SequenceAudioRecord[] | undefined) || []);
            request.onerror = () => reject(request.error);
        },
        { skipIfMissing: true, fallbackValue: [] }
    ).catch(() => []);

    const bySeq = new Map<number, SequenceAudioRecord>();
    for (const r of idbRecords) {
        if (r && r.blob) bySeq.set(Number(r.seqIdx), r);
    }

    const diskMeta = await fetchAudioMetaFromDisk(storyId);
    for (const m of diskMeta?.sequences || []) {
        const seqNum = Number(m.seqIdx);
        if (!bySeq.has(seqNum)) {
            const diskRec = await getSequenceAudioRecord(store, storyId, seqNum);
            if (diskRec && diskRec.blob) bySeq.set(seqNum, diskRec);
        }
    }
    return Array.from(bySeq.values());
}

export async function deleteSequenceAudioRecord(
    store: ResilientIdbStore,
    storyId: string,
    seqIdx: number
): Promise<void> {
    if (!storyId) return;
    const safeSeqIdx = Number(seqIdx);
    const id = `${storyId}:seq:${safeSeqIdx}`;
    const vaultAvailable = await probeLocalVaultAvailability();
    await Promise.all([
        vaultAvailable
            ? fetch(
                  `/api/storage/audio/${encodeURIComponent(storyId)}/sequence/${safeSeqIdx}`,
                  { method: 'DELETE' }
              ).catch(() => null)
            : Promise.resolve(null),
        store.runTransaction<void>(
            SEQUENCE_AUDIO_STORE,
            'readwrite',
            (tx, _db, resolve) => {
                tx.objectStore(SEQUENCE_AUDIO_STORE).delete(id);
                tx.oncomplete = () => resolve();
            },
            { skipIfMissing: true, fallbackValue: undefined }
        ).catch(() => {})
    ]);
}
