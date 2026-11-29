import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AUDIO_MODEL_NAME,
    AUDIO_STEP_NAME,
    isLocalCall,
    isUsageCall,
    matchesUsageFilter,
    summarizeUsage,
    usagePickState
} from '@/domain/story';
import { generateLoggedImage, IMAGE_CALL_NAME } from '@/pipeline';
import { estimateCallCost } from '@/services/llm';
import { usePipelineStore } from '@/stores';

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubFetch(response: () => Response) {
    vi.stubGlobal(
        'fetch',
        vi.fn(async () => response())
    );
}

const lastEntry = () => usePipelineStore.getState().promptLog[0];

const audioLine = (over: Record<string, unknown> = {}) => ({
    function: '[Audio Drama] [Completed] Synthesized Chunk 3/12 (Narrator) via audiocpp in 1.20s',
    isAudio: true,
    stageKey: 'chunk_synthesis',
    status: 'success',
    parameters: { backend: 'audiocpp' },
    ...over
});

describe('image prices', () => {
    it('prices an image by its tokens, the image itself at the output rate', () => {
        const openai = estimateCallCost({
            provider: 'openai',
            model: 'gpt-image-2.6-flare',
            promptTokens: 200,
            responseTokens: 4_000
        });
        expect(openai?.usd).toBeCloseTo((200 * 5 + 4_000 * 30) / 1_000_000, 8);
        expect(openai?.exact).toBe(false);
        const gemini = estimateCallCost({
            provider: 'gemini',
            model: 'gemini-3.1-flash-image',
            promptTokens: 100,
            responseTokens: 1_120
        });
        expect(gemini?.usd).toBeCloseTo((100 * 0.5 + 1_120 * 60) / 1_000_000, 8);
    });

    it('never prices an image model as the text model it is named after', () => {
        expect(estimateCallCost({ provider: 'gemini', model: 'gemini-3.5-flash-image', promptTokens: 100, responseTokens: 1_000 })).toBeNull();
        expect(estimateCallCost({ provider: 'openai', model: 'gpt-image-2', promptTokens: 100, responseTokens: 1_000 })).toBeNull();
    });
});

describe('generateLoggedImage', () => {
    beforeEach(() => usePipelineStore.setState({ promptLog: [] }));
    afterEach(() => vi.unstubAllGlobals());

    it('logs an OpenAI image with its tokens and an estimated cost', async () => {
        stubFetch(() => json({ data: [{ b64_json: 'QUJD' }], usage: { input_tokens: 150, output_tokens: 4_160 } }));
        const url = await generateLoggedImage('Lantern alley', '3:4', {
            provider: 'openai',
            model: 'gpt-image-2.6-flare',
            apiKey: 'sk-test'
        });
        expect(url).toBe('data:image/jpeg;base64,QUJD');
        const entry = lastEntry();
        expect(entry).toMatchObject({
            function: IMAGE_CALL_NAME,
            isImage: true,
            status: 'success',
            provider: 'openai',
            modelUsed: 'gpt-image-2.6-flare',
            promptTokens: 150,
            responseTokens: 4_160,
            costExact: false,
            prompt: 'Lantern alley'
        });
        expect(entry.costUsd).toBeCloseTo((150 * 5 + 4_160 * 30) / 1_000_000, 8);
        expect(JSON.stringify(entry)).not.toContain('QUJD');
    });

    it('logs a Gemini image from its usage metadata', async () => {
        stubFetch(() =>
            json({
                candidates: [{ content: { parts: [{ inlineData: { data: 'QUJD', mimeType: 'image/png' } }] } }],
                usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 1_120 }
            })
        );
        await generateLoggedImage('Cover', '1:1', { provider: 'gemini', model: 'gemini-3.1-flash-image', apiKey: 'k' });
        expect(lastEntry()).toMatchObject({ promptTokens: 40, responseTokens: 1_120, provider: 'gemini' });
        expect(Number(lastEntry().costUsd)).toBeGreaterThan(0.06);
    });

    it("takes OpenRouter's own charge as exact", async () => {
        stubFetch(() => json({ data: [{ b64_json: 'QUJD' }], usage: { cost: 0.04 } }));
        await generateLoggedImage('Cover', '1:1', { provider: 'openrouter', model: 'vendor/flux', apiKey: 'k' });
        expect(lastEntry()).toMatchObject({ costUsd: 0.04, costExact: true, modelUsed: 'vendor/flux' });
    });

    it('logs a failed image as an error with no cost, and still throws', async () => {
        stubFetch(() => json({ error: { message: 'Billing hard limit reached' } }, 400));
        await expect(
            generateLoggedImage('Cover', '1:1', { provider: 'openai', model: 'gpt-image-2.6-flare', apiKey: 'k' })
        ).rejects.toThrow('Billing hard limit reached');
        expect(lastEntry()).toMatchObject({ status: 'error', isError: true, costUsd: null });
    });
});

describe('images and audio in the usage summary', () => {
    const comfy = { function: IMAGE_CALL_NAME, isImage: true, status: 'success', provider: 'comfyui', modelUsed: 'flux-dev' };
    const cloud = {
        ...comfy,
        provider: 'openai',
        modelUsed: 'gpt-image-2.6-flare',
        promptTokens: 150,
        responseTokens: 4_000,
        costUsd: 0.12,
        costExact: false
    };

    it('counts a finished image or audio line that reported no tokens', () => {
        expect(isUsageCall(comfy)).toBe(true);
        expect(isUsageCall(audioLine())).toBe(true);
        expect(isUsageCall({ ...comfy, status: 'error' })).toBe(false);
        expect(isUsageCall({ function: 'Delay' })).toBe(false);
    });

    it('leaves out the audio stages that are not a line of audio', () => {
        expect(isUsageCall(audioLine({ status: 'running' }))).toBe(false);
        expect(isUsageCall(audioLine({ stageKey: 'scene_audio_export' }))).toBe(false);
    });

    it('puts every audio line in one step, named after nothing in its log title', () => {
        const summary = summarizeUsage([audioLine(), audioLine({ function: '[Audio Drama] [Completed] Synthesized Chunk 4/12' })]);
        expect(summary.steps).toHaveLength(1);
        expect(summary.calls).toBe(2);
        expect(summary.steps[0]).toMatchObject({ name: AUDIO_STEP_NAME, calls: 2, tokens: 0, cost: null, local: true });
        expect(summary.steps[0].models).toEqual(['audiocpp']);
    });

    it('marks a step local only when every call ran on this machine', () => {
        expect(isLocalCall(comfy)).toBe(true);
        expect(isLocalCall(cloud)).toBe(false);
        expect(isLocalCall(audioLine({ parameters: { backend: 'gemini' } }))).toBe(false);
        expect(isLocalCall({ provider: 'koboldcpp', promptTokens: 10 })).toBe(true);
        expect(summarizeUsage([comfy]).steps[0].local).toBe(true);
        const mixed = summarizeUsage([comfy, cloud]).steps[0];
        expect(mixed).toMatchObject({ calls: 2, local: false });
        expect(mixed.cost?.usd).toBeCloseTo(0.12, 8);
    });

    it('names audio as audio when its log entry does not name the engine', () => {
        const unnamed = audioLine({ parameters: { totalChunks: 9 } });
        const summary = summarizeUsage([unnamed, { provider: 'anthropic', modelUsed: 'claude-opus-5-5', function: 'Review', promptTokens: 10 }]);
        expect(summary.models.map((m) => m.name)).toEqual(['claude-opus-5-5', AUDIO_MODEL_NAME]);
        expect(summary.calls).toBe(2);
        expect(matchesUsageFilter(unnamed, { steps: [], models: [AUDIO_MODEL_NAME] })).toBe(true);
    });

    it('mutes the rows and chips a pick of the other kind leaves out', () => {
        const { steps } = summarizeUsage([audioLine(), { provider: 'anthropic', modelUsed: 'claude-opus-5-5', function: 'Review', promptTokens: 10 }]);
        const byModel = { steps: [], models: ['audiocpp'] };
        expect(usagePickState(byModel, 'steps', 'Review', steps)).toBe('muted');
        expect(usagePickState(byModel, 'steps', AUDIO_STEP_NAME, steps)).toBe('plain');
        expect(usagePickState(byModel, 'models', 'audiocpp', steps)).toBe('picked');
        expect(usagePickState(byModel, 'models', 'claude-opus-5-5', steps)).toBe('muted');
        const byStep = { steps: ['Review'], models: [] };
        expect(usagePickState(byStep, 'models', 'audiocpp', steps)).toBe('muted');
        expect(usagePickState(byStep, 'models', 'claude-opus-5-5', steps)).toBe('plain');
        expect(usagePickState({ steps: [], models: [] }, 'steps', 'Review', steps)).toBe('plain');
    });

    it('lets the step filter reach images and audio', () => {
        expect(matchesUsageFilter(comfy, { steps: [IMAGE_CALL_NAME], models: [] })).toBe(true);
        expect(matchesUsageFilter(audioLine(), { steps: [AUDIO_STEP_NAME], models: [] })).toBe(true);
        expect(matchesUsageFilter(audioLine({ status: 'running' }), { steps: [AUDIO_STEP_NAME], models: [] })).toBe(false);
    });
});
