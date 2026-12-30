/**
 * @module services/audio/masterVoiceSynthesizer
 * Master Identity Voice calibration (Wave 1 Breeze 2): synthesizes a reference WAV when
 * missing, uploads it to the Audio Studio Bridge cache, and anchors metadata in
 * IndexedDB `studioCacheStore`.
 */

import { DEFAULT_SERVICE_URLS, type AudioDramaSettings } from '@/config';
import {
    BREEZE_MASTER_GUIDANCE_SCALE,
    analyzeAudioPcmData,
    estimateReferenceTextSeconds,
    isMasterVoiceRecordMatching,
    resolveSpeakerVoiceIdentity,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { studioCacheStore } from '@/services/storage';
import { decodeAudioBlobToSamples } from './codec';
import type { MasterVoiceRecord } from './masterVoiceTypes';
/**
 * Ensures a calibrated Master Identity Voice reference WAV exists for the speaker.
 * Synthesizes via Breeze 2 when missing, uploads to the Audio Studio Bridge cache,
 * and stores metadata in IndexedDB `studioCacheStore`.
 */
export async function ensureSpeakerMasterVoice(
    speakerKey: VoiceCastMember | string | null | undefined,
    story: AudioStoryLike | null | undefined,
    settings: Partial<AudioDramaSettings> | Record<string, unknown> = {},
    targetUrl: string = DEFAULT_SERVICE_URLS.audioStudioBridge,
    signal: AbortSignal | null = null
): Promise<MasterVoiceRecord> {
    const identity = resolveSpeakerVoiceIdentity(speakerKey, story, settings);
    const {
        normalizedSpk,
        masterKey,
        promptInstruction,
        baseSeed,
        guidanceScale = BREEZE_MASTER_GUIDANCE_SCALE,
        expectedReferenceText,
        sigHash,
        uploadKey,
        effectiveSettings
    } = identity;

    const effRec = effectiveSettings as Record<string, unknown>;
    const modelId =
        typeof effRec.breezeModelId === 'string' &&
        effRec.breezeModelId &&
        effRec.breezeModelId !== 'breeze_director'
            ? effRec.breezeModelId
            : 'breeze-tts';

    let normalizedTarget = (targetUrl || DEFAULT_SERVICE_URLS.audioStudioBridge).trim();
    if (!/^https?:\/\//i.test(normalizedTarget)) normalizedTarget = 'http://' + normalizedTarget;
    normalizedTarget = normalizedTarget.replace(/\/+$/, '');

    const cachedRecord = (await studioCacheStore.getVoice(masterKey)) as MasterVoiceRecord | null;
    if (isMasterVoiceRecordMatching(cachedRecord, identity, settings) && cachedRecord) {
        const checkKey = cachedRecord.uploadKey || uploadKey;
        const headRes = await fetchWithTimeout(
            `${normalizedTarget}/voices/${encodeURIComponent(checkKey)}`,
            { method: 'HEAD', ...(signal ? { signal } : {}) },
            2000
        ).catch(() => null);
        if (headRes && headRes.ok) {
            console.log(
                `[Hybrid Studio] Reusing saved Master Voice for "${normalizedSpk}" (Sig: ${sigHash}, Seed #${baseSeed}, Path: ${cachedRecord.refPath}).`
            );
            return { ...cachedRecord, uploadKey: checkKey };
        }
        console.log(
            `[Hybrid Studio] Saved voice sample for "${normalizedSpk}" was missing on bridge disk — regenerating deterministically from Seed #${baseSeed} (Sig: ${sigHash}).`
        );
    }

    console.log(
        `[Hybrid Studio] Calibrating Master Voice for "${normalizedSpk}" (Sig: ${sigHash}, Seed #${baseSeed}, CFG: ${guidanceScale}, Ref ~${estimateReferenceTextSeconds(
            expectedReferenceText
        )}s, Profile "${promptInstruction.substring(0, 80)}...") via Breeze 2...`
    );

    const synthPayload = {
        model: modelId,
        task: 'tts',
        input: expectedReferenceText,
        instruct: promptInstruction,
        guidance_scale: guidanceScale,
        temperature: 0.35,
        seed: baseSeed,
        response_format: 'wav'
    };

    const synthRes = await fetchWithTimeout(
        `${normalizedTarget}/v1/audio/speech`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(synthPayload),
            ...(signal ? { signal } : {})
        },
        90000
    );

    if (!synthRes.ok) {
        const errText = await synthRes.text().catch(() => '');
        // The status tells `problemInWords` what to say; who the voice is for is said by the caller.
        throw new Error(`Audio.cpp answered with an error (${synthRes.status}): ${errText || synthRes.statusText}`);
    }

    const masterBlob = await synthRes.blob();

    let f0 = 150;
    try {
        const decoded = await decodeAudioBlobToSamples(masterBlob);
        const analysis = analyzeAudioPcmData(decoded.samples, decoded.sampleRate);
        if (analysis && analysis.medianF0 > 0) f0 = analysis.medianF0;
    } catch {
        // Keep default fallback F0 when WebAudio decode is unavailable
    }

    let refPath: string | null = null;
    try {
        const uploadRes = await fetchWithTimeout(
            `${normalizedTarget}/voices/${encodeURIComponent(uploadKey)}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'audio/wav' },
                body: masterBlob,
                ...(signal ? { signal } : {})
            },
            15000
        );

        if (uploadRes && uploadRes.ok) {
            const uploadData = (await uploadRes.json()) as { refPath?: unknown };
            if (uploadData && typeof uploadData.refPath === 'string' && uploadData.refPath) {
                refPath = uploadData.refPath;
            }
        }
    } catch (upErr) {
        console.warn(
            `[Hybrid Studio] Could not upload master WAV to bridge for "${normalizedSpk}":`,
            upErr instanceof Error ? upErr.message : upErr
        );
    }

    if (!refPath) {
        console.warn(
            `[Hybrid Studio] Bridge did not return a disk refPath for "${normalizedSpk}"; skipping WAV base64 storage in IndexedDB.`
        );
    }

    const record: MasterVoiceRecord = {
        key: masterKey,
        uploadKey,
        speakerKey: normalizedSpk,
        refPath: refPath || null,
        f0,
        seed: baseSeed,
        guidanceScale,
        calibratedAt: Date.now(),
        promptInstruction,
        signatureHash: sigHash,
        referenceText: expectedReferenceText
    };

    await studioCacheStore.putVoice(
        masterKey,
        record as unknown as Record<string, unknown>
    );
    console.log(
        `[Hybrid Studio] Master Voice calibrated and anchored for "${normalizedSpk}" (Sig: ${sigHash}, F0: ${f0}Hz, Path: ${
            refPath || 'unavailable'
        }).`
    );
    return { ...record, _freshAudioBlob: masterBlob };
}
