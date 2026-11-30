/**
 * @module services/audio/music
 * Background music from the local audio.cpp server (ACE-Step, wave 4 of the audio bridge).
 * One clip per scene, generated when an MP3 is exported and kept for the session.
 */

import { DEFAULT_AUDIO_DRAMA_SETTINGS, type AudioDramaSettings } from '@/config';
import {
    decodeWavToMono,
    musicClipSeconds,
    musicCueForScene,
    type AudioStoryLike,
    type MusicCue
} from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { activateAudioCppWave, enqueueAudioCppTask } from './audiocppQueue';
import { stitchAudioBlobsToMp3, type StitchAudioClipItem, type StitchBlobsOptions } from './exporter';

/** The bridge wave that runs the music model. */
export const MUSIC_WAVE = 4;
/** Loading a 10 GB model and writing four minutes of music can take minutes on a small card. */
const ACTIVATE_TIMEOUT_MS = 5 * 60 * 1000;
const RENDER_TIMEOUT_MS = 15 * 60 * 1000;

export interface MusicClip {
    samples: Float32Array;
    sampleRate: number;
}

/** Returns the music for a cue, or null when none could be made. Never throws. */
export type MusicRenderer = (cue: MusicCue, voiceSec: number) => Promise<MusicClip | null>;

export interface MusicRendererOptions {
    settings?: Partial<AudioDramaSettings> | Record<string, unknown> | null;
    signal?: AbortSignal | null;
    /** Told once, with the reason, the first time music cannot be made. */
    onUnavailable?: ((reason: string) => void) | null;
}

const clipCache = new Map<string, MusicClip>();
const CLIP_CACHE_LIMIT = 24;

function remember(key: string, clip: MusicClip): void {
    clipCache.delete(key);
    clipCache.set(key, clip);
    while (clipCache.size > CLIP_CACHE_LIMIT) {
        const oldest = clipCache.keys().next().value;
        if (oldest === undefined) break;
        clipCache.delete(oldest);
    }
}

/** Forgets every clip kept this session (for tests, and after the music settings change). */
export function clearMusicClipCache(): void {
    clipCache.clear();
}

function bytesFromBase64(text: string): Uint8Array {
    const body = text.includes(',') && text.startsWith('data:') ? text.slice(text.indexOf(',') + 1) : text;
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

/** The body audio.cpp's generic task route takes for an instrumental ACE-Step clip. */
export function buildMusicRequest(modelId: string, cue: MusicCue, durationSec: number): Record<string, unknown> {
    return {
        model: modelId,
        request: {
            text: cue.prompt,
            lyrics: '[Instrumental]',
            options: {
                route: 'text2music',
                duration_sec: durationSec,
                seed: cue.seed
            }
        }
    };
}

/** Pulls the clip out of the task route's answer, whichever of its two shapes it has. */
export function readMusicResponse(json: unknown): MusicClip | null {
    const root = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
    const result = (root.result && typeof root.result === 'object' ? root.result : root) as Record<string, unknown>;
    const audio = typeof result.audio === 'string' ? result.audio : '';
    if (!audio) return null;
    try {
        return decodeWavToMono(bytesFromBase64(audio));
    } catch {
        return null;
    }
}

/**
 * Makes a renderer for one export. The music model is only started when the first clip is
 * asked for; after one failure the rest of the export goes on without music.
 */
export function createMusicRenderer(options: MusicRendererOptions = {}): MusicRenderer {
    const settings = { ...DEFAULT_AUDIO_DRAMA_SETTINGS, ...(options.settings || {}) } as AudioDramaSettings;
    const bridgeUrl = String(settings.studioBridgeUrl || DEFAULT_AUDIO_DRAMA_SETTINGS.studioBridgeUrl).replace(/\/+$/, '');
    const modelId = String(settings.musicModelId || DEFAULT_AUDIO_DRAMA_SETTINGS.musicModelId);
    const signal = options.signal || null;
    let unavailable = false;

    const giveUp = (reason: string): null => {
        if (!unavailable && typeof options.onUnavailable === 'function') options.onUnavailable(reason);
        unavailable = true;
        return null;
    };

    return async (cue, voiceSec) => {
        if (unavailable || !cue?.prompt) return null;
        const durationSec = musicClipSeconds(voiceSec);
        const cacheKey = `${modelId}|${cue.key}|${durationSec}`;
        const kept = clipCache.get(cacheKey);
        if (kept) return kept;

        try {
            return await enqueueAudioCppTask(async () => {
                const ready = await activateAudioCppWave(bridgeUrl, MUSIC_WAVE, signal, ACTIVATE_TIMEOUT_MS);
                if (!ready) {
                    return giveUp(
                        'The music model could not be started. Run "Download Audio Models.bat" and choose the background music option, then export again.'
                    );
                }
                const res = await fetchWithTimeout(
                    `${bridgeUrl}/v1/tasks/run`,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(buildMusicRequest(modelId, cue, durationSec)),
                        ...(signal ? { signal } : {})
                    },
                    RENDER_TIMEOUT_MS
                );
                if (!res.ok) {
                    const detail = (await res.text().catch(() => '')).slice(0, 200);
                    return giveUp(`The music model answered ${res.status}${detail ? `: ${detail}` : ''}.`);
                }
                const clip = readMusicResponse(await res.json().catch(() => null));
                if (!clip || clip.samples.length === 0) {
                    return giveUp('The music model returned no audio.');
                }
                remember(cacheKey, clip);
                return clip;
            }, bridgeUrl);
        } catch (err) {
            return giveUp(err instanceof Error ? err.message : 'The music model could not be reached.');
        }
    };
}

export interface MusicStitchPlan<T> {
    items: Array<T & { musicCue?: MusicCue | null }>;
    music: { render: MusicRenderer; musicDb: number } | null;
}

/**
 * What the MP3 stitcher needs to put music under an export: each clip's cue and a renderer.
 * With background music off, the clips come back untouched and `music` is null.
 */
export function planExportMusic<T extends { seqIdx?: number; sceneIdx?: number }>(
    story: AudioStoryLike | null | undefined,
    items: T[],
    options: MusicRendererOptions = {}
): MusicStitchPlan<T> {
    const settings = { ...DEFAULT_AUDIO_DRAMA_SETTINGS, ...(options.settings || {}) } as AudioDramaSettings;
    if (!settings.backgroundMusic) return { items, music: null };
    const withCues = items.map((item) => ({
        ...item,
        musicCue: Number.isInteger(item.seqIdx) ? musicCueForScene(story, Number(item.seqIdx), item.sceneIdx) : null
    }));
    if (!withCues.some((item) => item.musicCue)) return { items, music: null };
    const musicDb = Number.isFinite(Number(settings.musicVolumeDb)) ? Number(settings.musicVolumeDb) : -30;
    return { items: withCues, music: { render: createMusicRenderer(options), musicDb } };
}

/**
 * Stitches stored clips into the MP3 the user downloads, with music under each clip when
 * background music is on. Stored clips are never changed, so music is never mixed in twice.
 */
export function stitchExportMp3<T extends StitchAudioClipItem & { seqIdx?: number; sceneIdx?: number }>(
    story: AudioStoryLike | null | undefined,
    items: T[],
    options: MusicRendererOptions & Pick<StitchBlobsOptions, 'onProgress'> = {}
): Promise<Blob> {
    const plan = planExportMusic(story, items, options);
    // One clip and no music: hand back the stored file itself, as the export did before.
    if (!plan.music && items.length === 1) return Promise.resolve(items[0].blob);
    return stitchAudioBlobsToMp3(plan.items, {
        kbps: 128,
        defaultPauseMs: 2000,
        music: plan.music,
        onProgress: options.onProgress ?? null
    });
}
