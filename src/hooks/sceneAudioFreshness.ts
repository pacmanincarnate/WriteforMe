/**
 * @module hooks/sceneAudioFreshness
 * Scene prose extraction and offline-audio freshness checks: stored scene
 * audio is stale when the prose hash, cast update time, or voice-signature
 * hash no longer matches.
 */

import type { AudioDramaSettings } from '@/config';
import {
    computeSceneProseHash,
    computeSceneVoiceSignatureHash,
    sceneAudioText
} from '@/domain/audio';
import type { SceneAudioFreshnessResult } from './audioProductionTypes';
import type { AudioStoryRecord } from './useVoiceManagement';

/** Extracts plain prose text from string or object prose entry on a story. */
export function extractSceneProseText(
    storyObj: AudioStoryRecord | null | undefined,
    seqIdx: number,
    sceneIdx: number
): string {
    return sceneAudioText(storyObj, seqIdx, sceneIdx);
}

/** Checks whether stored offline scene audio still matches current prose hash and voice signatures. */
export function checkStoredSceneAudioFreshness(
    metaOrRecord:
        | { textHash?: string; voiceSigHash?: string; updatedAt?: number }
        | null
        | undefined,
    proseText: string,
    storyObj?: AudioStoryRecord | null,
    settingsObj?: AudioDramaSettings
): SceneAudioFreshnessResult {
    if (!metaOrRecord) return { fresh: false, reason: 'missing' };
    const cleanProse = String(proseText || '').trim();
    if (metaOrRecord.textHash && cleanProse) {
        const currentHash = computeSceneProseHash(cleanProse);
        if (currentHash && metaOrRecord.textHash !== currentHash) {
            return { fresh: false, reason: 'prose_changed' };
        }
    }
    if (
        storyObj?.audio_cast_updated_at &&
        metaOrRecord.updatedAt &&
        Number(metaOrRecord.updatedAt) < Number(storyObj.audio_cast_updated_at)
    ) {
        return { fresh: false, reason: 'voice_changed' };
    }
    if (metaOrRecord.voiceSigHash) {
        const curVoiceSig = computeSceneVoiceSignatureHash(cleanProse, storyObj, settingsObj);
        if (curVoiceSig && metaOrRecord.voiceSigHash !== curVoiceSig) {
            return { fresh: false, reason: 'voice_changed' };
        }
    }
    return { fresh: true, reason: null };
}
