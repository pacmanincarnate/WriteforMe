/**
 * @module services/audio/audioChunkStitcher
 * Broadcast MP3 stitching for synthesized TTS chunks: DSP leveling, cadence pauses,
 * pink-noise room tone, and LAME encoding with cue timeline metadata.
 */

import { AUDIO_DSP_DEFAULTS } from '@/config';
import {
    applyHighPass75Hz,
    applyRaisedCosineFades,
    generatePinkNoiseRoomTone,
    levelSamplesToLufs
} from '@/domain/audio';
import type {
    StitchChunksOptions,
    StitchedAudioWithMeta
} from './audioExportTypes';
import { getAudioContextCtor } from './audioExportHelpers';
import { cleanAndTrimAudioBuffer } from './codec';
import { ensureLameJs } from '@/services/documents';
import type { TtsChunkInput } from './synthesizer';
/**
 * Stitches an array of synthesized audio chunks (`audioUrl` Blobs) with dramatic cadence
 * pauses and encodes the combined master audio stream into a broadcast-quality MP3 Blob.
 */
export async function stitchAndEncodeChunksToMp3(
    chunks: TtsChunkInput[],
    options: StitchChunksOptions & { returnMeta: true }
): Promise<StitchedAudioWithMeta>;
export async function stitchAndEncodeChunksToMp3(
    chunks: TtsChunkInput[],
    options?: StitchChunksOptions
): Promise<Blob | StitchedAudioWithMeta>;
export async function stitchAndEncodeChunksToMp3(
    chunks: TtsChunkInput[],
    options: StitchChunksOptions = {}
): Promise<Blob | StitchedAudioWithMeta> {
    const lamejs = await ensureLameJs();
    if (!lamejs || !lamejs.Mp3Encoder) {
        throw new Error('MP3 encoder library failed to initialize.');
    }

    const validChunks = (chunks || []).filter((c) => c && c.audioUrl);
    if (validChunks.length === 0) {
        throw new Error('No synthesized audio chunks available to encode.');
    }

    const dialoguePauseMs = options.dialoguePauseMs ?? 240;
    const narratorPauseMs = options.narratorPauseMs ?? 440;
    const kbps = options.kbps || AUDIO_DSP_DEFAULTS.mp3BitrateKbps;

    const AudioCtx = getAudioContextCtor();
    const tempCtx = new AudioCtx();
    const decodedItems: Array<{
        audioBuf: AudioBuffer;
        speaker: string;
        isNarrator: boolean;
        text: string;
        pauseAfterMs: number | undefined;
    }> = [];

    try {
        for (let i = 0; i < validChunks.length; i++) {
            const ch = validChunks[i];
            let ab: ArrayBuffer;
            try {
                const resp = await fetch(String(ch.audioUrl));
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                ab = await resp.arrayBuffer();
            } catch (fetchErr) {
                console.warn(
                    `[Audio Drama] Could not fetch audio blob for line ${i + 1} (${
                        ch.speaker || 'Narrator'
                    }):`,
                    fetchErr
                );
                continue;
            }
            if (!ab || ab.byteLength === 0) continue;

            const rawAudioBuf = await tempCtx.decodeAudioData(ab);
            const wordCount =
                ch.wordCount ||
                (ch.spokenText
                    ? (ch.spokenText.match(/\b\w+\b/g) || []).length
                    : ch.text
                      ? (ch.text.match(/\b\w+\b/g) || []).length
                      : 10);
            const audioBuf = cleanAndTrimAudioBuffer(rawAudioBuf, tempCtx, wordCount);

            decodedItems.push({
                audioBuf,
                speaker: ch.speaker || 'Narrator',
                isNarrator: !ch.speaker || String(ch.speaker).toLowerCase() === 'narrator',
                text: ch.cleanText || ch.spokenText || ch.text || '',
                pauseAfterMs: ch.pauseAfterMs
            });
        }
    } finally {
        try {
            await tempCtx.close();
        } catch {
            // Ignore AudioContext close error
        }
    }

    if (decodedItems.length === 0) {
        throw new Error('Failed to decode audio chunks.');
    }

    const rawSampleRate =
        decodedItems[0].audioBuf.sampleRate || AUDIO_DSP_DEFAULTS.fallbackTtsSampleRate;
    const targetSampleRate =
        rawSampleRate >= 16000 && rawSampleRate <= 48000
            ? rawSampleRate
            : AUDIO_DSP_DEFAULTS.fallbackTtsSampleRate;

    let totalLengthSamples = 0;
    const itemLayouts: Array<{
        item: (typeof decodedItems)[number];
        rawChannel: Float32Array;
        srcRate: number;
        chunkSamples: number;
        pauseSamples: number;
    }> = [];

    for (let i = 0; i < decodedItems.length; i++) {
        const item = decodedItems[i];
        const buf = item.audioBuf;

        const rawChannel = new Float32Array(buf.getChannelData(0));
        applyHighPass75Hz(rawChannel, buf.sampleRate);
        applyRaisedCosineFades(rawChannel, buf.sampleRate, AUDIO_DSP_DEFAULTS.fadeMs);
        const targetLufs = item.isNarrator
            ? AUDIO_DSP_DEFAULTS.narratorTargetLufs
            : AUDIO_DSP_DEFAULTS.dialogueTargetLufs;
        levelSamplesToLufs(rawChannel, buf.sampleRate, targetLufs, AUDIO_DSP_DEFAULTS.peakLimitDb);

        const chunkSamples = Math.round(buf.duration * targetSampleRate);
        let pauseSamples = 0;
        if (i < decodedItems.length - 1) {
            const currentIsNarrator = item.isNarrator;
            const nextIsNarrator = decodedItems[i + 1].isNarrator;
            const pauseMs =
                item.pauseAfterMs !== undefined && item.pauseAfterMs !== null
                    ? item.pauseAfterMs
                    : currentIsNarrator || nextIsNarrator
                      ? narratorPauseMs
                      : dialoguePauseMs;
            pauseSamples = Math.round((Math.max(0, pauseMs) / 1000) * targetSampleRate);
        }
        itemLayouts.push({
            item,
            rawChannel,
            srcRate: buf.sampleRate,
            chunkSamples,
            pauseSamples
        });
        totalLengthSamples += chunkSamples + pauseSamples;
    }

    const endPaddingSamples = Math.round(0.5 * targetSampleRate);
    totalLengthSamples += endPaddingSamples;

    const masterPcm = new Float32Array(totalLengthSamples);
    let writePos = 0;
    const cueTimeline: StitchedAudioWithMeta['cueTimeline'] = [];

    for (let i = 0; i < itemLayouts.length; i++) {
        const { item, rawChannel, srcRate, chunkSamples, pauseSamples } = itemLayouts[i];
        const chunkStartSamples = writePos;

        if (srcRate === targetSampleRate) {
            const copyLen = Math.min(rawChannel.length, masterPcm.length - writePos);
            masterPcm.set(rawChannel.subarray(0, copyLen), writePos);
            writePos += copyLen;
        } else {
            const ratio = srcRate / targetSampleRate;
            for (let s = 0; s < chunkSamples && writePos + s < masterPcm.length; s++) {
                const srcIdx = s * ratio;
                const idxFloor = Math.floor(srcIdx);
                const idxCeil = Math.min(rawChannel.length - 1, idxFloor + 1);
                const frac = srcIdx - idxFloor;
                masterPcm[writePos + s] =
                    rawChannel[idxFloor] * (1 - frac) + rawChannel[idxCeil] * frac;
            }
            writePos += chunkSamples;
        }

        const chunkEndSamples = writePos;
        const chunkStartSec = Number((chunkStartSamples / targetSampleRate).toFixed(3));
        const chunkEndSec = Number(
            Math.max(chunkStartSec + 0.05, chunkEndSamples / targetSampleRate).toFixed(3)
        );
        if (item.text) {
            cueTimeline.push({
                index: cueTimeline.length,
                startSec: chunkStartSec,
                endSec: chunkEndSec,
                text: item.text,
                spokenText: item.text,
                speaker: item.speaker || 'Narrator'
            });
        }

        writePos += pauseSamples;
    }

    const pinkBed = generatePinkNoiseRoomTone(masterPcm.length, -58.0);
    for (let k = 0; k < masterPcm.length; k++) {
        masterPcm[k] += pinkBed[k];
    }

    const mp3encoder = new lamejs.Mp3Encoder(1, targetSampleRate, kbps);
    const mp3Data: BlobPart[] = [];
    const sampleBlockSize = 1152;
    const pcmBlock = new Int16Array(sampleBlockSize);
    const totalSamples = masterPcm.length;

    for (let i = 0; i < totalSamples; i += sampleBlockSize) {
        const end = Math.min(i + sampleBlockSize, totalSamples);
        const blockLen = end - i;
        for (let j = 0; j < blockLen; j++) {
            const s = Math.max(-1, Math.min(1, masterPcm[i + j]));
            pcmBlock[j] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        const chunkToEncode =
            blockLen === sampleBlockSize ? pcmBlock : pcmBlock.subarray(0, blockLen);
        const mp3buf = mp3encoder.encodeBuffer(chunkToEncode);
        if (mp3buf.length > 0) {
            const copy = new Uint8Array(mp3buf.length);
            copy.set(mp3buf);
            mp3Data.push(copy);
        }
    }

    const mp3End = mp3encoder.flush();
    if (mp3End.length > 0) {
        const copyEnd = new Uint8Array(mp3End.length);
        copyEnd.set(mp3End);
        mp3Data.push(copyEnd);
    }

    const outBlob = new Blob(mp3Data, { type: 'audio/mp3' });
    const durationSec = Number((totalLengthSamples / targetSampleRate).toFixed(2));
    if (options.returnMeta) {
        return { blob: outBlob, durationSec, cueTimeline };
    }
    return outBlob;
}
