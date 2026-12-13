import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LLM_MODELS, DEFAULT_SERVICE_URLS } from '@/config';
import { isLocalCall } from '@/domain/story/usageSummary';
import { dispatchAI, type PromptLogEntry } from '@/pipeline';
import {
    callKoboldCPP,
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

    it('sends a clean standard OpenAI payload without KoboldCPP-only sampler fields', async () => {
        const sent = stubBasaltServer();
        const text = await callKoboldCPP(
            'http://localhost:8080/v1',
            'mlx-community/gemma-4-12b',
            'Write a line.',
            'System',
            false,
            { provider: 'basalt' }
        );
        expect(text).toBe('Local prose.');
        expect(sent).toHaveLength(1);
        expect(sent[0].url).toBe('http://localhost:8080/v1/chat/completions');
        expect(sent[0].body.model).toBe('mlx-community/gemma-4-12b');
        expect(sent[0].body.sampler_order).toBeUndefined();
        expect(sent[0].body.dry_multiplier).toBeUndefined();
        expect(sent[0].body.min_p).toBeUndefined();
        expect(sent[0].body.xtc_probability).toBeUndefined();
        expect(sent[0].body.adaptive_p).toBeUndefined();
        expect(sent[0].body.stop).toBeUndefined();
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
            timeoutSeconds: 900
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
});
