/**
 * @module services/audio/silentAudio
 * Finds stored audio that holds room tone but no voice: what a scene looked like when the
 * voice backend returned nothing and the render was saved anyway.
 */

import { hasAudibleSpeech } from '@/domain/audio';
import { decodeAudioBlobToSamples } from './codec';

/** About a minute of 128 kbps MP3: enough to hear a voice without decoding a whole scene. */
const OPENING_BYTES = 1_000_000;

/**
 * True when a stored clip has a voice in it. The opening is sampled first; only a silent
 * opening costs a decode of the whole clip.
 */
export async function storedAudioHasVoice(blob: Blob | null | undefined): Promise<boolean> {
    if (!blob || blob.size === 0) return false;

    if (blob.size > OPENING_BYTES) {
        try {
            const opening = await decodeAudioBlobToSamples(blob.slice(0, OPENING_BYTES, blob.type));
            if (hasAudibleSpeech(opening.samples)) return true;
        } catch {
            // A cut-off file may not decode; the whole clip is decoded below.
        }
    }
    const whole = await decodeAudioBlobToSamples(blob);
    return hasAudibleSpeech(whole.samples);
}

export interface SequenceAudioCleanupStore {
    getAllStorySequenceAudioRecords?: (
        storyId: string
    ) => Promise<Array<{ seqIdx?: number | string; blob?: Blob | null }>>;
    deleteSequenceAudio?: (storyId: string, seqIdx: number) => Promise<void>;
}

/**
 * Deletes stitched sequence audio that has no voice, so an export falls back to the scenes
 * it was made from. Returns the sequence indices removed. A clip that cannot be decoded is kept.
 */
export async function removeSilentSequenceAudio(
    store: SequenceAudioCleanupStore | null | undefined,
    storyId: string | null | undefined
): Promise<number[]> {
    if (!store || !storyId) return [];
    if (
        typeof store.getAllStorySequenceAudioRecords !== 'function' ||
        typeof store.deleteSequenceAudio !== 'function'
    ) {
        return [];
    }
    const removed: number[] = [];
    const records = await store.getAllStorySequenceAudioRecords(storyId);
    for (const rec of records || []) {
        const seqIdx = Number(rec?.seqIdx);
        if (!rec?.blob || !Number.isInteger(seqIdx) || seqIdx < 0) continue;
        const voiced = await storedAudioHasVoice(rec.blob).catch(() => true);
        if (!voiced) {
            await store.deleteSequenceAudio(storyId, seqIdx);
            removed.push(seqIdx);
        }
    }
    return removed;
}
