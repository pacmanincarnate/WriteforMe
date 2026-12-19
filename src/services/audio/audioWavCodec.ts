/**
 * @module services/audio/audioWavCodec
 * Audio blob decoding (Web Audio + zero-dependency RIFF WAV fast path) and pure-JavaScript
 * PCM 16-bit WAV encoding. `getAudioContextCtor` is sibling-private (not re-exported by the
 * codec aggregator), matching the original module's private surface.
 */
export interface DecodedAudioResult {
    audioBuf: AudioBuffer | null;
    samples: Float32Array;
    sampleRate: number;
    duration: number;
}

export const getAudioContextCtor = (): typeof AudioContext => {
    const win =
        typeof window !== 'undefined'
            ? (window as unknown as {
                  AudioContext?: typeof AudioContext;
                  webkitAudioContext?: typeof AudioContext;
              })
            : undefined;
    const Ctor = win?.AudioContext || win?.webkitAudioContext;
    if (!Ctor) {
        throw new Error('Web Audio API (AudioContext) is not available in this environment.');
    }
    return Ctor;
};

export async function decodeAudioBlobToSamples(audioBlob: Blob): Promise<DecodedAudioResult> {
    const arrayBuf = await audioBlob.arrayBuffer();
    const AudioCtx = getAudioContextCtor();
    const audioCtx = new AudioCtx();
    try {
        const audioBuf = await audioCtx.decodeAudioData(arrayBuf);
        const channelData = audioBuf.getChannelData(0);
        return {
            audioBuf,
            samples: channelData,
            sampleRate: audioBuf.sampleRate,
            duration: audioBuf.duration
        };
    } finally {
        try {
            await audioCtx.close();
        } catch {
            // Ignore AudioContext close error
        }
    }
}

/**
 * Fast zero-WebAudio PCM decoder for uncompressed RIFF WAV blobs (16-bit/32-bit PCM & IEEE Float32).
 * Falls back seamlessly to `AudioContext.decodeAudioData` for compressed formats (MP3/OGG/WebM).
 */
export async function decodeWavBlobDirect(audioBlob: Blob): Promise<DecodedAudioResult> {
    if (!audioBlob || typeof audioBlob.arrayBuffer !== 'function') {
        return decodeAudioBlobToSamples(audioBlob);
    }
    const mime = String(audioBlob.type || '').toLowerCase();
    if (
        mime &&
        !mime.includes('wav') &&
        !mime.includes('wave') &&
        mime !== 'application/octet-stream'
    ) {
        return decodeAudioBlobToSamples(audioBlob);
    }
    const arrayBuf = await audioBlob.arrayBuffer();
    if (arrayBuf.byteLength >= 44) {
        const view = new DataView(arrayBuf);
        const riff = String.fromCharCode(
            view.getUint8(0),
            view.getUint8(1),
            view.getUint8(2),
            view.getUint8(3)
        );
        const wave = String.fromCharCode(
            view.getUint8(8),
            view.getUint8(9),
            view.getUint8(10),
            view.getUint8(11)
        );
        if (riff === 'RIFF' && wave === 'WAVE') {
            let offset = 12;
            let audioFormat = 0;
            let numChannels = 1;
            let sampleRate = 44100;
            let bitsPerSample = 16;
            let dataOffset = -1;
            let dataSize = 0;
            while (offset + 8 <= arrayBuf.byteLength) {
                const chunkId = String.fromCharCode(
                    view.getUint8(offset),
                    view.getUint8(offset + 1),
                    view.getUint8(offset + 2),
                    view.getUint8(offset + 3)
                );
                const chunkSize = view.getUint32(offset + 4, true);
                const bodyOffset = offset + 8;
                if (chunkId === 'fmt ' && bodyOffset + 16 <= arrayBuf.byteLength) {
                    audioFormat = view.getUint16(bodyOffset, true);
                    numChannels = Math.max(1, view.getUint16(bodyOffset + 2, true));
                    sampleRate = view.getUint32(bodyOffset + 4, true) || 44100;
                    bitsPerSample = view.getUint16(bodyOffset + 14, true);
                } else if (chunkId === 'data') {
                    dataOffset = bodyOffset;
                    dataSize = Math.min(chunkSize, Math.max(0, arrayBuf.byteLength - bodyOffset));
                    break;
                }
                offset = bodyOffset + chunkSize + (chunkSize & 1);
            }
            if (
                dataOffset > 0 &&
                dataSize > 0 &&
                ((audioFormat === 1 && (bitsPerSample === 16 || bitsPerSample === 32)) ||
                    (audioFormat === 3 && bitsPerSample === 32))
            ) {
                const bytesPerFrame = (bitsPerSample / 8) * numChannels;
                const frameCount = Math.floor(dataSize / bytesPerFrame);
                if (frameCount > 0) {
                    const samples = new Float32Array(frameCount);
                    if (audioFormat === 1 && bitsPerSample === 16) {
                        if ((dataOffset & 1) === 0) {
                            const i16 = new Int16Array(
                                arrayBuf,
                                dataOffset,
                                frameCount * numChannels
                            );
                            if (numChannels === 1) {
                                for (let i = 0; i < frameCount; i++) {
                                    samples[i] = i16[i] / 32768;
                                }
                            } else {
                                for (let i = 0; i < frameCount; i++) {
                                    let sum = 0;
                                    const base = i * numChannels;
                                    for (let c = 0; c < numChannels; c++) sum += i16[base + c];
                                    samples[i] = sum / numChannels / 32768;
                                }
                            }
                        } else {
                            let pos = dataOffset;
                            for (let i = 0; i < frameCount; i++) {
                                let sum = 0;
                                for (let c = 0; c < numChannels; c++) {
                                    sum += view.getInt16(pos, true);
                                    pos += 2;
                                }
                                samples[i] = sum / numChannels / 32768;
                            }
                        }
                    } else if (audioFormat === 1 && bitsPerSample === 32) {
                        let pos = dataOffset;
                        for (let i = 0; i < frameCount; i++) {
                            let sum = 0;
                            for (let c = 0; c < numChannels; c++) {
                                sum += view.getInt32(pos, true);
                                pos += 4;
                            }
                            samples[i] = sum / numChannels / 2147483648;
                        }
                    } else {
                        let pos = dataOffset;
                        for (let i = 0; i < frameCount; i++) {
                            let sum = 0;
                            for (let c = 0; c < numChannels; c++) {
                                sum += view.getFloat32(pos, true);
                                pos += 4;
                            }
                            samples[i] = sum / numChannels;
                        }
                    }
                    return {
                        audioBuf: null,
                        samples,
                        sampleRate,
                        duration: frameCount / sampleRate
                    };
                }
            }
        }
    }
    const AudioCtx = getAudioContextCtor();
    const audioCtx = new AudioCtx();
    try {
        const audioBuf = await audioCtx.decodeAudioData(arrayBuf);
        const channelData = audioBuf.getChannelData(0);
        return {
            audioBuf,
            samples: channelData,
            sampleRate: audioBuf.sampleRate,
            duration: audioBuf.duration
        };
    } finally {
        try {
            await audioCtx.close();
        } catch {
            // Ignore AudioContext close error
        }
    }
}

/** Fast pure-JavaScript PCM 16-bit WAV encoder for Web Audio `AudioBuffer` instances. */
export function encodeAudioBufferToWavBlob(audioBuf: AudioBuffer): Blob {
    const numChannels = audioBuf.numberOfChannels;
    const sampleRate = audioBuf.sampleRate;
    const numSamples = audioBuf.length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = numSamples * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeString = (offset: number, str: string): void => {
        for (let i = 0; i < str.length; i++) {
            view.setUint8(offset + i, str.charCodeAt(i));
        }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    if (numChannels === 1) {
        const data = audioBuf.getChannelData(0);
        for (let i = 0; i < numSamples; i++) {
            const s = Math.max(-1, Math.min(1, data[i]));
            view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
            offset += 2;
        }
    } else {
        const channels: Float32Array[] = [];
        for (let c = 0; c < numChannels; c++) {
            channels.push(audioBuf.getChannelData(c));
        }
        for (let i = 0; i < numSamples; i++) {
            for (let c = 0; c < numChannels; c++) {
                const s = Math.max(-1, Math.min(1, channels[c][i]));
                view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
                offset += 2;
            }
        }
    }

    return new Blob([buffer], { type: 'audio/wav' });
}
