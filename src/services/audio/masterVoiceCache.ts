/**
 * @module services/audio/masterVoiceCache
 * Cached Master Identity Voice lookups: fast single-speaker cache check with bridge
 * HEAD verification, case/suffix-variant anchor lookup, and multi-speaker master-map
 * resolution that only hits Wave 1 (Breeze 2) for speakers missing a cached WAV.
 */

import {
    DEFAULT_SERVICE_URLS,
    migrateAudioDramaSettings,
    type AudioDramaSettings
} from '@/config';
import {
    getLiveStoryForAudio,
    isMasterVoiceRecordMatching,
    resolveSpeakerVoiceIdentity,
    type AudioStoryLike,
    type MasterVoiceRecordLike,
    type VoiceCastMember
} from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { studioCacheStore } from '@/services/storage';
import { ensureSpeakerMasterVoice } from './masterVoiceSynthesizer';
/**
 * Fast read-only check for an existing calibrated Master Identity Voice matching the current
 * voice profile, seed, and referenceText. Safe to run outside the Audio.cpp GPU lock.
 */
export async function getCachedSpeakerMasterVoice(
    speakerKey: VoiceCastMember | string | null | undefined,
    story: AudioStoryLike | null | undefined,
    settings: Partial<AudioDramaSettings> | Record<string, unknown> = {},
    targetUrl: string = DEFAULT_SERVICE_URLS.audioStudioBridge,
    signal: AbortSignal | null = null
): Promise<MasterVoiceRecordLike | null> {
    const identity = resolveSpeakerVoiceIdentity(speakerKey, story, settings);
    const { masterKey, uploadKey } = identity;

    let normalizedTarget = (targetUrl || DEFAULT_SERVICE_URLS.audioStudioBridge).trim();
    if (!/^https?:\/\//i.test(normalizedTarget)) normalizedTarget = 'http://' + normalizedTarget;
    normalizedTarget = normalizedTarget.replace(/\/+$/, '');

    const cachedRecord = (await studioCacheStore.getVoice(masterKey)) as
        | (MasterVoiceRecordLike & { uploadKey?: string })
        | null;
    if (isMasterVoiceRecordMatching(cachedRecord, identity, settings) && cachedRecord) {
        const checkKey = String(cachedRecord.uploadKey || uploadKey);
        const headRes = await fetchWithTimeout(
            `${normalizedTarget}/voices/${encodeURIComponent(checkKey)}`,
            { method: 'HEAD', ...(signal ? { signal } : {}) },
            2000
        ).catch(() => null);
        if (headRes && headRes.ok) {
            return { ...cachedRecord, uploadKey: checkKey };
        }
    }
    return null;
}

/** Looks up a calibrated Master Voice anchor record by speaker name across case/suffix variants. */
export function findSpeakerAnchor(
    anchorsMap: Map<string, MasterVoiceRecordLike> | null | undefined,
    speakerName: string
): MasterVoiceRecordLike | undefined {
    const spkBase = String(speakerName || '').trim();
    if (!anchorsMap || !spkBase) return undefined;
    const spkLower = spkBase.toLowerCase();
    return (
        anchorsMap.get(`${spkBase}_master`) ||
        anchorsMap.get(spkBase) ||
        anchorsMap.get(`${spkLower}_master`) ||
        anchorsMap.get(spkLower) ||
        (spkLower === 'narrator'
            ? anchorsMap.get('Narrator_master') || anchorsMap.get('NARRATOR_master')
            : undefined)
    );
}

/**
 * Resolves calibrated Master Voices from IndexedDB first, only hitting Wave 1 (Breeze 2)
 * when at least one speaker lacks a matching cached Master WAV.
 */
export async function resolveSpeakersMasterMap(
    uniqueSpeakers: string[],
    story: AudioStoryLike | null | undefined,
    settings: Partial<AudioDramaSettings> | Record<string, unknown>,
    bridgeUrl: string,
    signal: AbortSignal | null = null,
    activateWave1Fn: (() => Promise<unknown>) | null = null
): Promise<{ anchorsMap: Map<string, MasterVoiceRecordLike>; calibratedFromCache: boolean }> {
    const liveStory = getLiveStoryForAudio(story);
    const effectiveSettings = migrateAudioDramaSettings(settings) as Partial<AudioDramaSettings> &
        Record<string, unknown>;
    const resolvedSettings: Record<string, unknown> = {
        ...effectiveSettings,
        forceRecalibrate: Boolean(
            (settings as Record<string, unknown>)?.forceRecalibrate ||
                effectiveSettings?.forceRecalibrate
        )
    };
    const anchorsMap = new Map<string, MasterVoiceRecordLike>();
    const speakersList = Array.from(new Set((uniqueSpeakers || []).filter(Boolean)));
    if (speakersList.length === 0) return { anchorsMap, calibratedFromCache: true };

    const missingSpeakers: string[] = [];
    const cleanBridgeUrl = String(bridgeUrl || DEFAULT_SERVICE_URLS.audioStudioBridge)
        .trim()
        .replace(/\/+$/, '');

    const recordSpeaker = (spk: string, rec: MasterVoiceRecordLike | null | undefined): void => {
        if (!rec) return;
        const trimmed = String(spk || '').trim();
        const lower = trimmed.toLowerCase();
        const isNarratorSpk = lower === 'narrator';
        anchorsMap.set(spk + '_master', rec);
        anchorsMap.set(spk, rec);
        if (lower) {
            anchorsMap.set(lower + '_master', rec);
            anchorsMap.set(lower, rec);
        }
        if (isNarratorSpk) {
            anchorsMap.set('Narrator_master', rec);
            anchorsMap.set('NARRATOR_master', rec);
            anchorsMap.set('Narrator', rec);
            anchorsMap.set('NARRATOR', rec);
        }
    };

    for (const spk of speakersList) {
        if (resolvedSettings.forceRecalibrate) {
            missingSpeakers.push(spk);
            continue;
        }
        const identity = resolveSpeakerVoiceIdentity(spk, liveStory, resolvedSettings);
        let cached: (MasterVoiceRecordLike & { uploadKey?: string }) | null;
        try {
            cached = (await studioCacheStore.getVoice(identity.masterKey)) as
                | (MasterVoiceRecordLike & { uploadKey?: string })
                | null;
        } catch {
            cached = null;
        }
        if (isMasterVoiceRecordMatching(cached, identity, resolvedSettings) && cached) {
            const checkKey = String(cached.uploadKey || identity.uploadKey);
            const headRes = checkKey
                ? await fetchWithTimeout(
                      `${cleanBridgeUrl}/voices/${encodeURIComponent(checkKey)}`,
                      { method: 'HEAD', ...(signal ? { signal } : {}) },
                      2000
                  ).catch(() => null)
                : null;
            const existsOnDisk = Boolean(checkKey && headRes && headRes.ok);
            if (existsOnDisk) {
                recordSpeaker(spk, cached);
            } else {
                missingSpeakers.push(spk);
            }
        } else {
            missingSpeakers.push(spk);
        }
    }

    if (missingSpeakers.length === 0) {
        return { anchorsMap, calibratedFromCache: true };
    }

    if (typeof activateWave1Fn === 'function') {
        await activateWave1Fn();
    }

    for (const spk of speakersList) {
        try {
            const latestStory = getLiveStoryForAudio(liveStory);
            const rec = await ensureSpeakerMasterVoice(
                spk,
                latestStory,
                resolvedSettings,
                bridgeUrl,
                signal
            );
            recordSpeaker(spk, rec);
        } catch (mErr) {
            console.warn(
                '[Hybrid Studio] Wave 1 master voice calibration warning for "' + spk + '":',
                mErr instanceof Error ? mErr.message : mErr
            );
        }
    }

    for (const spk of speakersList) {
        const rec = anchorsMap.get(spk) as (MasterVoiceRecordLike & { uploadKey?: string }) | undefined;
        if (rec?.uploadKey) {
            const recheck = await fetchWithTimeout(
                `${cleanBridgeUrl}/voices/${encodeURIComponent(rec.uploadKey)}`,
                { method: 'HEAD', ...(signal ? { signal } : {}) },
                2000
            ).catch(() => null);
            if (!recheck || !recheck.ok) {
                try {
                    const latestStory = getLiveStoryForAudio(liveStory);
                    const regenerated = await ensureSpeakerMasterVoice(
                        spk,
                        latestStory,
                        { ...resolvedSettings, forceRecalibrate: true },
                        bridgeUrl,
                        signal
                    );
                    recordSpeaker(spk, regenerated);
                } catch (reErr) {
                    console.warn(
                        '[Hybrid Studio] Re-calibration warning for "' + spk + '":',
                        reErr instanceof Error ? reErr.message : reErr
                    );
                }
            }
        }
    }
    return { anchorsMap, calibratedFromCache: false };
}
