import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultStoryTemplate } from '@/domain/lifecycle';
import { calculateStoryStats } from '@/domain/story';
import {
    buildComfyKrea2Workflow,
    cleanImagePrompt,
    comfyAspectToSize,
    generateImage,
    pickComfyDefault
} from '@/services/images';

const SAMPLE_TINY_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

describe('Phase 5A: domain templates/stats, image API, export/import, and RAG retrieval', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('creates default story templates with epistemic graph and generation ranges', () => {
        const def = createDefaultStoryTemplate();
        expect(def.id).toBe('story_default');
        expect(def.title).toBe('Untitled Story');
        expect(def.epistemic_graph.entities.meta_reader.id).toBe('meta_reader');
        expect(def.generation_ranges.scenes_per_sequence).toEqual({
            min: 3,
            max: 10,
            justification: 'Calibrated for Popular novel format (80,000 words).'
        });

        const custom = createDefaultStoryTemplate('story_custom_42');
        expect(custom.id).toBe('story_custom_42');
    });

    it('calculates story stats accurately including null guard, words, and legacy chapters fallback', () => {
        const emptyStats = calculateStoryStats(null);
        expect(emptyStats.words).toBe(0);
        expect(emptyStats.totalScenes).toBe(0);

        const stats = calculateStoryStats({
            acts: [{ number: 1, title: 'Act I' }],
            sequences: [{ number: 1, title: 'Opening', parent_act: 1 }],
            scenes: {
                '0': [
                    { title: 'Scene 1' },
                    { title: 'Scene 2' }
                ]
            },
            prose: {
                '0-0': { final: 'One two three four five.' },
                '0-1': { draft: 'Six seven eight.' }
            },
            cast: Array.from({ length: 7 }, (_, i) => ({ name: `Char ${i + 1}` })),
            lore: [{ topic: 'City', detail: 'Ancient' }]
        });

        expect(stats.words).toBe(8);
        expect(stats.readingTimeMin).toBe(1);
        expect(stats.completedScenes).toBe(1);
        expect(stats.draftedScenes).toBe(1);
        expect(stats.totalScenes).toBe(2);
        expect(stats.completionPct).toBe(50);
        expect(stats.castCount).toBe(7);
        expect(stats.castAvatars).toHaveLength(5);
        expect(stats.loreCount).toBe(1);
        expect(stats.sequencesStatus[0]?.hasProgress).toBe(true);
        expect(stats.sequencesStatus[0]?.isComplete).toBe(false);

        const legacyStats = calculateStoryStats({
            chapters: { '0': [{}, {}, {}] },
            scenes: {}
        });
        expect(legacyStats.totalScenes).toBe(3);
    });

    it('cleans image prompts, maps ComfyUI aspect ratios, builds Krea2 workflows, and picks defaults', () => {
        expect(cleanImagePrompt('<response><image_prompt>  Misty lighthouse  </image_prompt></response>')).toBe(
            'Misty lighthouse'
        );
        expect(cleanImagePrompt('<note>Red clover</note>')).toBe('Red clover');

        expect(comfyAspectToSize('16:9')).toEqual({ width: 1344, height: 768 });
        expect(comfyAspectToSize('unknown')).toEqual({ width: 1024, height: 1024 });

        const noLora = buildComfyKrea2Workflow({
            prompt: 'Harbor fog',
            width: 896,
            height: 1152,
            seed: 123,
            unet: 'krea2.safetensors',
            clip: 'qwen.safetensors',
            vae: 'vae.safetensors'
        });
        expect(noLora['15']).toBeUndefined();
        expect(noLora['5'].inputs.model).toEqual(['10', 0]);

        const withLora = buildComfyKrea2Workflow({
            prompt: 'Harbor fog',
            width: 896,
            height: 1152,
            seed: 123,
            unet: 'krea2.safetensors',
            clip: 'qwen.safetensors',
            vae: 'vae.safetensors',
            lora: 'film_grain.safetensors',
            loraStrength: 0.65
        });
        expect(withLora['15']?.class_type).toBe('LoraLoaderModelOnly');
        expect(withLora['5'].inputs.model).toEqual(['15', 0]);

        expect(pickComfyDefault(['foo.safetensors', 'krea2_turbo.safetensors'], [/krea.?2.*turbo/i])).toBe(
            'krea2_turbo.safetensors'
        );
        expect(pickComfyDefault(['alpha', 'beta'], [/gamma/i])).toBe('');
    });

    it('dispatches generateImage across validation errors, Gemini migration/legacy, OpenRouter, and unsupported providers', async () => {
        await expect(
            generateImage('Test prompt', '1:1', { provider: 'gemini', apiKey: '' })
        ).rejects.toThrow('Gemini API Key is missing');

        await expect(
            generateImage('Test prompt', '1:1', {
                provider: 'comfyui',
                comfy: { unet: '', clip: 'clip', vae: 'vae' }
            })
        ).rejects.toThrow('ComfyUI needs a model, a text encoder and a VAE, chosen in Settings');

        await expect(
            generateImage('Test prompt', '1:1', { provider: 'unknown_provider', apiKey: 'k' })
        ).rejects.toThrow('Unsupported Image Provider: unknown_provider');

        const migrated = vi.fn();
        const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.includes('gemini-3.1-flash-image:generateContent')) {
                return new Response(
                    JSON.stringify({
                        candidates: [
                            {
                                content: {
                                    parts: [{ inlineData: { data: 'QUJD', mimeType: 'image/png' } }]
                                }
                            }
                        ]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            if (url.includes('imagen-4.0:predict')) {
                return new Response(
                    JSON.stringify({
                        predictions: [{ bytesBase64Encoded: 'WFla', mimeType: 'image/jpeg' }]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            if (url === 'https://openrouter.ai/api/v1/images') {
                return new Response(
                    JSON.stringify({
                        data: [
                            {
                                b64_json: SAMPLE_TINY_PNG_DATA_URL.replace('data:image/png;base64,', ''),
                                media_type: 'image/png'
                            }
                        ]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return new Response(JSON.stringify({ ok: false }), { status: 404 });
        });
        vi.stubGlobal('fetch', fetchMock);

        const modernResult = await generateImage('Moonlit bay', '3:4', {
            provider: 'gemini',
            model: 'imagen-3.0-generate-002',
            apiKey: 'gem-key',
            onModelMigrated: migrated
        });
        expect(migrated).toHaveBeenCalledWith('gemini-3.1-flash-image');
        expect(modernResult).toBe('data:image/png;base64,QUJD');

        const legacyResult = await generateImage('Sunlit ridge', '16:9', {
            provider: 'gemini',
            model: 'imagen-4.0',
            apiKey: 'gem-key'
        });
        expect(legacyResult).toBe('data:image/jpeg;base64,WFla');

        const orResult = await generateImage('Lantern alley', '1:1', {
            provider: 'openrouter',
            model: 'black-forest-labs/flux',
            fallbackOpenRouterKey: 'or-key'
        });
        expect(orResult).toBe(SAMPLE_TINY_PNG_DATA_URL);
    });

    it('uses OpenRouter /api/v1/images with aspect_ratio, mime sniffing, URL blob conversion, 400 retry, and chat fallback', async () => {
        const tinyPngB64 = SAMPLE_TINY_PNG_DATA_URL.replace('data:image/png;base64,', '');
        const requests: Array<{ url: string; body: Record<string, unknown> | null }> = [];

        // 1. Dedicated image model (flux-3-image-klein) -> /api/v1/images with b64_json + media_type
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
                const url = String(input);
                const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
                requests.push({ url, body });
                return new Response(
                    JSON.stringify({ data: [{ b64_json: tinyPngB64, media_type: 'image/png' }] }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            })
        );
        const kleinResult = await generateImage('Stormy cliffside lighthouse', '16:9', {
            provider: 'openrouter',
            model: 'black-forest-labs/flux-3-image-klein',
            apiKey: 'or-key'
        });
        expect(kleinResult).toBe(SAMPLE_TINY_PNG_DATA_URL);
        expect(requests[0]).toEqual({
            url: 'https://openrouter.ai/api/v1/images',
            body: {
                model: 'black-forest-labs/flux-3-image-klein',
                prompt: 'Stormy cliffside lighthouse',
                response_format: 'b64_json',
                aspect_ratio: '16:9'
            }
        });

        // 2. Sniffs JPEG MIME type when media_type is omitted
        vi.stubGlobal(
            'fetch',
            vi.fn(async () =>
                new Response(JSON.stringify({ data: [{ b64_json: '/9j/AAAA' }] }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                })
            )
        );
        const sniffedResult = await generateImage('Sunset ridge', '3:4', {
            provider: 'openrouter',
            model: 'black-forest-labs/flux.2-pro',
            apiKey: 'or-key'
        });
        expect(sniffedResult).toBe('data:image/jpeg;base64,/9j/AAAA');

        // 3. Converts signed URL output to data URL via fetch + FileReader
        const pngBytes = Uint8Array.from(atob(tinyPngB64), (c) => c.charCodeAt(0));
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                if (url === 'https://openrouter.ai/api/v1/images') {
                    return new Response(
                        JSON.stringify({ data: [{ url: 'https://cdn.openrouter.ai/signed/img.png' }] }),
                        { status: 200, headers: { 'Content-Type': 'application/json' } }
                    );
                }
                if (url === 'https://cdn.openrouter.ai/signed/img.png') {
                    const res = new Response(pngBytes, {
                        status: 200,
                        headers: { 'Content-Type': 'image/png' }
                    });
                    res.blob = async () => new Blob([pngBytes], { type: 'image/png' });
                    return res;
                }
                return new Response('Not found', { status: 404 });
            })
        );
        const urlConvertedResult = await generateImage('Glass harbor', '1:1', {
            provider: 'openrouter',
            model: 'bytedance-seed/seedream-5-5',
            apiKey: 'or-key'
        });
        expect(urlConvertedResult).toMatch(/^data:image\/png;base64,/);

        // 4. Retries without aspect_ratio when /api/v1/images returns 400 mentioning aspect_ratio
        const retryPayloads: Array<Record<string, unknown>> = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
                const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
                retryPayloads.push(body);
                if (retryPayloads.length === 1) {
                    return new Response(
                        JSON.stringify({ error: { message: 'Unsupported aspect_ratio for model' } }),
                        { status: 400, headers: { 'Content-Type': 'application/json' } }
                    );
                }
                return new Response(
                    JSON.stringify({ data: [{ b64_json: tinyPngB64, media_type: 'image/png' }] }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            })
        );
        const retryResult = await generateImage('Panoramic valley', '16:9', {
            provider: 'openrouter',
            model: 'tencent/hy-world-2.1-panorama',
            apiKey: 'or-key'
        });
        expect(retryResult).toBe(SAMPLE_TINY_PNG_DATA_URL);
        expect(retryPayloads).toHaveLength(2);
        expect(retryPayloads[0].aspect_ratio).toBe('16:9');
        expect('aspect_ratio' in retryPayloads[1]).toBe(false);

        // 5. Falls back to /chat/completions when /api/v1/images returns 404 mentioning chat/completions
        const fallbackUrls: string[] = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                fallbackUrls.push(url);
                if (url === 'https://openrouter.ai/api/v1/images') {
                    return new Response(
                        JSON.stringify({ error: { message: 'Use the chat/completions endpoint instead.' } }),
                        { status: 404, headers: { 'Content-Type': 'application/json' } }
                    );
                }
                return new Response(
                    JSON.stringify({
                        choices: [{ message: { images: [{ image_url: { url: SAMPLE_TINY_PNG_DATA_URL } }] } }]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            })
        );
        const fallbackResult = await generateImage('Clockwork library', '3:4', {
            provider: 'openrouter',
            model: 'custom/chat-only-image-model',
            apiKey: 'or-key'
        });
        expect(fallbackResult).toBe(SAMPLE_TINY_PNG_DATA_URL);
        expect(fallbackUrls).toEqual([
            'https://openrouter.ai/api/v1/images',
            'https://openrouter.ai/api/v1/chat/completions'
        ]);

        // 6. Does NOT retry /chat/completions on unrelated 404 (e.g. invalid model slug)
        const unrelatedUrls: string[] = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                unrelatedUrls.push(String(input));
                return new Response(JSON.stringify({ error: { message: 'No endpoints found for model' } }), {
                    status: 404,
                    headers: { 'Content-Type': 'application/json' }
                });
            })
        );
        await expect(
            generateImage('Missing model', '1:1', {
                provider: 'openrouter',
                model: 'nonexistent/model',
                apiKey: 'or-key'
            })
        ).rejects.toThrow('OpenRouter Image API failed: 404');
        expect(unrelatedUrls).toEqual(['https://openrouter.ai/api/v1/images']);
    });

});
