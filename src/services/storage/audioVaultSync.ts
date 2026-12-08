/**
 * @module services/storage/audioVaultSync
 * Local Disk Vault sync helpers for the audio store: upload audio with ASCII metadata
 * headers, fetch audio with header-merged metadata, and fetch per-story scene/sequence
 * metadata. Sibling-private: the original AudioStore kept these as private methods.
 */

import { toAsciiHeaderJson } from './imageStore';
import { probeLocalVaultAvailability } from './vaultDetector';
import type { SceneAudioMeta, SequenceAudioMeta } from './audioStoreTypes';

export async function uploadAudioToDisk(
    urlPath: string,
    blob: Blob,
    metaObj: Record<string, unknown> & { mimeType?: string }
): Promise<boolean> {
    if (!(await probeLocalVaultAvailability())) return false;
    try {
        const headerObj = { ...metaObj };
        let metaStr = toAsciiHeaderJson(headerObj);
        if (metaStr.length > 10240) {
            delete headerObj.cueTimeline;
            metaStr = toAsciiHeaderJson(headerObj);
        }
        const res = await fetch(urlPath, {
            method: 'PUT',
            headers: {
                'Content-Type': metaObj.mimeType || blob.type || 'audio/mpeg',
                'x-audio-meta': metaStr
            },
            body: blob
        });
        return Boolean(res && res.ok);
    } catch {
        return false;
    }
}

export async function fetchAudioFromDisk<T extends Record<string, unknown>>(
    urlPath: string,
    fallbackMeta: T
): Promise<(T & { blob: Blob; mimeType: string; sizeBytes: number }) | null> {
    if (!(await probeLocalVaultAvailability())) return null;
    try {
        const res = await fetch(urlPath, { method: 'GET' });
        if (!res || !res.ok) return null;
        const blob = await res.blob();
        if (!blob || blob.size <= 0) return null;
        let meta: Record<string, unknown> = {};
        const rawMeta = res.headers.get('x-audio-meta');
        if (rawMeta) {
            try {
                meta = JSON.parse(rawMeta) as Record<string, unknown>;
            } catch {
                meta = {};
            }
        }
        return {
            ...fallbackMeta,
            ...meta,
            blob,
            mimeType:
                String(meta.mimeType || '') ||
                res.headers.get('content-type') ||
                blob.type ||
                'audio/mpeg',
            sizeBytes: blob.size
        } as T & { blob: Blob; mimeType: string; sizeBytes: number };
    } catch {
        return null;
    }
}

export async function fetchAudioMetaFromDisk(storyId: string): Promise<{
    scenes: Partial<SceneAudioMeta>[];
    sequences: Partial<SequenceAudioMeta>[];
}> {
    if (!(await probeLocalVaultAvailability()) || !storyId) {
        return { scenes: [], sequences: [] };
    }
    try {
        const res = await fetch(`/api/storage/audio/${encodeURIComponent(storyId)}/meta`, {
            method: 'GET'
        });
        if (!res || !res.ok) return { scenes: [], sequences: [] };
        const json = (await res.json().catch(() => null)) as {
            scenes?: Partial<SceneAudioMeta>[];
            sequences?: Partial<SequenceAudioMeta>[];
        } | null;
        return {
            scenes: Array.isArray(json?.scenes) ? json.scenes : [],
            sequences: Array.isArray(json?.sequences) ? json.sequences : []
        };
    } catch {
        return { scenes: [], sequences: [] };
    }
}
