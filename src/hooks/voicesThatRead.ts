/**
 * @module hooks/voicesThatRead
 * Which voices read when the chosen ones cannot. Playing a scene, listening to one voice and the
 * Settings page all go by this, so what the page says is what is heard.
 */

import { DEFAULT_SERVICE_URLS, FIRST_AUDIO_CPP_TIER, STORAGE_KEYS } from '@/config';
import { getDeviceCapabilityTier, isMobileDevice } from '@/services/browser';
import { fetchWithTimeout } from '@/services/http';

const DEVICE_VOICE = 0;
const KOKORO = 1;

/** The sets of models as the audio studio numbers them. */
const BREEZE_MODELS = 1;
const DRAMA_MODELS = 2;
export const MUSIC_MODELS = 4;

export interface AudioCppHealth {
    isRunning: boolean;
    /** The sets of models that are there. Null if it does not say, as older ones do not. */
    models: number[] | null;
}

/** What the audio studio is called at, whatever way its address was typed. */
export function audioStudioUrl(typed: unknown): string {
    const url = (String(typed || '').trim() || DEFAULT_SERVICE_URLS.audioStudioBridge).replace(/\/+$/, '');
    return /^https?:\/\//i.test(url) ? url : `http://${url}`;
}

/** Audio.cpp runs on a computer. A phone finds nothing at "this computer". */
export const isOutOfReach = (url: string): boolean =>
    isMobileDevice() && /:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(url);

export async function askAudioCpp(url: string, waitMs: number): Promise<AudioCppHealth> {
    const nothing: AudioCppHealth = { isRunning: false, models: null };
    if (isOutOfReach(url)) return nothing;
    try {
        const reply = await fetchWithTimeout(`${url}/health`, { method: 'GET' }, waitMs);
        if (!reply.ok) return nothing;
        const { available_waves: models } = (await reply.json().catch(() => ({}))) as {
            available_waves?: number[];
        };
        return { isRunning: true, models: Array.isArray(models) ? models : null };
    } catch {
        return nothing;
    }
}

export const hasModels = ({ models }: AudioCppHealth, set: number): boolean =>
    !models || models.includes(set);

/** The voices that read of the ones that need Audio.cpp, or Kokoro without it. */
export function tierWithAudioCpp(chosen: number, health: AudioCppHealth): number {
    if (chosen < FIRST_AUDIO_CPP_TIER) return chosen;
    if (!health.isRunning) return KOKORO;
    if (chosen > FIRST_AUDIO_CPP_TIER && hasModels(health, DRAMA_MODELS)) return chosen;
    return hasModels(health, BREEZE_MODELS) ? FIRST_AUDIO_CPP_TIER : KOKORO;
}

/** Kokoro is a lot for a small phone, so there the author has to ask for it first. */
export function tierOnThisDevice(tier: number): number {
    if (tier !== KOKORO || !isMobileDevice() || getDeviceCapabilityTier() !== 'mobile-constrained')
        return tier;
    return window.localStorage?.getItem(STORAGE_KEYS.kokoroOptIn) === 'true' ? KOKORO : DEVICE_VOICE;
}
