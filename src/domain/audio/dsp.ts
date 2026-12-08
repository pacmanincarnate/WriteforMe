/**
 * @module domain/audio/dsp
 * Pure PCM audio analysis (RMS, YIN F0, jitter, HNR), ASR verification (WER, boundary
 * truncation, meta-token leakage), chunk bisection, LUFS loudness metering & leveling,
 * room tone synthesis, raised-cosine fades, 75Hz high-pass filter, and RIFF WAV encoding.
 */

export * from './dspTypes';
export * from './pcmAnalysis';
export * from './transcriptVerification';
export * from './dspLoudness';

export function encodeFloat32PcmToWavBlob(
    samples: Float32Array | number[],
    sampleRate: number
): Blob {
    const numSamples = samples.length;
    const bytesPerSample = 2;
    const dataSize = numSamples * bytesPerSample;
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
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
    }

    return new Blob([buffer], { type: 'audio/wav' });
}

