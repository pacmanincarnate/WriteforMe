/**
 * @module domain/audio/musicBed
 * Background music for exported audio: what to ask the music model for in each scene, and how
 * a generated clip is laid under the voices (looped to length, lowered while someone speaks,
 * faded at both ends). Pure: no network, no browser audio.
 */

import type { SceneBlueprint } from '@/types';
import type { AudioStoryLike } from './voiceProfiles';

export interface MusicCue {
    /** The description sent to the music model. */
    prompt: string;
    /** Fixed per scene, so the same scene gets the same music again. */
    seed: number;
    /** `prompt` and `seed` together; the key a generated clip is kept under. */
    key: string;
}

export interface MusicBedOptions {
    /** Loudness of the music in the gaps between lines, in dBFS RMS. */
    musicDb?: number;
    /** How much further the music drops while a voice is speaking, in dB. */
    duckDb?: number;
    fadeInSec?: number;
    fadeOutSec?: number;
    /** Overlap where the clip loops back on itself. */
    loopCrossfadeSec?: number;
}

export const MUSIC_BED_DEFAULTS = Object.freeze({
    musicDb: -30,
    duckDb: 8,
    fadeInSec: 2,
    fadeOutSec: 4,
    loopCrossfadeSec: 3,
    /** Shortest and longest clip asked of the model; a longer scene loops it. */
    minClipSec: 20,
    maxClipSec: 240
});

function fnv1a(text: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

const oneLine = (value: unknown, max = 160): string => {
    const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    return cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).replace(/[,;:.\s]+$/, '');
};

function sceneBlueprint(
    story: AudioStoryLike | null | undefined,
    seqIdx: number,
    sceneIdx: number
): SceneBlueprint | null {
    const scenes = story?.scenes as Record<string, unknown> | unknown[] | undefined;
    const list = scenes ? (scenes as Record<string, unknown>)[String(seqIdx)] : null;
    const scene = Array.isArray(list) ? list[sceneIdx] : null;
    return scene && typeof scene === 'object' ? (scene as SceneBlueprint) : null;
}

function valueShiftText(shift: SceneBlueprint['value_shift']): string {
    if (!shift) return '';
    if (typeof shift === 'string') return oneLine(shift, 100);
    const from = oneLine(shift.start_state, 50);
    const to = oneLine(shift.end_state, 50);
    return from && to ? `${from} to ${to}` : from || to;
}

/**
 * What to ask the music model for under one scene, or under a whole sequence when `sceneIdx`
 * is left out. Built from the story's genre and tone and the scene's outline, never from its
 * prose. Null when the story says nothing to go on.
 */
export function musicCueForScene(
    story: AudioStoryLike | null | undefined,
    sequenceIndex: number,
    sceneIdx?: number
): MusicCue | null {
    if (!story) return null;
    const genre = oneLine(story.genre || story.style?.genre, 80);
    const mood = oneLine(story.tone || story.style?.mood, 80);
    const scene = sceneIdx === undefined ? null : sceneBlueprint(story, sequenceIndex, sceneIdx);
    const seq = (story.sequences || [])[sequenceIndex] as { title?: string; summary?: string } | undefined;

    const place = oneLine(scene?.location || scene?.setting, 80);
    const kind = oneLine(scene?.scene_type || scene?.type, 40);
    const turn = valueShiftText(scene?.value_shift);
    const about = oneLine(scene?.synopsis || scene?.goal || scene?.objective || seq?.summary || seq?.title, 160);

    if (!genre && !mood && !about && !turn) return null;

    const parts = [
        'Instrumental background score for a spoken story, no vocals, no lyrics.',
        'Sparse and slow, low in the mix, leaves room for a narrator. No drum fills, no sudden hits.',
        genre ? `Genre: ${genre}.` : '',
        mood ? `Mood: ${mood}.` : '',
        kind ? `Scene type: ${kind}.` : '',
        place ? `Place: ${place}.` : '',
        turn ? `The feeling moves from ${turn}.` : '',
        about ? `Scene: ${about}.` : ''
    ].filter(Boolean);
    const prompt = parts.join(' ');
    const seed = fnv1a(`${story.id || story.title || ''}|${sequenceIndex}|${sceneIdx ?? 'seq'}`) % 2147483647;
    return { prompt, seed, key: `${fnv1a(prompt).toString(16)}-${seed}` };
}

/** How long a clip to ask for under `voiceSec` of speech. A longer scene loops the clip. */
export function musicClipSeconds(voiceSec: number): number {
    const { minClipSec, maxClipSec } = MUSIC_BED_DEFAULTS;
    if (!Number.isFinite(voiceSec) || voiceSec <= 0) return minClipSec;
    return Math.round(Math.max(minClipSec, Math.min(maxClipSec, voiceSec)));
}

/** Cuts or loops `music` to exactly `length` samples, crossfading each time it loops. */
export function fitMusicToLength(
    music: Float32Array,
    length: number,
    sampleRate: number,
    crossfadeSec: number = MUSIC_BED_DEFAULTS.loopCrossfadeSec
): Float32Array {
    const out = new Float32Array(Math.max(0, length));
    if (music.length === 0 || out.length === 0) return out;
    if (music.length >= out.length) {
        out.set(music.subarray(0, out.length));
        return out;
    }
    const fade = Math.max(0, Math.min(Math.floor(crossfadeSec * sampleRate), Math.floor(music.length / 4)));
    const step = music.length - fade;
    for (let start = 0; start < out.length; start += step) {
        for (let i = 0; i < music.length && start + i < out.length; i++) {
            let gain = 1;
            if (fade > 0) {
                if (start > 0 && i < fade) gain = i / fade;
                else if (i >= step) gain = (music.length - i) / fade;
            }
            out[start + i] += music[i] * gain;
        }
    }
    return out;
}

function rms(samples: Float32Array): number {
    if (samples.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    return Math.sqrt(sum / samples.length);
}

/**
 * 0 where the voice track is quiet, 1 where someone is speaking, moving smoothly between the
 * two so the music never jumps. Opens fast (the first word must not be covered) and closes slowly.
 */
export function speechPresence(voice: Float32Array, sampleRate: number): Float32Array {
    const out = new Float32Array(voice.length);
    const windowLen = Math.max(1, Math.floor(sampleRate * 0.05));
    const threshold = 0.01; // -40 dBFS, the same line `hasAudibleSpeech` draws
    const attack = 1 / Math.max(1, sampleRate * 0.12);
    const release = 1 / Math.max(1, sampleRate * 0.9);
    let level = 0;
    for (let start = 0; start < voice.length; start += windowLen) {
        const end = Math.min(voice.length, start + windowLen);
        let peak = 0;
        // Look one window ahead so the music is already down when the line starts.
        const lookEnd = Math.min(voice.length, end + windowLen * 3);
        for (let i = start; i < lookEnd; i++) {
            const a = Math.abs(voice[i]);
            if (a > peak) peak = a;
        }
        const target = peak >= threshold ? 1 : 0;
        for (let i = start; i < end; i++) {
            level += target > level ? Math.min(attack, target - level) : -Math.min(release, level - target);
            out[i] = level;
        }
    }
    return out;
}

/**
 * Lays `music` under `voice` and returns the mix, the same length as `voice`. The music is
 * looped to length, set to a fixed loudness, lowered while a voice speaks and faded at both ends.
 * The voice samples themselves are never changed. Silent music returns the voice as it was.
 */
export function mixMusicBed(
    voice: Float32Array,
    music: Float32Array,
    sampleRate: number,
    options: MusicBedOptions = {}
): Float32Array {
    const opts = { ...MUSIC_BED_DEFAULTS, ...options };
    const out = new Float32Array(voice.length);
    out.set(voice);
    const level = rms(music);
    if (voice.length === 0 || level < 1e-5) return out;

    const bed = fitMusicToLength(music, voice.length, sampleRate, opts.loopCrossfadeSec);
    const baseGain = Math.pow(10, opts.musicDb / 20) / level;
    const duckedGain = Math.pow(10, -Math.abs(opts.duckDb) / 20);
    const presence = speechPresence(voice, sampleRate);
    const fadeIn = Math.min(Math.floor(opts.fadeInSec * sampleRate), Math.floor(voice.length / 2));
    const fadeOut = Math.min(Math.floor(opts.fadeOutSec * sampleRate), Math.floor(voice.length / 2));

    for (let i = 0; i < out.length; i++) {
        let gain = baseGain * (1 - presence[i] * (1 - duckedGain));
        if (i < fadeIn) gain *= i / fadeIn;
        const fromEnd = out.length - 1 - i;
        if (fromEnd < fadeOut) gain *= fromEnd / fadeOut;
        out[i] += bed[i] * gain;
    }
    return out;
}

/** Linear resample of mono samples; the same method the stitcher uses for voice clips. */
export function resampleMono(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
    if (fromRate === toRate || samples.length === 0) return samples;
    const ratio = fromRate / toRate;
    const out = new Float32Array(Math.round(samples.length / ratio));
    for (let i = 0; i < out.length; i++) {
        const pos = i * ratio;
        const lo = Math.floor(pos);
        const hi = Math.min(samples.length - 1, lo + 1);
        out[i] = samples[lo] * (1 - (pos - lo)) + samples[hi] * (pos - lo);
    }
    return out;
}

/**
 * Reads a WAV file's samples as mono, or null when the bytes are not a WAV this can read.
 * Handles 16, 24 and 32-bit integer and 32-bit float PCM, any channel count.
 */
export function decodeWavToMono(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } | null {
    if (bytes.length < 44) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (at: number): string =>
        String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

    let format = 0;
    let channels = 0;
    let sampleRate = 0;
    let bits = 0;
    let dataAt = -1;
    let dataLen = 0;
    for (let at = 12; at + 8 <= bytes.length; ) {
        const id = tag(at);
        const size = view.getUint32(at + 4, true);
        if (id === 'fmt ' && at + 24 <= bytes.length) {
            format = view.getUint16(at + 8, true);
            channels = view.getUint16(at + 10, true);
            sampleRate = view.getUint32(at + 12, true);
            bits = view.getUint16(at + 22, true);
            // WAVE_FORMAT_EXTENSIBLE keeps the real format in the first two bytes of its GUID.
            if (format === 0xfffe && size >= 40) format = view.getUint16(at + 32, true);
        } else if (id === 'data') {
            dataAt = at + 8;
            // A streamed WAV may leave the size as 0 or 0xFFFFFFFF; the data then runs to the end.
            dataLen = Math.min(size > 0 && size !== 0xffffffff ? size : bytes.length, bytes.length - dataAt);
            break;
        }
        at += 8 + size + (size % 2);
    }
    const isFloat = format === 3 && bits === 32;
    const isInt = format === 1 && (bits === 16 || bits === 24 || bits === 32);
    if (dataAt < 0 || channels < 1 || sampleRate <= 0 || !(isFloat || isInt)) return null;

    const width = bits / 8;
    const frames = Math.floor(dataLen / (width * channels));
    const samples = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
            const at = dataAt + (f * channels + c) * width;
            if (isFloat) sum += view.getFloat32(at, true);
            else if (bits === 16) sum += view.getInt16(at, true) / 0x8000;
            else if (bits === 32) sum += view.getInt32(at, true) / 0x80000000;
            else sum += ((view.getInt8(at + 2) << 16) | (bytes[at + 1] << 8) | bytes[at]) / 0x800000;
        }
        samples[f] = sum / channels;
    }
    return { samples, sampleRate };
}
