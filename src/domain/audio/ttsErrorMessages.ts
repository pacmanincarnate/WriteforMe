/**
 * @module domain/audio/ttsErrorMessages
 * What went wrong with a voice, in the words of the reader, and what helps. The error itself comes
 * from a service or a program, so its kind is read from its text.
 */

import { asSentenceEnd, problemInWords } from '@/utils';
import type { HumanReadableTtsError } from './voiceProfileTypes';

/** Voices that come from Audio.cpp, a program on the author's computer. */
const FROM_AUDIO_CPP = new Set(['hybrid', 'drama3_lines', 'audiocpp', 'breeze']);

/** An event says nothing in its text; only the browser's console knows more. */
const errorText = (err: unknown): string =>
    err && typeof err === 'object' ? String((err as { message?: unknown }).message || '') : String(err || '');

const asSentence = (words: string): string => `${words[0].toUpperCase()}${words.slice(1)}.`;

/** The device cannot read aloud by itself. */
export function noDeviceVoice(): HumanReadableTtsError {
    return {
        type: 'NO_DEVICE_VOICE',
        title: 'The voice of this device does not work',
        message: 'This browser cannot read aloud. Another browser may, or let Kokoro read.',
        suggestedAction: 'switch_to_browser',
        allowSettings: true
    };
}

export function getHumanReadableTtsError(err: unknown, backend = 'audiocpp'): HumanReadableTtsError {
    const raw = errorText(err);
    const lower = raw.toLowerCase();
    // A number has to stand by itself: "402" is a status, "4020" is a port.
    const says = (...parts: string[]) =>
        parts.some((part) => (/^\d+$/.test(part) ? new RegExp(`\\b${part}\\b`).test(lower) : lower.includes(part)));
    // Kokoro cannot stand in for itself; the voice of the device can.
    const stepIn = backend === 'kokoro' || backend === 'browser' ? 'switch_to_system' : 'switch_to_browser';
    const service = backend === 'gemini' ? 'Gemini' : 'OpenRouter';

    if (
        FROM_AUDIO_CPP.has(backend) &&
        says('failed to fetch', 'networkerror', 'could not reach audio', 'connection refused', 'err_connection_refused')
    ) {
        return {
            type: 'LOCAL_SERVER_OFFLINE',
            title: 'Audio.cpp is not running',
            message: 'These voices come from it. “Launch EllipsisProse.bat” starts it.',
            suggestedAction: stepIn,
            allowSettings: true
        };
    }

    if (backend === 'kokoro' && says('failed to fetch', 'networkerror', 'load failed', 'module script failed')) {
        return {
            type: 'VOICES_NOT_LOADED',
            title: 'Kokoro did not load',
            message: 'It downloads about 85 MB the first time. Check your internet connection.',
            suggestedAction: 'switch_to_system',
            allowSettings: true
        };
    }

    if (says('mixed content') || (says('https') && says('blocked'))) {
        return {
            type: 'MIXED_CONTENT_BLOCKED',
            title: 'The browser blocks Audio.cpp',
            message: 'A page on the web may not call a program on your computer. Open the app from your computer, or let Kokoro read.',
            suggestedAction: stepIn,
            allowSettings: true
        };
    }

    if (says('key is missing') || (says('api key') && says('missing', 'not configured'))) {
        return {
            type: 'API_KEY_MISSING',
            title: `${service} needs a key`,
            message: 'Add it in Settings, or let Kokoro read.',
            suggestedAction: stepIn,
            allowSettings: true
        };
    }

    if (says('401', 'unauthorized', 'invalid api key')) {
        return {
            type: 'API_KEY_INVALID',
            title: `${service} refused the key`,
            message: 'Check it in Settings, or let Kokoro read.',
            suggestedAction: stepIn,
            allowSettings: true
        };
    }

    if (says('quotaexceeded', 'storage quota', 'exceeded the quota')) {
        return {
            type: 'STORAGE_FULL',
            title: 'There is no room left for audio',
            message: 'Stored audio can be deleted in the audio settings.',
            suggestedAction: 'skip_line',
            allowSettings: true
        };
    }

    if (says('quota', 'resource_exhausted', '429', 'payment required', '402', 'credits')) {
        const name = ['gemini', 'openrouter'].includes(backend) ? service : 'The voice service';
        return {
            type: 'QUOTA_EXHAUSTED',
            title: `${name} is busy or out of credit`,
            message: 'Try again in a minute, or let Kokoro read.',
            suggestedAction: stepIn,
            allowSettings: true
        };
    }

    if (says('out of memory', 'memory access', 'allocation', 'oom')) {
        return {
            type: 'DEVICE_MEMORY_LIMIT',
            title: 'This device has too little memory for these voices',
            message: 'Its own voice needs none.',
            suggestedAction: 'switch_to_system',
            allowSettings: false
        };
    }

    if (says('timed out', 'timeout')) {
        return {
            type: 'SYNTHESIS_TIMEOUT',
            title: 'The voice took too long over this line',
            message: 'Try again, or go on with the next line.',
            suggestedAction: 'skip_line',
            allowSettings: false
        };
    }

    if (says('playback stream error', 'decode', 'format')) {
        return {
            type: 'PLAYBACK_DECODE_ERROR',
            title: 'This line did not play',
            message: 'Try again, or go on with the next line.',
            suggestedAction: 'skip_line',
            allowSettings: false
        };
    }

    return {
        type: 'GENERAL_ERROR',
        title: 'This line has no audio',
        message: raw ? asSentence(problemInWords(raw)) : 'The voice gave no reason.',
        suggestedAction: stepIn,
        allowSettings: true
    };
}

/** Why a recording failed, for the end of a sentence. An error nobody has worded yet is told as it came. */
export function recordingProblem(error: unknown, backend?: string): string {
    const known = getHumanReadableTtsError(error, backend);
    if (known.type === 'LOCAL_SERVER_OFFLINE') return `${known.title}. “Launch EllipsisProse.bat” starts it`;
    return known.type === 'GENERAL_ERROR' ? problemInWords(error) : asSentenceEnd(known.title);
}
