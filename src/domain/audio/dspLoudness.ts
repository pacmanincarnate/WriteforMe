/**
 * @module domain/audio/dspLoudness
 * LUFS loudness metering, pink-noise room tone synthesis, raised-cosine fades,
 * 75Hz high-pass filtering, and loudness leveling.
 */

export function measureIntegratedLufs(
    samples: Float32Array | number[] | null | undefined,
    sampleRate?: number
): number {
    void sampleRate;
    if (!samples || samples.length === 0) return -100;

    const b0 = 1.53512485958697,
        b1 = -2.69169618940638,
        b2 = 1.19839281085285;
    const a1 = -1.69065929318241,
        a2 = 0.73248077421585;

    let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0;
    const stage1 = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
        const x = samples[i];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        stage1[i] = y;
    }

    const c0 = 1.0,
        c1 = -2.0,
        c2 = 1.0;
    const d1 = -1.99004745483398,
        d2 = 0.99007225036621;
    let rx1 = 0,
        rx2 = 0,
        ry1 = 0,
        ry2 = 0;
    let meanSquare = 0;
    for (let i = 0; i < stage1.length; i++) {
        const x = stage1[i];
        const y = c0 * x + c1 * rx1 + c2 * rx2 - d1 * ry1 - d2 * ry2;
        rx2 = rx1;
        rx1 = x;
        ry2 = ry1;
        ry1 = y;
        meanSquare += y * y;
    }

    meanSquare /= samples.length;
    if (meanSquare <= 1e-12) return -100;
    return Math.round((-0.691 + 10 * Math.log10(meanSquare)) * 10) / 10;
}

/** Synthesizes low-level pink noise room tone at the requested dBFS level. */
export function generatePinkNoiseRoomTone(numSamples: number, targetDb = -58.0): Float32Array {
    const buffer = new Float32Array(numSamples);
    let b0 = 0,
        b1 = 0,
        b2 = 0;
    const linearGain = Math.pow(10, targetDb / 20);

    for (let i = 0; i < numSamples; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        const pink = (b0 + b1 + b2 + white * 0.1848) * 0.5;
        buffer[i] = pink * linearGain;
    }
    return buffer;
}

/** Applies symmetrical raised-cosine fade-in and fade-out ramps in place. */
export function applyRaisedCosineFades(
    samples: Float32Array | number[],
    sampleRate: number,
    fadeMs = 15
): void {
    const fadeSamples = Math.min(
        Math.floor((fadeMs / 1000) * sampleRate),
        Math.floor(samples.length / 2)
    );
    for (let i = 0; i < fadeSamples; i++) {
        const gain = 0.5 * (1 - Math.cos(Math.PI * (i / fadeSamples)));
        samples[i] *= gain;
        samples[samples.length - 1 - i] *= gain;
    }
}

/** Applies an in-place 2nd-order Butterworth 75Hz high-pass rumble filter. */
export function applyHighPass75Hz(samples: Float32Array | number[], sampleRate: number): void {
    const omega = (2 * Math.PI * 75) / sampleRate;
    const cosOmega = Math.cos(omega);
    const alpha = Math.sin(omega) / (2 * Math.SQRT2);

    const a0 = 1 + alpha;
    const b0 = (1 + cosOmega) / 2 / a0;
    const b1 = -(1 + cosOmega) / a0;
    const b2 = (1 + cosOmega) / 2 / a0;
    const a1 = (-2 * cosOmega) / a0;
    const a2 = (1 - alpha) / a0;

    let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0;
    for (let i = 0; i < samples.length; i++) {
        const x = samples[i];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        samples[i] = y;
    }
}

/** Gain-levels PCM samples in place to a target integrated LUFS with peak ceiling protection. */
export function levelSamplesToLufs<T extends Float32Array | number[]>(
    samples: T,
    sampleRate: number,
    targetLufs = -18.0,
    peakLimitDb = -1.5
): T {
    const currentLufs = measureIntegratedLufs(samples, sampleRate);
    if (currentLufs <= -70) return samples;

    const deltaDb = targetLufs - currentLufs;
    const linearGain = Math.pow(10, deltaDb / 20);
    const maxPeak = Math.pow(10, peakLimitDb / 20);

    for (let i = 0; i < samples.length; i++) {
        let s = samples[i] * linearGain;
        if (s > maxPeak) s = maxPeak;
        else if (s < -maxPeak) s = -maxPeak;
        samples[i] = s;
    }
    return samples;
}

/** Encodes mono 32-bit float PCM samples into a 16-bit PCM RIFF/WAVE Blob. */
