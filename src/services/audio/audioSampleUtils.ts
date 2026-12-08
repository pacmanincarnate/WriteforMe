/**
 * @module services/audio/audioSampleUtils
 * AudioBuffer-level sample utilities: joint RMS + ZCR speech/static VAD trimming with
 * cosine fades, blob sanitization, and sequential blob stitching with LUFS mastering.
 */

import { AUDIO_DSP_DEFAULTS } from '@/config';
import {
    applyHighPass75Hz,
    applyRaisedCosineFades,
    encodeFloat32PcmToWavBlob,
    levelSamplesToLufs
} from '@/domain/audio';
import {
    decodeAudioBlobToSamples,
    encodeAudioBufferToWavBlob,
    getAudioContextCtor
} from './audioWavCodec';
import type { DecodedAudioResult } from './audioWavCodec';
import { encodeFloat32PcmToMp3Blob } from './studioMasteringWorker';
export type AudioBufferWithFlags = AudioBuffer & {
    _isInvalidSpeech?: boolean;
};

export interface SanitizeAudioResult {
    blob: Blob;
    isInvalid: boolean;
}

/**
 * Joint RMS + ZCR speech/static VAD trimmer that removes leading dead air, trailing silence,
 * and autoregressive decoder static with smooth cosine fades.
 */
export function cleanAndTrimAudioBuffer(
    audioBuf: AudioBufferWithFlags,
    audioCtx: AudioContext | null = null,
    wordCount = 10
): AudioBufferWithFlags {
    if (!audioBuf || audioBuf.duration <= 0.2) return audioBuf;

    const channelCount = audioBuf.numberOfChannels;
    const sampleRate = audioBuf.sampleRate;
    const totalSamples = audioBuf.length;
    const data = audioBuf.getChannelData(0);

    const windowSize = Math.floor(sampleRate * 0.025);
    const hopSize = Math.floor(sampleRate * 0.01);
    if (totalSamples <= windowSize) return audioBuf;

    const safeWords = Math.max(1, wordCount || 1);
    const maxSpeechDurationSec = Math.max(2.5, safeWords / 1.0 + 2.5);
    const maxSpeechSampleLimit = Math.min(
        totalSamples,
        Math.floor(maxSpeechDurationSec * sampleRate)
    );

    const isSpeechWindow = (startIdx: number): boolean => {
        let sumSq = 0;
        let zeroCrossings = 0;
        let prevVal = data[startIdx];

        for (let j = 0; j < windowSize; j++) {
            const val = data[startIdx + j];
            sumSq += val * val;
            if (j > 0 && ((val >= 0 && prevVal < 0) || (val < 0 && prevVal >= 0))) {
                zeroCrossings++;
            }
            prevVal = val;
        }

        const rms = Math.sqrt(sumSq / windowSize);
        const zcr = zeroCrossings / (windowSize - 1);

        if (rms < 0.006) return false;
        if (zcr > 0.42) return false;
        if (zcr > 0.35 && rms < 0.04) return false;
        return true;
    };

    let firstSpeechSample = -1;
    let lastSpeechSample = -1;

    for (let i = 0; i <= totalSamples - windowSize; i += hopSize) {
        if (i > maxSpeechSampleLimit) break;
        if (isSpeechWindow(i)) {
            if (firstSpeechSample === -1) {
                firstSpeechSample = i;
            }
            lastSpeechSample = i + windowSize;
        }
    }

    if (firstSpeechSample === -1 || lastSpeechSample <= firstSpeechSample) {
        console.warn(
            `[Audio Drama] Pure static or silent runaway chunk detected (${audioBuf.duration.toFixed(
                2
            )}s for ${safeWords} words).`
        );
        const AudioCtx = getAudioContextCtor();
        const ctx = audioCtx || new AudioCtx();
        const silenceSamples = Math.floor(sampleRate * 0.25);
        const silenceBuf = ctx.createBuffer(
            channelCount,
            silenceSamples,
            sampleRate
        ) as AudioBufferWithFlags;
        silenceBuf._isInvalidSpeech = true;
        return silenceBuf;
    }

    const prePadSamples = Math.floor(sampleRate * 0.06);
    const targetStartSample = Math.max(0, firstSpeechSample - prePadSamples);
    const postPadSamples = Math.floor(sampleRate * 0.15);
    const targetEndSample = Math.min(totalSamples, lastSpeechSample + postPadSamples);

    const leadingSilenceSec = targetStartSample / sampleRate;
    const trailingSilenceSec = (totalSamples - targetEndSample) / sampleRate;

    if (leadingSilenceSec < 0.12 && trailingSilenceSec < 0.25) {
        return audioBuf;
    }

    const trimmedLength = Math.max(
        Math.floor(sampleRate * 0.2),
        targetEndSample - targetStartSample
    );
    const AudioCtx = getAudioContextCtor();
    const ctx = audioCtx || new AudioCtx();
    const trimmedBuf = ctx.createBuffer(
        channelCount,
        trimmedLength,
        sampleRate
    ) as AudioBufferWithFlags;

    const fadeInLength = Math.min(Math.floor(sampleRate * 0.03), Math.floor(trimmedLength / 4));
    const fadeOutLength = Math.min(Math.floor(sampleRate * 0.04), Math.floor(trimmedLength / 4));
    const fadeOutStart = trimmedLength - fadeOutLength;

    for (let c = 0; c < channelCount; c++) {
        const src = audioBuf.getChannelData(c);
        const dst = trimmedBuf.getChannelData(c);

        const copyLen = Math.min(trimmedLength, totalSamples - targetStartSample);
        dst.set(src.subarray(targetStartSample, targetStartSample + copyLen));

        for (let f = 0; f < fadeInLength; f++) {
            const gain = 0.5 * (1 - Math.cos((Math.PI * f) / fadeInLength));
            dst[f] *= gain;
        }

        for (let f = 0; f < fadeOutLength; f++) {
            const gain = 0.5 * (1 + Math.cos((Math.PI * f) / fadeOutLength));
            dst[fadeOutStart + f] *= gain;
        }
    }

    if (leadingSilenceSec >= 0.15 || trailingSilenceSec >= 0.25) {
        console.log(
            `[Audio Drama] Cleaned & trimmed chunk (${audioBuf.duration.toFixed(
                2
            )}s -> ${trimmedBuf.duration.toFixed(2)}s | -${leadingSilenceSec.toFixed(
                2
            )}s lead, -${trailingSilenceSec.toFixed(2)}s tail).`
        );
    }

    return trimmedBuf;
}

export function trimTrailingAudioStatic(
    audioBuf: AudioBufferWithFlags,
    audioCtx: AudioContext | null = null,
    wordCount = 10
): AudioBufferWithFlags {
    return cleanAndTrimAudioBuffer(audioBuf, audioCtx, wordCount);
}

/** Decodes an audio Blob, trims silence and static, and re-encodes to a clean WAV Blob. */
export async function sanitizeAudioBlob(
    blob: Blob,
    wordCount = 10
): Promise<SanitizeAudioResult> {
    if (!blob || blob.size === 0) return { blob, isInvalid: false };
    const AudioCtx = getAudioContextCtor();
    const tempCtx = new AudioCtx();
    try {
        const ab = await blob.arrayBuffer();
        const rawBuf = await tempCtx.decodeAudioData(ab);
        const cleanedBuf = cleanAndTrimAudioBuffer(rawBuf, tempCtx, wordCount);
        if (cleanedBuf._isInvalidSpeech) {
            return { blob: encodeAudioBufferToWavBlob(cleanedBuf), isInvalid: true };
        }
        const cleanWavBlob = encodeAudioBufferToWavBlob(cleanedBuf);
        return { blob: cleanWavBlob, isInvalid: false };
    } catch (err) {
        console.warn('[Audio Drama] Could not decode/clean audio blob, using raw blob:', err);
        return { blob, isInvalid: false };
    } finally {
        try {
            await tempCtx.close();
        } catch {
            // Ignore close failure
        }
    }
}

/** Stitches an array of WAV/audio Blobs sequentially with a short silence gap and optional LUFS mastering. */
export async function stitchAudioBlobsWithPause(
    blobs: Blob[],
    pauseSec = 0.15,
    targetLufs: number | null = AUDIO_DSP_DEFAULTS.dialogueTargetLufs
): Promise<Blob | null> {
    if (!Array.isArray(blobs) || blobs.length === 0) return null;
    if (blobs.length === 1 && targetLufs === null) return blobs[0];

    const decodedList: DecodedAudioResult[] = [];
    for (const b of blobs) {
        try {
            const dec = await decodeAudioBlobToSamples(b);
            if (dec && dec.samples && dec.samples.length > 0) decodedList.push(dec);
        } catch {
            // Skip undecodable chunk
        }
    }
    if (decodedList.length === 0) return blobs[0] || null;

    const targetSr = decodedList[0].sampleRate || AUDIO_DSP_DEFAULTS.defaultSampleRate;
    const pauseSamples = Math.round(pauseSec * targetSr);
    const totalSamples = decodedList.reduce(
        (acc, d, idx) => acc + d.samples.length + (idx < decodedList.length - 1 ? pauseSamples : 0),
        0
    );
    const combined = new Float32Array(totalSamples);
    let offset = 0;

    for (let idx = 0; idx < decodedList.length; idx++) {
        const dt = decodedList[idx];
        if (dt.sampleRate === targetSr) {
            combined.set(dt.samples, offset);
            offset += dt.samples.length;
        } else {
            const outLen = Math.round(dt.samples.length * (targetSr / dt.sampleRate));
            const ratio = dt.sampleRate / targetSr;
            for (let s = 0; s < outLen && offset + s < combined.length; s++) {
                combined[offset + s] = dt.samples[Math.floor(s * ratio)] || 0;
            }
            offset += outLen;
        }
        if (idx < decodedList.length - 1) offset += pauseSamples;
    }

    if (typeof targetLufs === 'number' && Number.isFinite(targetLufs)) {
        applyHighPass75Hz(combined, targetSr);
        applyRaisedCosineFades(combined, targetSr, AUDIO_DSP_DEFAULTS.fadeMs);
        levelSamplesToLufs(combined, targetSr, targetLufs, AUDIO_DSP_DEFAULTS.peakLimitDb);
    }
    try {
        return await encodeFloat32PcmToMp3Blob(combined, targetSr, AUDIO_DSP_DEFAULTS.mp3BitrateKbps);
    } catch {
        return encodeFloat32PcmToWavBlob(combined, targetSr);
    }
}
