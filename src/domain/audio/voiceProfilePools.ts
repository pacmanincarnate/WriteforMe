/**
 * @module domain/audio/voiceProfilePools
 * What a voice is made of where the story leaves it open. The choice follows from the name and the
 * place in the cast, so that two people do not sound alike and one person always sounds the same.
 */

import type { AgeCategory, VoiceGender } from './voicePerson';

export const AGE_DETAIL_POOLS: Record<AgeCategory, string[]> = {
    child: ['eight years old', 'ten years old', 'nine years old', 'eleven years old'],
    teenager: ['sixteen years old', 'fifteen years old', 'seventeen years old'],
    'young adult': ['mid-twenties', 'late twenties', 'early thirties', 'mid-thirties'],
    'middle-aged': ['early forties', 'mid-forties', 'late forties', 'early fifties'],
    elderly: ['mid-sixties', 'late sixties', 'early seventies', 'mid-seventies']
};

/** For somebody whose age is told nowhere: grown up, neither young nor old. */
export const ANY_ADULT: Array<{ category: AgeCategory; detail: string }> = [
    { category: 'young adult', detail: 'early thirties' },
    { category: 'middle-aged', detail: 'late thirties' },
    { category: 'young adult', detail: 'mid-thirties' },
    { category: 'middle-aged', detail: 'early forties' }
];

export const PITCH_POOLS: Record<VoiceGender, Record<AgeCategory, string[]>> = {
    male: {
        child: ['high pitch', 'bright high pitch'],
        teenager: ['medium-high pitch', 'light tenor pitch', 'medium pitch with youthful resonance'],
        'young adult': [
            'medium pitch',
            'warm baritone pitch',
            'resonant tenor pitch',
            'low-medium pitch',
            'deep baritone'
        ],
        'middle-aged': [
            'deep baritone',
            'low pitch with chest resonance',
            'resonant low-medium pitch',
            'grounded baritone pitch'
        ],
        elderly: [
            'low gravelly baritone',
            'deep low pitch',
            'weathered low-medium pitch',
            'resonant bass-baritone'
        ]
    },
    female: {
        child: ['high pitch', 'bright high-pitched register'],
        teenager: ['high-pitched with bright resonance', 'light soprano pitch', 'clear medium-high pitch'],
        'young adult': [
            'medium pitch',
            'high-pitched with resonance',
            'warm mezzo-soprano pitch',
            'low contralto pitch',
            'clear medium-high pitch'
        ],
        'middle-aged': [
            'rich contralto pitch',
            'medium-low pitch with resonance',
            'grounded medium pitch',
            'warm alto register'
        ],
        elderly: ['low contralto pitch', 'weathered medium-low pitch', 'soft medium pitch with resonance']
    },
    neutral: {
        child: ['high pitch', 'clear medium-high pitch'],
        teenager: ['medium-high pitch', 'medium pitch with light resonance'],
        'young adult': ['medium pitch', 'low-medium pitch with resonance', 'high-pitched with resonance'],
        'middle-aged': ['medium-low pitch', 'low resonant pitch', 'balanced medium pitch'],
        elderly: ['low pitch with dry resonance', 'measured medium-low pitch']
    }
};

/** What the throat gives a voice, nothing about the mood. */
export const TIMBRES = [
    'smooth with a slight breathiness',
    'crisp and articulate',
    'rich with mellow undertones',
    'raspy and weathered',
    'clear with a light, airy texture',
    'smoky and slightly hoarse',
    'mellow with crisp diction',
    'resonant with a dark, rich timbre',
    'velvety and close',
    'gravelly and rugged'
];
/** The timbres of `TIMBRES` that take years to get, and those that a low voice does not have. */
export const WORN = /\b(?:weathered|hoarse|gravelly|dark)\b/;
export const LIGHT = /\b(?:airy|breathiness)\b/;

/** For somebody the story gives no manner: a voice that claims nothing about them. */
export const OPEN_DELIVERY = [
    'natural and even',
    'plain and clear',
    'calm and attentive',
    'relaxed and natural'
];
export const OPEN_PACE = ['moderate pace', 'measured, moderate pace', 'easy, moderate pace'];
