import { describe, expect, it } from 'vitest';
import { otherVoicesNotice } from '@/config';
import { recordingProblem } from '@/domain/audio';
import { problemInWords } from '@/utils';

const caused = (message: string, cause: string) => new Error(message, { cause: new Error(cause) });

/** An error as the code throws it, and the end of the sentence the author reads. */
const TOLD: Array<[Error | string, string]> = [
    [
        new Error('Anthropic API Key is missing. Please add it in Settings.'),
        'Anthropic needs a key, which goes in Settings'
    ],
    [
        new Error(
            'OpenRouter Authorization Failed (401): Please verify your API Key in Settings. Details: No auth'
        ),
        'OpenRouter refused the key'
    ],
    [caused('Gemini Authorization Failed (401)', 'API key not valid'), 'Gemini refused the key'],
    [new Error('OpenRouter Insufficient Credits (402): add more'), 'OpenRouter is out of credit'],
    [
        new Error('Anthropic Error: 400 - Your credit balance is too low to access the API'),
        'Anthropic is out of credit'
    ],
    [
        new Error('Anthropic Error: 429 - rate limited. Details: slow down'),
        'Anthropic is getting too many requests, so try again in a minute'
    ],
    [new Error('Request timed out after 30 seconds'), 'the service took too long to answer'],
    [new Error('KoboldCPP request timed out after 600 seconds.'), 'KoboldCPP took too long to answer'],
    [new TypeError('Failed to fetch'), 'the service cannot be reached'],
    [new Error('Anthropic connection error: Connection error.'), 'Anthropic cannot be reached'],
    [new Error('Could not connect to KoboldCPP at http://localhost:5001'), 'KoboldCPP is not running'],
    [new Error('nano-GPT returned invalid JSON: {'), 'the model sent no answer that can be used'],
    [new Error('No image returned from OpenAI. Response: {"data":[]}'), 'OpenAI sent no picture'],
    [
        new Error('OpenRouter Model Not Found (404): vendor/old-model'),
        'OpenRouter does not have this model: vendor/old-model'
    ],
    [caused('Gemini Error: 503', 'The model is overloaded'), 'Gemini has a fault of its own (503)'],
    [
        caused('Gemini Error: 400', '{"error":{"message":"Unsupported aspect ratio."}}'),
        'Gemini refused the request: Unsupported aspect ratio'
    ],
    // Anything that is not a failed call is told in its own words.
    [new Error('The disk is full.'), 'the disk is full'],
    ['zip broke', 'zip broke'],
    [null as unknown as string, '']
];

describe('problemInWords', () => {
    it.each(TOLD)('%s', (error, words) => {
        expect(problemInWords(error)).toBe(words);
    });

    it('keeps a long answer of a service short', () => {
        const words = problemInWords(new Error(`OpenRouter Bad Request (400): ${'long '.repeat(100)}`));
        expect(words).toMatch(/^OpenRouter refused the request: long .*…$/);
        expect(words.length).toBeLessThan(240);
    });
});

it('tells why a recording failed as the end of a sentence', () => {
    expect(recordingProblem(new Error('Anthropic API Key is missing'), 'kokoro')).not.toMatch(/^The |\.$/);
    expect(recordingProblem(new Error('The scene has no text to read'), 'kokoro')).toBe(
        'the scene has no text to read'
    );
});

it('says which voices are missing and who reads instead', () => {
    expect(otherVoicesNotice(4, 1)).toBe('Drama-3 is not available, so Kokoro reads');
    expect(otherVoicesNotice(2, 0)).toBe('Breeze 2 is not available, so the voice of this device reads');
});
