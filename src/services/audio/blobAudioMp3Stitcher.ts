/**
 * @module services/audio/blobAudioMp3Stitcher
 * Streaming full-novel stitcher: frame-aligned LAME encoding of stored scene/sequence
 * audio blobs with music beds, silence detection, and cadence gaps.
 */

import { AUDIO_DSP_DEFAULTS } from '@/config';
import { hasAudibleSpeech, mixMusicBed, resampleMono } from '@/domain/audio';
import type { StitchAudioClipItem, StitchBlobsOptions } from './audioExportTypes';
import { getAudioContextCtor } from './audioExportHelpers';
import { ensureLameJs } from '@/services/documents';
/** Thrown when stored clips hold room tone but no voice, so the export would be silent. */
export class SilentAudioError extends Error {
    readonly silentLabels: string[];

    constructor(silentLabels: string[], totalClips: number) {
        const shown = silentLabels.slice(0, 5).join(', ');
        const rest = silentLabels.length > 5 ? ` and ${silentLabels.length - 5} more` : '';
        super(
            `${silentLabels.length} of ${totalClips} audio clips have no voice in them (${shown}${rest}). ` +
                'The voice backend returned nothing when they were generated. Regenerate their audio, then export again.'
        );
        this.name = 'SilentAudioError';
        this.silentLabels = silentLabels;
    }
}
/**
 * Stitches an ordered list of existing audio Blobs (scene/sequence MP3/WAV blobs)
 * into a single MP3 Blob using streaming frame-aligned LAME encoding.
 */
export async function stitchAudioBlobsToMp3(
    items: StitchAudioClipItem[],
    options: StitchBlobsOptions = {}
): Promise<Blob> {
    const list = (items || []).filter((it) => it && it.blob);
    if (list.length === 0) {
        throw new Error('No audio clips available to stitch.');
    }

    const music = options.music || null;
    if (list.length === 1 && !(music && list[0].musicCue)) {
        const singleBlob = list[0].blob;
        const mime = String(singleBlob.type || '').toLowerCase();
        if (mime.includes('mpeg') || mime.includes('mp3')) {
            if (typeof options.onProgress === 'function') {
                options.onProgress({ current: 1, total: 1, label: list[0].label || 'Audio' });
            }
            return singleBlob;
        }
    }

    const lamejs = await ensureLameJs();
    if (!lamejs || !lamejs.Mp3Encoder) {
        throw new Error('MP3 encoder library failed to initialize.');
    }

    const kbps = options.kbps || AUDIO_DSP_DEFAULTS.mp3BitrateKbps;
    const defaultPauseMs = options.defaultPauseMs ?? 2000;
    const endPaddingMs = options.endPaddingMs ?? 500;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

    const AudioCtx = getAudioContextCtor();
    const audioCtx = new AudioCtx();
    let mp3encoder: InstanceType<typeof lamejs.Mp3Encoder> | null = null;
    const mp3Data: BlobPart[] = [];
    const sampleBlockSize = 1152;
    const pcmBlock = new Int16Array(sampleBlockSize);
    const zeroBlock = new Int16Array(sampleBlockSize);
    let pcmBlockPos = 0;
    let targetSampleRate: number = AUDIO_DSP_DEFAULTS.defaultSampleRate;

    const pushMp3Frame = (encoder: InstanceType<typeof lamejs.Mp3Encoder>, chunk: Int16Array): void => {
        const mp3buf = encoder.encodeBuffer(chunk);
        if (mp3buf && mp3buf.length > 0) {
            const copy = new Uint8Array(mp3buf.length);
            copy.set(mp3buf);
            mp3Data.push(copy);
        }
    };

    const pushFloatSample = (val: number): void => {
        if (!mp3encoder) return;
        const s = Math.max(-1, Math.min(1, val));
        pcmBlock[pcmBlockPos++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (pcmBlockPos === sampleBlockSize) {
            pushMp3Frame(mp3encoder, pcmBlock);
            pcmBlockPos = 0;
        }
    };

    const pushSilenceSamples = (count: number): void => {
        if (!mp3encoder) return;
        let remaining = Math.max(0, Math.round(count));
        if (remaining === 0) return;
        if (pcmBlockPos > 0) {
            const fillCount = Math.min(remaining, sampleBlockSize - pcmBlockPos);
            pcmBlock.fill(0, pcmBlockPos, pcmBlockPos + fillCount);
            pcmBlockPos += fillCount;
            remaining -= fillCount;
            if (pcmBlockPos === sampleBlockSize) {
                pushMp3Frame(mp3encoder, pcmBlock);
                pcmBlockPos = 0;
            }
        }
        while (remaining >= sampleBlockSize) {
            pushMp3Frame(mp3encoder, zeroBlock);
            remaining -= sampleBlockSize;
        }
        if (remaining > 0) {
            pcmBlock.fill(0, 0, remaining);
            pcmBlockPos = remaining;
        }
    };

    try {
        let encodedClipCount = 0;
        const silentLabels: string[] = [];
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (onProgress) {
                onProgress({
                    current: i + 1,
                    total: list.length,
                    label: item.label || `Clip ${i + 1}`
                });
            }
            const arrayBuf = await item.blob.arrayBuffer();
            if (!arrayBuf || arrayBuf.byteLength === 0) continue;

            const audioBuf = await audioCtx.decodeAudioData(arrayBuf);
            if (!mp3encoder) {
                const standardRates = [16000, 22050, 24000, 32000, 44100, 48000];
                const rawRate = Number(audioBuf.sampleRate) || 44100;
                targetSampleRate = standardRates.includes(rawRate) ? rawRate : 44100;
                mp3encoder = new lamejs.Mp3Encoder(1, targetSampleRate, kbps);
            }

            const numChannels = audioBuf.numberOfChannels || 1;
            const len = audioBuf.length;
            let monoSamples: Float32Array;
            if (numChannels === 1) {
                monoSamples = audioBuf.getChannelData(0);
            } else {
                monoSamples = new Float32Array(len);
                for (let ch = 0; ch < numChannels; ch++) {
                    const chData = audioBuf.getChannelData(ch);
                    for (let s = 0; s < len; s++) {
                        monoSamples[s] += chData[s] / numChannels;
                    }
                }
            }

            if (!hasAudibleSpeech(monoSamples)) {
                silentLabels.push(item.label || `Clip ${i + 1}`);
            }
            // Once one clip is known to be silent the export is going to fail, so the
            // remaining clips are only measured, not encoded.
            if (silentLabels.length > 0) continue;

            let clipSamples = resampleMono(monoSamples, audioBuf.sampleRate, targetSampleRate);
            if (music && item.musicCue) {
                const bed = await music.render(item.musicCue, clipSamples.length / targetSampleRate);
                if (bed) {
                    clipSamples = mixMusicBed(
                        clipSamples,
                        resampleMono(bed.samples, bed.sampleRate, targetSampleRate),
                        targetSampleRate,
                        music.musicDb === undefined ? {} : { musicDb: music.musicDb }
                    );
                }
            }
            for (let s = 0; s < clipSamples.length; s++) {
                pushFloatSample(clipSamples[s]);
            }

            encodedClipCount++;

            if (i < list.length - 1) {
                const pauseMs =
                    item.pauseAfterMs !== undefined && item.pauseAfterMs !== null
                        ? item.pauseAfterMs
                        : defaultPauseMs;
                pushSilenceSamples((Math.max(0, pauseMs) / 1000) * targetSampleRate);
            }

            await new Promise((r) => setTimeout(r, 0));
        }

        if (silentLabels.length > 0) {
            throw new SilentAudioError(silentLabels, list.length);
        }
        if (encodedClipCount === 0 || !mp3encoder) {
            throw new Error('Failed to decode stored audio clips for MP3 stitching.');
        }

        if (endPaddingMs > 0) {
            pushSilenceSamples((endPaddingMs / 1000) * targetSampleRate);
        }
        if (pcmBlockPos > 0) {
            pushMp3Frame(mp3encoder, pcmBlock.subarray(0, pcmBlockPos));
            pcmBlockPos = 0;
        }
        const mp3End = mp3encoder.flush();
        if (mp3End && mp3End.length > 0) {
            const copyEnd = new Uint8Array(mp3End.length);
            copyEnd.set(mp3End);
            mp3Data.push(copyEnd);
        }

        return new Blob(mp3Data, { type: 'audio/mpeg' });
    } finally {
        try {
            await audioCtx.close();
        } catch {
            // Ignore AudioContext close error
        }
    }
}
