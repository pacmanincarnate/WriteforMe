/**
 * @module domain/audio/ttsErrorMessages
 * Translation of raw TTS network, API key, quota, or memory failures into user-facing
 * remediation prompts.
 */

import type { HumanReadableTtsError } from './voiceProfileTypes';

/** Translates raw TTS network, API key, quota, or memory failures into user-facing remediation prompts. */
export function getHumanReadableTtsError(
    err: unknown,
    backend = 'audiocpp',
    chunk: unknown = null
): HumanReadableTtsError {
    void chunk;
    const raw =
        err && typeof err === 'object'
            ? String((err as { message?: unknown }).message || String(err))
            : String(err || '');
    const lower = raw.toLowerCase();

    if (
        (backend === 'hybrid' ||
            backend === 'drama3_lines' ||
            backend === 'audiocpp' ||
            backend === 'breeze') &&
        (lower.includes('failed to fetch') ||
            lower.includes('networkerror') ||
            lower.includes('could not reach audio') ||
            lower.includes('connection refused') ||
            lower.includes('err_connection_refused'))
    ) {
        return {
            type: 'LOCAL_SERVER_OFFLINE',
            title: 'Speech server is unreachable',
            message:
                "We couldn't connect to your local Audio.cpp server. You can listen right now using our free built-in voice, or check if Audio.cpp is running.",
            suggestedAction: 'switch_to_browser',
            actionLabel: 'Use Built-in Voice',
            secondaryAction: 'skip_line',
            secondaryLabel: 'Skip Line',
            allowSettings: true
        };
    }

    if (lower.includes('mixed content') || (lower.includes('https') && lower.includes('http') && lower.includes('blocked'))) {
        return {
            type: 'MIXED_CONTENT_BLOCKED',
            title: 'Local server blocked by browser security',
            message:
                'Your browser prevents connecting to local HTTP servers while on a secure page. You can switch to our free built-in voice, or open EllipsisProse locally.',
            suggestedAction: 'switch_to_browser',
            actionLabel: 'Use Built-in Voice',
            secondaryAction: 'skip_line',
            secondaryLabel: 'Skip Line',
            allowSettings: true
        };
    }

    if (
        lower.includes('key is missing') ||
        (lower.includes('api key') && (lower.includes('missing') || lower.includes('not configured')))
    ) {
        const provider = backend === 'gemini' ? 'Gemini' : 'OpenRouter';
        return {
            type: 'API_KEY_MISSING',
            title: `${provider} API key needed`,
            message: `A ${provider} key is needed for this speech voice. You can add your key in Settings, or keep listening with our free built-in voice.`,
            suggestedAction: 'switch_to_browser',
            actionLabel: 'Use Free Built-in Voice',
            secondaryAction: 'open_settings',
            secondaryLabel: 'Open Settings',
            allowSettings: true
        };
    }

    if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('invalid api key')) {
        const provider = backend === 'gemini' ? 'Gemini' : 'OpenRouter';
        return {
            type: 'API_KEY_INVALID',
            title: `${provider} key wasn't accepted`,
            message: `Please check your ${provider} API key in Settings, or continue with our free built-in voice.`,
            suggestedAction: 'switch_to_browser',
            actionLabel: 'Use Free Built-in Voice',
            secondaryAction: 'open_settings',
            secondaryLabel: 'Check Key',
            allowSettings: true
        };
    }

    if (
        lower.includes('quota') ||
        lower.includes('resource_exhausted') ||
        lower.includes('429') ||
        lower.includes('payment required') ||
        lower.includes('402') ||
        lower.includes('credits')
    ) {
        const provider =
            backend === 'gemini' ? 'Google' : backend === 'openrouter' ? 'OpenRouter' : 'Voice service';
        return {
            type: 'QUOTA_EXHAUSTED',
            title: `${provider} is temporarily busy`,
            message:
                'The voice service is momentarily busy or out of credits. Switch to our free built-in voice to keep listening without interruption.',
            suggestedAction: 'switch_to_browser',
            actionLabel: 'Use Free Built-in Voice',
            secondaryAction: 'retry',
            secondaryLabel: 'Try Again',
            allowSettings: true
        };
    }

    if (
        lower.includes('worker') ||
        lower.includes('memory') ||
        lower.includes('allocation') ||
        lower.includes('oom') ||
        lower.includes('wasm')
    ) {
        return {
            type: 'DEVICE_MEMORY_LIMIT',
            title: 'Device is low on memory for AI voices',
            message:
                "Your device is running low on memory. Switch to your device's native voice for instant, reliable speech.",
            suggestedAction: 'switch_to_system',
            actionLabel: 'Use Device Voice',
            secondaryAction: 'skip_line',
            secondaryLabel: 'Skip Line',
            allowSettings: false
        };
    }

    if (lower.includes('timed out') || lower.includes('timeout')) {
        return {
            type: 'SYNTHESIS_TIMEOUT',
            title: 'This line took too long to speak',
            message:
                'Generating this line took longer than expected. You can skip to the next line or try again.',
            suggestedAction: 'skip_line',
            actionLabel: 'Skip Line',
            secondaryAction: 'retry',
            secondaryLabel: 'Try Again',
            allowSettings: false
        };
    }

    if (lower.includes('playback stream error') || lower.includes('decode') || lower.includes('format')) {
        return {
            type: 'PLAYBACK_DECODE_ERROR',
            title: 'Trouble playing this audio line',
            message:
                'There was a playback issue with this line. You can skip ahead to keep listening.',
            suggestedAction: 'skip_line',
            actionLabel: 'Skip Ahead',
            secondaryAction: 'retry',
            secondaryLabel: 'Try Again',
            allowSettings: false
        };
    }

    return {
        type: 'GENERAL_ERROR',
        title: 'Voice playback paused',
        message:
            'We encountered an issue creating this voice line. You can switch to our free built-in voice or skip to the next line.',
        suggestedAction: backend !== 'browser' ? 'switch_to_browser' : 'switch_to_system',
        actionLabel: backend !== 'browser' ? 'Use Built-in Voice' : 'Use Device Voice',
        secondaryAction: 'skip_line',
        secondaryLabel: 'Skip Line',
        allowSettings: true
    };
}
