import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LLM_MODELS, DEFAULT_SERVICE_URLS } from '@/config';
import { isLocalCall, usagePartsOf } from '@/domain/story/usageSummary';
import { reconcileBasaltModelId } from '@/hooks/useProviderCatalogFetchers';
import { buildKoboldRequestPayload } from '@/services/llm/koboldcppRequestBuilder';
import { dispatchAI, type PromptLogEntry } from '@/pipeline';
import {
    callKoboldCPP,
    extractLocalCacheUsage,
    fetchBasaltCatalog,
    getDefaultModelForProvider,
    getEffectiveModelConfig
} from '@/services/llm';
import { EmbeddingService } from '@/services/rag';
import { resetVaultDetectorForTests } from '@/services/storage';
import { readInitialSettingsState } from '@/stores';
import { isCliBridgeProvider, isLocalProvider } from '@/types';

const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubBasaltServer(): Array<{ url: string; body: Record<string, unknown> }> {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            if (!url.startsWith('http://localhost:8080')) return json({}, 404);
            if (url.endsWith('/v1/models')) {
                return json({ data: [{ id: 'qwen4' }, { id: 'gemma-4-12b' }] });
            }
            if (url.endsWith('/v1/chat/completions')) {
                const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
                sent.push({ url, body });
                return json({
                    model: body.model || 'qwen4',
                    choices: [{ finish_reason: 'stop', message: { content: 'Local prose.' } }],
                    usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 }
                });
            }
            return json({}, 404);
        })
    );
    return sent;
}

describe('Basalt / local OpenAI-compatible provider', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        resetVaultDetectorForTests();
        localStorage.clear();
    });

    it('is registered as a local non-bridge provider with default URL and model', () => {
        expect(isLocalProvider('basalt')).toBe(true);
        expect(isCliBridgeProvider('basalt')).toBe(false);
        expect(DEFAULT_SERVICE_URLS.basalt).toBe('http://localhost:8080');
        expect(DEFAULT_LLM_MODELS.basalt).toBe('basalt');

        expect(getDefaultModelForProvider('basalt')).toBe('basalt');
        expect(getDefaultModelForProvider('basalt', { basaltModel: 'qwen4' })).toBe('qwen4');
        expect(getEffectiveModelConfig('prose', { apiProvider: 'gemini', proseProvider: 'basalt' })).toEqual({
            provider: 'basalt',
            model: 'basalt',
            isFallback: true
        });

        const state = readInitialSettingsState();
        expect(state.basaltUrl).toBe('http://localhost:8080');
        expect(state.basaltModel).toBe('basalt');
    });

    it('fetches /v1/models and normalizes a trailing /v1 in the endpoint URL', async () => {
        stubBasaltServer();
        const result = await fetchBasaltCatalog('http://localhost:8080/v1');
        expect(result.status).toEqual({ online: true, model: 'qwen4', error: null });
        expect(result.models.map((m) => m.id)).toEqual(['qwen4', 'gemma-4-12b']);

        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
        const offline = await fetchBasaltCatalog('http://localhost:8080');
        expect(offline.status.online).toBe(false);
        expect(offline.models).toEqual([]);
    });

    it('sends Basalt-native Gemma-safe sampler, thinking, and penalty parameters (top_k 64, top_p 0.95, XTC off by default)', async () => {
        const sent = stubBasaltServer();
        const text = await callKoboldCPP(
            'http://localhost:8080/v1',
            'mlx-community/gemma-4-12b',
            'Write a line.',
            'System',
            false,
            { provider: 'basalt', isWritingAgent: true }
        );
        expect(text).toBe('Local prose.');
        expect(sent).toHaveLength(1);
        expect(sent[0].url).toBe('http://localhost:8080/v1/chat/completions');
        expect(sent[0].body.model).toBe('mlx-community/gemma-4-12b');
        expect(sent[0].body.top_k).toBe(64);
        expect(sent[0].body.top_p).toBe(0.95);
        expect(sent[0].body.min_p).toBe(0.05);
        expect(sent[0].body.sampler_order).toBeUndefined();
        expect(sent[0].body.order).toBeUndefined();
        expect(sent[0].body.dry_multiplier).toBeUndefined();
        expect(sent[0].body.dry_base).toBeUndefined();
        expect(sent[0].body.dry_allowed_length).toBeUndefined();
        expect(sent[0].body.dry_penalty_last_n).toBeUndefined();
        expect(sent[0].body.dry_range).toBeUndefined();
        expect(sent[0].body.dry_sequence_breakers).toBeUndefined();
        expect(sent[0].body.xtc_probability).toBeUndefined();
        expect(sent[0].body.xtc_threshold).toBeUndefined();
        expect(sent[0].body.enable_thinking).toBe(false);
        expect(sent[0].body.chat_template_kwargs).toEqual({ enable_thinking: false });
        expect(sent[0].body.reasoning_effort).toBe('none');
        expect(sent[0].body.stop).toBeUndefined();

        const basaltThinking = buildKoboldRequestPayload({
            opts: { provider: 'basalt', thinking: { enabled: true, budget: 4096 } },
            systemPrompt: 'System',
            prompt: 'Think',
            isJson: false,
            modelId: 'qwen4'
        });
        expect(basaltThinking.top_k).toBe(64);
        expect(basaltThinking.top_p).toBe(0.95);
        expect(basaltThinking.enable_thinking).toBe(true);
        expect(basaltThinking.chat_template_kwargs).toEqual({ enable_thinking: true });
        expect(basaltThinking.enable_reasoning).toBeUndefined();
        expect(basaltThinking.reasoning_effort).toBe('medium');
        expect(basaltThinking.reasoning_budget_tokens).toBe(4096);

        const koboldThinking = buildKoboldRequestPayload({
            opts: { provider: 'koboldcpp', thinking: { enabled: true, budget: 4096 } },
            systemPrompt: 'System',
            prompt: 'Think',
            isJson: false,
            modelId: 'qwen4'
        });
        expect(koboldThinking.enable_reasoning).toBeUndefined();
        expect(koboldThinking.reasoning_effort).toBe('medium');
        expect(koboldThinking.dry_multiplier).toBe(0.4);
        expect(koboldThinking.sampler_order).toEqual([6, 0, 1, 3, 4, 2, 5]);
    });

    it('dispatches a pipeline call to Basalt and marks usage as local', async () => {
        const sent = stubBasaltServer();
        const logs: PromptLogEntry[] = [];
        const setPromptLog = (updater: (prev: PromptLogEntry[]) => PromptLogEntry[]): void => {
            const next = updater(logs);
            logs.splice(0, logs.length, ...next);
        };

        const res = await dispatchAI(
            {
                prompt: 'Draft beat',
                systemPrompt: 'System',
                isJson: false,
                logName: 'Writing Agent Scene 1',
                modelRoleOrSize: 'prose'
            },
            {
                modelSettings: { apiProvider: 'basalt', devProvider: 'basalt', basaltModel: 'qwen4' },
                thinkingSettings: {},
                basaltUrl: 'http://localhost:8080'
            },
            {
                setCurrentPipelineStep: vi.fn(),
                setPromptLog,
                showToast: vi.fn(),
                sleepFn: async () => {}
            }
        );

        expect(res).toBe('Local prose.');
        expect(sent).toHaveLength(1);
        expect(sent[0].url).toBe('http://localhost:8080/v1/chat/completions');
        expect(sent[0].body.model).toBe('qwen4');
        expect(logs[0]?.status).toBe('success');
        expect(logs[0]?.modelUsed).toBe('qwen4');
        expect(logs[0]?.parameters).toMatchObject({
            provider: 'basalt',
            endpoint: 'http://localhost:8080/v1/chat/completions',
            timeoutSeconds: 900,
            temperature: 0.75
        });
        expect(isLocalCall({ provider: 'basalt' })).toBe(true);
    });

    it('routes loopback Basalt requests through /api/basalt-proxy when server.js is available', async () => {
        const requestedUrls: string[] = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                requestedUrls.push(url);
                if (url === '/api/storage/status') {
                    return json({ ok: true });
                }
                if (url === '/api/basalt-proxy/v1/models?target=http%3A%2F%2Flocalhost%3A8080') {
                    return json({ data: [{ id: 'Qwen4-35B-A3B' }] });
                }
                if (url === '/api/basalt-proxy/v1/chat/completions?target=http%3A%2F%2Flocalhost%3A8080') {
                    return json({
                        model: 'Qwen4-35B-A3B',
                        choices: [{ finish_reason: 'stop', message: { content: 'Proxied prose.' } }]
                    });
                }
                if (url === '/api/basalt-proxy/v1/embeddings?target=http%3A%2F%2Flocalhost%3A8080') {
                    return json({ data: [{ embedding: [0.1, 0.2, 0.3] }] });
                }
                if (url === 'http://192.168.1.50:8080/v1/models') {
                    return json({ data: [{ id: 'lan-model' }] });
                }
                return json({}, 404);
            })
        );

        const catalog = await fetchBasaltCatalog('http://localhost:8080/v1');
        expect(catalog.status).toEqual({ online: true, model: 'Qwen4-35B-A3B', error: null });

        const prose = await callKoboldCPP(
            'http://localhost:8080',
            'Qwen4-35B-A3B',
            'Hello',
            'System',
            false,
            { provider: 'basalt' }
        );
        expect(prose).toBe('Proxied prose.');

        const embedder = new EmbeddingService('', 'basalt', undefined, undefined, undefined, 'http://localhost:8080');
        const vec = await embedder.getEmbedding('test');
        expect(vec).toEqual([0.1, 0.2, 0.3]);

        // Non-loopback LAN hosts bypass the loopback proxy and fetch directly.
        const lanCatalog = await fetchBasaltCatalog('http://192.168.1.50:8080');
        expect(lanCatalog.status).toEqual({ online: true, model: 'lan-model', error: null });

        expect(requestedUrls).toContain('/api/basalt-proxy/v1/models?target=http%3A%2F%2Flocalhost%3A8080');
        expect(requestedUrls).toContain('/api/basalt-proxy/v1/chat/completions?target=http%3A%2F%2Flocalhost%3A8080');
        expect(requestedUrls).toContain('/api/basalt-proxy/v1/embeddings?target=http%3A%2F%2Flocalhost%3A8080');
        expect(requestedUrls).toContain('http://192.168.1.50:8080/v1/models');
    });

    it('surfaces the proxy 502 error message when the local Basalt server is unreachable', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                if (url === '/api/storage/status') return json({ ok: true });
                return json({ error: { message: 'connect ECONNREFUSED 127.0.0.1:8080' } }, 502);
            })
        );

        const result = await fetchBasaltCatalog('http://localhost:8080');
        expect(result.status).toEqual({
            online: false,
            model: null,
            error: 'connect ECONNREFUSED 127.0.0.1:8080'
        });
    });

    it('resolves the loaded model ID from /v1/models when only the basalt placeholder is passed', async () => {
        const sent = stubBasaltServer();
        const text = await callKoboldCPP(
            'http://localhost:8080',
            'basalt',
            'Write a line.',
            'System',
            false,
            { provider: 'basalt' }
        );
        expect(text).toBe('Local prose.');
        expect(sent).toHaveLength(1);
        expect(sent[0].body.model).toBe('qwen4');
    });

    it('retries with the currently loaded Basalt model when a stale model ID returns 404 on a single-model server', async () => {
        const sentModels: string[] = [];
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
                const url = String(input);
                if (url === 'http://localhost:8080/v1/models') {
                    return json({ data: [{ id: 'Qwen4-30B-A3B' }] });
                }
                if (url === 'http://localhost:8080/v1/chat/completions') {
                    const body = JSON.parse(String(init?.body || '{}')) as { model?: string };
                    sentModels.push(String(body.model || ''));
                    if (body.model === 'Qwen4-35B-A3B') {
                        return json(
                            { error: { message: "The model 'Qwen4-35B-A3B' does not exist" } },
                            404
                        );
                    }
                    return json({
                        model: body.model,
                        choices: [{ finish_reason: 'stop', message: { content: 'Recovered prose.' } }],
                        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 }
                    });
                }
                return json({}, 404);
            })
        );

        let reportedModel = '';
        try {
            const text = await callKoboldCPP(
                'http://localhost:8080',
                'Qwen4-35B-A3B',
                'Write a line.',
                'System',
                false,
                {
                    provider: 'basalt',
                    onSuccess: (info) => {
                        reportedModel = info.modelUsed || '';
                    }
                }
            );
            expect(text).toBe('Recovered prose.');
            expect(sentModels).toEqual(['Qwen4-35B-A3B', 'Qwen4-30B-A3B']);
            expect(reportedModel).toBe('Qwen4-30B-A3B');
        } finally {
            warnSpy.mockRestore();
        }
    });

    it('lists available models on a 404 when a multi-model Basalt server has multiple models loaded', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                if (url === 'http://localhost:8080/v1/models') {
                    return json({ data: [{ id: 'qwen4-a' }, { id: 'qwen4-b' }] });
                }
                if (url === 'http://localhost:8080/v1/chat/completions') {
                    return json(
                        { error: { message: "The model 'Qwen4-35B-A3B' does not exist" } },
                        404
                    );
                }
                return json({}, 404);
            })
        );

        await expect(
            callKoboldCPP(
                'http://localhost:8080',
                'Qwen4-35B-A3B',
                'Write a line.',
                'System',
                false,
                { provider: 'basalt' }
            )
        ).rejects.toThrow(/qwen4-a, qwen4-b/);
    });

    it('reconciles stale persisted Basalt model IDs when the loaded model changes', () => {
        const available = new Set(['Qwen4-30B-A3B']);

        // Replaces stale model ID from a previous Basalt session when the role targets Basalt.
        expect(reconcileBasaltModelId('Qwen4-35B-A3B', available, 'Qwen4-30B-A3B')).toBe(
            'Qwen4-30B-A3B'
        );
        expect(reconcileBasaltModelId('basalt', available, 'Qwen4-30B-A3B')).toBe('Qwen4-30B-A3B');
        expect(reconcileBasaltModelId('', available, 'Qwen4-30B-A3B')).toBe('Qwen4-30B-A3B');

        // Preserves empty role overrides so review/prose continue inheriting Primary.
        expect(
            reconcileBasaltModelId('', available, 'Qwen4-30B-A3B', {
                allowEmpty: true,
                providerActive: true
            })
        ).toBe('');

        // Updates explicit role overrides targeting Basalt when their stored model is gone.
        expect(
            reconcileBasaltModelId('Qwen4-35B-A3B', available, 'Qwen4-30B-A3B', {
                allowEmpty: true,
                providerActive: true
            })
        ).toBe('Qwen4-30B-A3B');

        // Leaves non-Basalt role models untouched.
        expect(
            reconcileBasaltModelId('gemini-2.5-pro', available, 'Qwen4-30B-A3B', {
                providerActive: false
            })
        ).toBe('gemini-2.5-pro');

        // Preserves a still-available selection on a multi-model server.
        const multi = new Set(['qwen4-a', 'qwen4-b']);
        expect(reconcileBasaltModelId('qwen4-b', multi, 'qwen4-a')).toBe('qwen4-b');
    });

    it('extracts cached tokens from OpenAI details, llama.cpp timings.cache_n, and prompt_progress', () => {
        expect(
            extractLocalCacheUsage({
                usage: { prompt_tokens_details: { cached_tokens: 4200, cache_write_tokens: 300 } }
            })
        ).toEqual({ cachedTokens: 4200, cacheWriteTokens: 300 });

        // Older llama-server builds may report cached_tokens: 0 while populating timings.cache_n.
        expect(
            extractLocalCacheUsage({
                usage: { prompt_tokens_details: { cached_tokens: 0 } },
                timings: { cache_n: 3100, prompt_n: 200 }
            })
        ).toEqual({ cachedTokens: 3100, cacheWriteTokens: 0 });

        expect(
            extractLocalCacheUsage({
                usage: { prompt_cache_hit_tokens: 1500 }
            })
        ).toEqual({ cachedTokens: 1500, cacheWriteTokens: 0 });

        expect(
            extractLocalCacheUsage({
                prompt_progress: { cache: 900, total: 1200 }
            })
        ).toEqual({ cachedTokens: 900, cacheWriteTokens: 0 });

        expect(extractLocalCacheUsage({})).toEqual({ cachedTokens: 0, cacheWriteTokens: 0 });
    });

    it('reports local cache hits through callKoboldCPP (both standard and returnFullData) and dispatchAI', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                if (url.endsWith('/v1/chat/completions')) {
                    return json({
                        model: 'qwen4',
                        choices: [{ finish_reason: 'stop', message: { content: 'Cached local prose.' } }],
                        usage: {
                            prompt_tokens: 10000,
                            completion_tokens: 500,
                            total_tokens: 10500,
                            prompt_tokens_details: { cached_tokens: 7500 }
                        }
                    });
                }
                return json({}, 404);
            })
        );

        let fullDataCached: number | undefined;
        await callKoboldCPP('http://localhost:8080', 'qwen4', 'Draft', 'System', false, {
            provider: 'basalt',
            returnFullData: true,
            onSuccess: (info) => {
                fullDataCached = info.cachedTokens;
            }
        });
        expect(fullDataCached).toBe(7500);

        const logs: PromptLogEntry[] = [];
        const setPromptLog = (updater: (prev: PromptLogEntry[]) => PromptLogEntry[]): void => {
            const next = updater(logs);
            logs.splice(0, logs.length, ...next);
        };

        await dispatchAI(
            {
                prompt: 'Draft beat',
                systemPrompt: 'System',
                isJson: false,
                logName: 'Writing Agent Scene 1',
                modelRoleOrSize: 'prose'
            },
            {
                modelSettings: { apiProvider: 'basalt', devProvider: 'basalt', basaltModel: 'qwen4' },
                thinkingSettings: {},
                basaltUrl: 'http://localhost:8080'
            },
            {
                setCurrentPipelineStep: vi.fn(),
                setPromptLog,
                showToast: vi.fn(),
                sleepFn: async () => {}
            }
        );

        expect(logs[0]?.promptTokens).toBe(10000);
        expect(logs[0]?.cachedTokens).toBe(7500);
        expect(usagePartsOf(logs[0]!)).toEqual({
            input: 2500,
            cacheWrite: 0,
            cacheRead: 7500,
            thinking: 0,
            output: 500
        });
    });
});
