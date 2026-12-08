/**
 * @module domain/audio/pcmAnalysis
 * Pure PCM analysis: RMS/peak dB, audible-speech detection, YIN F0 estimation, jitter,
 * HNR, clipping detection, and voice-profile F0 band mapping.
 */

import type { AudioPcmAnalysisResult, TargetF0Band } from './dspTypes';

/** Maps a natural-language voice profile to expected fundamental frequency (F0) bounds. */
export function studioTargetF0Band(profile: unknown): TargetF0Band {
    const text = String(profile || '').toLowerCase();
    if (/\b(bass|deep male|low male|rumbling male|gravelly male)\b/i.test(text)) {
        return { min: 85, max: 135, label: 'deep_bass_male' };
    }
    if (/\b(soprano|child|little girl|little boy|toddler|elderly woman|frail woman)\b/i.test(text)) {
        return { min: 220, max: 350, label: 'high_soprano_child' };
    }
    if (/\b(alto|contralto|mature female|older woman|deep female|low female)\b/i.test(text)) {
        return { min: 160, max: 240, label: 'alto_mature_female' };
    }
    if (/\b(female|woman|lady|mother|sister|girl|young woman|mezzo)\b/i.test(text)) {
        return { min: 185, max: 290, label: 'mezzo_young_female' };
    }
    if (/\b(tenor|young male|teenage boy|boy|youthful male|higher male)\b/i.test(text)) {
        return { min: 130, max: 200, label: 'tenor_young_male' };
    }
    if (/\b(baritone|male|man|gentleman|father|brother|adult male)\b/i.test(text)) {
        return { min: 100, max: 165, label: 'baritone_adult_male' };
    }
    return { min: 85, max: 350, label: 'default_broad' };
}

/** Normalizes a direction cue into a canonical sorted lookup key. */
export function normalizeDirectionKey(direction: unknown): string {
    if (!direction || !String(direction).trim()) return 'neutral';
    const words = String(direction)
        .toLowerCase()
        .replace(/^[[(*]+|[\])*]+$/g, '')
        .split(/[,;\s]+/)
        .map((w) => w.trim())
        .filter((w) => w && !/^(?:a|the|an|with|in|of|and|to)$/i.test(w));
    if (words.length === 0) return 'neutral';
    return words.sort().join('_').replace(/[^a-z0-9_]/g, '');
}

/** Computes overall signal RMS amplitude in dBFS, returning -100 for empty, silent, or non-finite buffers. */
export function computeRmsDb(samples: Float32Array | number[] | null | undefined): number {
    if (!samples || !samples.length) return -100;
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / samples.length);
    return Number.isFinite(rms) && rms > 0 ? 20 * Math.log10(rms) : -100;
}

/**
 * Peak level under which a clip holds no speech. The room tone bed sits at -58 dBFS and peaks
 * near -45, while levelled speech peaks within a few dB of full scale.
 */
export const SPEECH_PEAK_FLOOR_DB = -40;

/** Returns the largest absolute sample in dBFS, or -100 for empty, silent, or non-finite buffers. */
export function computePeakDb(samples: Float32Array | number[] | null | undefined): number {
    if (!samples || !samples.length) return -100;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
        const abs = Math.abs(samples[i]);
        if (abs > peak) peak = abs;
    }
    return Number.isFinite(peak) && peak > 0 ? 20 * Math.log10(peak) : -100;
}

/** True when the clip rises above the room tone bed, so it carries a voice and not only silence. */
export function hasAudibleSpeech(samples: Float32Array | number[] | null | undefined): boolean {
    return computePeakDb(samples) > SPEECH_PEAK_FLOOR_DB;
}

/** Runs RMS, clipping, YIN median F0, period jitter, and harmonic-to-noise ratio (HNR) analysis on PCM audio. */
export function analyzeAudioPcmData(
    samples: Float32Array | number[] | null | undefined,
    sampleRate: number
): AudioPcmAnalysisResult {
    if (!samples || samples.length === 0) {
        return { rmsDb: -100, medianF0: 0, jitter: 0, hnrDb: 0, isClipping: false };
    }

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const abs = Math.abs(s);
        if (abs > peak) peak = abs;
        sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / samples.length);
    const rmsDb = rms > 0 ? 20 * Math.log10(rms) : -100;
    const isClipping = peak >= 0.9999;

    const frameSize = 1024;
    const hopSize = 512;
    const minPeriod = Math.floor(sampleRate / 400);
    const maxPeriod = Math.floor(sampleRate / 75);
    const f0Values: number[] = [];
    const periods: number[] = [];

    for (let offset = 0; offset + frameSize <= samples.length; offset += hopSize) {
        const d = new Float32Array(maxPeriod + 1);
        for (let tau = 1; tau <= maxPeriod; tau++) {
            let diffSum = 0;
            for (let j = 0; j < frameSize - maxPeriod; j++) {
                const diff = samples[offset + j] - samples[offset + j + tau];
                diffSum += diff * diff;
            }
            d[tau] = diffSum;
        }

        const dPrime = new Float32Array(maxPeriod + 1);
        dPrime[0] = 1;
        let runningSum = 0;
        for (let tau = 1; tau <= maxPeriod; tau++) {
            runningSum += d[tau];
            dPrime[tau] = runningSum > 0 ? (d[tau] * tau) / runningSum : 1;
        }

        let bestTau = -1;
        const thresh = 0.15;
        for (let tau = minPeriod; tau <= maxPeriod; tau++) {
            if (dPrime[tau] < thresh) {
                while (tau + 1 <= maxPeriod && dPrime[tau + 1] < dPrime[tau]) tau++;
                bestTau = tau;
                break;
            }
        }

        if (bestTau > 0) {
            let refinedTau = bestTau;
            if (bestTau > minPeriod && bestTau < maxPeriod) {
                const s0 = dPrime[bestTau - 1];
                const s1 = dPrime[bestTau];
                const s2 = dPrime[bestTau + 1];
                const delta = (s2 - s0) / (2 * (2 * s1 - s2 - s0) || 1e-6);
                refinedTau += delta;
            }
            const f0 = sampleRate / refinedTau;
            if (f0 >= 75 && f0 <= 400) {
                f0Values.push(f0);
                periods.push(refinedTau);
            }
        }
    }

    let medianF0 = 0;
    let jitter = 0;
    if (f0Values.length > 0) {
        const sorted = [...f0Values].sort((a, b) => a - b);
        medianF0 = sorted[Math.floor(sorted.length / 2)];

        if (periods.length >= 2) {
            let periodDiffSum = 0;
            let periodSum = 0;
            for (let i = 0; i < periods.length - 1; i++) {
                periodDiffSum += Math.abs(periods[i + 1] - periods[i]);
                periodSum += periods[i];
            }
            const meanPeriod = periodSum / periods.length;
            jitter = meanPeriod > 0 ? periodDiffSum / (periods.length - 1) / meanPeriod : 0;
        }
    }

    let hnrDb = 0;
    if (medianF0 > 0) {
        const periodSamples = Math.round(sampleRate / medianF0);
        let r0 = 0;
        let rPeriod = 0;
        const n = Math.min(samples.length - periodSamples, 4096);
        for (let i = 0; i < n; i++) {
            r0 += samples[i] * samples[i];
            rPeriod += samples[i] * samples[i + periodSamples];
        }
        const normCorr = r0 > 0 ? Math.max(0.001, Math.min(0.999, rPeriod / r0)) : 0.001;
        hnrDb = 10 * Math.log10(normCorr / (1 - normCorr));
    }

    return {
        rmsDb: Math.round(rmsDb * 10) / 10,
        medianF0: Math.round(medianF0 * 10) / 10,
        jitter: Math.round(jitter * 1000) / 1000,
        hnrDb: Math.round(hnrDb * 10) / 10,
        isClipping
    };
}

/** Computes Word Error Rate (WER) via word-level Levenshtein distance. */
