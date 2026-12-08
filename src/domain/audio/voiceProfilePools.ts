/**
 * @module domain/audio/voiceProfilePools
 * Deterministic phrase pools backing synthesized Studio Voice Design profiles.
 */

export type AgeCategory = 'child' | 'teenager' | 'young adult' | 'middle-aged' | 'elderly';

    export const AGE_DETAIL_POOLS: Record<AgeCategory, string[]> = {
        child: ['around eight years old', 'around ten years old', 'nine years old', 'eleven years old'],
        teenager: ['sixteen years old', 'late teens', 'mid-teens', 'seventeen years old'],
        'young adult': ['early twenties', 'mid-twenties', 'late twenties', 'early thirties'],
        'middle-aged': ['late thirties', 'early forties', 'mid-forties', 'early fifties'],
        elderly: ['late fifties', 'mid-sixties', 'early seventies', 'weathered sixties']
    };

    export const PITCH_POOLS: Record<'male' | 'female' | 'neutral', Record<AgeCategory, string[]>> = {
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

    export const PACE_POOL = [
        'moderate pace',
        'deliberate pace with pauses',
        'fast, nimble pace',
        'slow, unhurried pace',
        'rapid-fire pace',
        'measured, moderate pace',
        'brisk, purposeful pace'
    ];

    export const EMOTION_POOL = [
        'calm and reassuring',
        'serious and focused',
        'gentle and empathetic',
        'lively and expressive',
        'soothing and steady',
        'intense and commanding',
        'cheerful and spirited'
    ];

    export const CHARACTERISTIC_PAIRS = [
        'warm and smooth with a slight breathiness',
        'crisp and articulate with a magnetic edge',
        'rich and velvety with mellow undertones',
        'raspy and weathered with gravelly resonance',
        'sweet and clear with a gentle airy texture',
        'hoarse and smoky with intense presence',
        'mellow and grounded with crisp diction',
        'magnetic and resonant with a dark, rich timbre',
        'breathy and intimate with a soft, sweet warmth',
        'gravelly and rugged with a commanding, rich weight'
    ];

    export const USE_CASE_POOL = [
        'dramatic audiobook narration or intimate character monologue',
        'immersive audio drama performance or cinematic voice-over',
        'suspenseful thriller narration or investigative news broadcast',
        'guided meditation or audiobook narration',
        'dynamic commercial ad voice-over or spirited audio drama dialogue',
        'authoritative documentary narration or historical audio drama',
        'expressive literary audiobook or character-driven voice-over',
        'late-night radio broadcast or atmospheric audio drama performance'
    ];
