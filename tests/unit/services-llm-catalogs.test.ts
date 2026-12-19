import { describe, expect, it, vi } from 'vitest';
import { NANO_GPT_DEFAULT_MODELS } from '@/config';
import {
    extractOpenRouterImageModels,
    fetchNanoGPTModels,
    fetchOpenRouterImageModelsCatalog,
    fetchOpenRouterModels,
    filterModelsClientSide,
    formatOpenRouterImagePricing,
    parseNanoGPTModelMetadata,
    searchNanoGPTModels
} from '@/services/llm';
import { jsonResponse, registerLlmTestHooks } from './helpers/llmTestHarness';

registerLlmTestHooks();

describe('services/llm model catalogs', () => {
    it('normalizes nano-GPT metadata, filters client-side, and handles search fallback', async () => {
        const parsed = parseNanoGPTModelMetadata({
            id: 'deepseek/deepseek-r1',
            name: 'DeepSeek R1',
            context_length: '65536',
            max_output_tokens: 16384,
            capabilities: ['reasoning', 'json'],
            pricing: { prompt: 0.5, completion: 1.5 }
        });
        expect(parsed?.contextLength).toBe(65536);
        expect(parsed?.capabilities.reasoning).toBe(true);
        expect(parsed?.capabilities.json).toBe(true);

        const filtered = filterModelsClientSide(
            [
                { id: 'alpha', name: 'Alpha' },
                { id: 'beta', name: 'Beta Writer' }
            ],
            'writer'
        );
        expect(filtered).toHaveLength(1);
        expect(filtered[0]).toMatchObject({ id: 'beta' });

        globalThis.fetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('network down'));
        const defaultCatalog = await fetchNanoGPTModels('');
        expect(defaultCatalog).toBe(NANO_GPT_DEFAULT_MODELS);

        const searchFallback = await searchNanoGPTModels('beta', '', filtered);
        expect(searchFallback.isFallback).toBe(true);
        expect(searchFallback.results).toHaveLength(1);

        globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
            jsonResponse({
                data: [
                    {
                        id: 'openai/gpt-4o',
                        name: 'GPT-4o',
                        context_length: 128000,
                        top_provider: { max_completion_tokens: 16384 }
                    }
                ]
            })
        );
        const orModels = await fetchOpenRouterModels('or-key');
        expect(orModels).toHaveLength(1);
        expect(orModels[0].maxOutputTokens).toBe(16384);
    });

    it('formats OpenRouter image pricing across free, token, request, image, dynamic, and missing pricing', () => {
        expect(formatOpenRouterImagePricing({ prompt: '0', completion: '0' })).toEqual({
            costLabel: 'Free',
            costDetail: 'Free',
            isFree: true
        });
        expect(
            formatOpenRouterImagePricing({
                prompt: '0.0000005',
                completion: '0.000003',
                image_output: '0.00006'
            })
        ).toEqual({
            costLabel: '$60/1M img tok',
            costDetail: 'Image output: $60/1M tokens · Prompt: $0.50/1M tokens',
            isFree: false
        });
        expect(
            formatOpenRouterImagePricing({
                image_output: '0.00000732421875'
            })
        ).toEqual({
            costLabel: '$7.32/1M img tok',
            costDetail: 'Image output: $7.32/1M tokens',
            isFree: false
        });
        expect(formatOpenRouterImagePricing({ request: '0.04' })).toEqual({
            costLabel: '$0.04/img',
            costDetail: 'Per request: $0.04',
            isFree: false
        });
        expect(formatOpenRouterImagePricing({ image: '0.008' })).toEqual({
            costLabel: '$0.008/img',
            costDetail: 'Per image: $0.008',
            isFree: false
        });
        expect(formatOpenRouterImagePricing({ prompt: '-1', completion: '-1' })).toEqual({
            costLabel: 'Dynamic',
            costDetail: 'Dynamic router pricing',
            isFree: false
        });
        expect(formatOpenRouterImagePricing(null)).toEqual({
            costLabel: 'Pricing N/A',
            costDetail: 'Pricing unavailable',
            isFree: false
        });
    });

    it('extracts only real text-to-image models and fetches OpenRouter image catalog with optional auth', async () => {
        const extracted = extractOpenRouterImageModels([
            {
                id: 'recraft/recraft-v4.1-flash-v2:free',
                name: 'Recraft: Recraft V4.1 Flash V2 (free)',
                architecture: {
                    modality: 'text->image',
                    input_modalities: ['text'],
                    output_modalities: ['image']
                },
                pricing: { prompt: '0', completion: '0' }
            },
            {
                id: 'black-forest-labs/flux.2-pro',
                name: 'Black Forest Labs: FLUX.2 Pro',
                architecture: {
                    modality: 'text+image->image',
                    input_modalities: ['text', 'image'],
                    output_modalities: ['image']
                },
                pricing: { image_output: '0.00000732421875' }
            },
            {
                id: 'google/gemini-2.5-flash-image',
                name: 'Google: Gemini 2.5 Flash Image',
                architecture: {
                    modality: 'text+image->text+image',
                    input_modalities: ['text', 'image'],
                    output_modalities: ['text', 'image']
                },
                pricing: { prompt: '0.0000003', image_output: '0.00003' }
            },
            {
                id: 'openrouter/auto',
                name: 'OpenRouter Auto',
                architecture: {
                    modality: 'text+image->text+image',
                    input_modalities: ['text', 'image'],
                    output_modalities: ['text', 'image']
                },
                pricing: { prompt: '-1', completion: '-1' }
            },
            {
                id: 'some/image-upscaler',
                name: 'Image Upscaler',
                architecture: {
                    modality: 'image->image',
                    input_modalities: ['image'],
                    output_modalities: ['image']
                },
                pricing: { image_output: '0.00001' }
            },
            {
                id: 'some/text-chat',
                name: 'Text Chat',
                architecture: {
                    modality: 'text->text',
                    input_modalities: ['text'],
                    output_modalities: ['text']
                },
                pricing: { prompt: '0.000001' }
            }
        ]);

        expect(extracted.map((m) => m.id)).toEqual([
            'recraft/recraft-v4.1-flash-v2:free',
            'black-forest-labs/flux.2-pro',
            'google/gemini-2.5-flash-image'
        ]);

        const calls: Array<{ url: string; headers: HeadersInit | undefined }> = [];
        globalThis.fetch = vi.fn<typeof fetch>(async (url, init) => {
            calls.push({ url: String(url), headers: init?.headers });
            return jsonResponse({
                data: [
                    {
                        id: 'black-forest-labs/flux.2-pro',
                        name: 'Black Forest Labs: FLUX.2 Pro',
                        architecture: {
                            modality: 'text+image->image',
                            input_modalities: ['text', 'image'],
                            output_modalities: ['image']
                        },
                        pricing: { image_output: '0.00000732421875' }
                    }
                ]
            });
        });

        const noKeyModels = await fetchOpenRouterImageModelsCatalog('');
        expect(noKeyModels).toHaveLength(1);
        expect(calls[0].url).toBe('https://openrouter.ai/api/v1/models?output_modalities=image');
        expect((calls[0].headers as Record<string, string>).Authorization).toBeUndefined();

        await fetchOpenRouterImageModelsCatalog('or-key-123');
        expect((calls[1].headers as Record<string, string>).Authorization).toBe(
            'Bearer or-key-123'
        );
    });
});
