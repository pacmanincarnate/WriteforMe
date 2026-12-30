import 'fake-indexeddb/auto';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatchAI, PROMPT_LOG_CAP, type PromptLogEntry } from '@/pipeline';
import { fetchComfyInfoCatalog } from '@/services/images';
import {
    buildKoboldSamplerSettings,
    fetchCodexCatalog,
    fetchGeminiCatalog,
    fetchGeminiImageModelsCatalog,
    getEffectiveModelConfig,
    resolveAgentMaxTokens,
    resolveRole,
    resolveThinkingConfigForAgent
} from '@/services/llm';

describe('Phase 5B: role config, catalogs, and dispatchAI', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('resolves model roles, Kobold sanitization, thinking budgets, agent max tokens, and samplers', () => {
        expect(resolveRole('dev', 'Writing Agent Scene 1')).toBe('prose');
        expect(resolveRole('dev', 'Sequence Review Pass')).toBe('review');
        expect(resolveRole('dev', 'Character Developer Tier 0.2')).toBe('prose');
        expect(resolveRole('dev', 'Act Agent Planner')).toBe('dev');

        const cfgProse = getEffectiveModelConfig('prose', {
            devProvider: 'gemini',
            devModel: 'gemini-2.5-flash',
            proseProvider: 'koboldcpp',
            proseModel: 'gpt-4o',
            koboldLoadedModel: 'local-llama-3'
        });
        expect(cfgProse).toEqual({
            provider: 'koboldcpp',
            model: 'local-llama-3',
            isFallback: true
        });

        const cfgFallback = getEffectiveModelConfig('review', {
            devProvider: 'openrouter',
            devModel: 'anthropic/claude-sonnet-4'
        });
        expect(cfgFallback).toEqual({
            provider: 'openrouter',
            model: 'anthropic/claude-sonnet-4',
            isFallback: true
        });

        expect(
            resolveThinkingConfigForAgent('Writing Reviewer', {
                enableThinkingWriting: true,
                thinkingBudgetWriting: 8192
            }).enabled
        ).toBe(false);

        const writingThink = resolveThinkingConfigForAgent('Writing Agent Scene 1', {
            enableThinkingWriting: true,
            thinkingBudgetWriting: 4096
        });
        expect(writingThink).toEqual({
            enabled: true,
            budget: 4096,
            effort: 'medium',
            level: 'MEDIUM'
        });

        expect(
            resolveAgentMaxTokens({
                targetProvider: 'gemini',
                currentModel: 'gemini-2.5-pro',
                logName: 'Writing Agent',
                thinkingConfig: writingThink
            })
        ).toBe(32768);

        const audioDramaSampler = buildKoboldSamplerSettings({
            isWritingAgent: true,
            isCreativeArchitecture: false,
            isAudioDramaMode: true
        });
        expect(audioDramaSampler.profile).toBe('creative_writing_audio_drama');
        expect(audioDramaSampler.xtc_probability).toBe(0);
    });

    it('fetches Gemini text/image catalogs, Codex bridge catalog, and ComfyUI node options', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                if (url.includes('generativelanguage.googleapis.com')) {
                    return new Response(
                        JSON.stringify({
                            models: [
                                {
                                    name: 'models/gemini-2.5-flash',
                                    displayName: 'Gemini 2.5 Flash',
                                    supportedGenerationMethods: ['generateContent']
                                },
                                {
                                    name: 'models/gemini-3.1-flash-image',
                                    displayName: 'Gemini Image',
                                    supportedGenerationMethods: ['generateContent']
                                }
                            ]
                        }),
                        { status: 200, headers: { 'Content-Type': 'application/json' } }
                    );
                }
                if (url.includes('localhost:5010/api/v1/model')) {
                    return new Response(JSON.stringify({ result: 'codex-gpt-5' }), { status: 200 });
                }
                if (url.includes('localhost:5010/v1/models')) {
                    return new Response(JSON.stringify({ data: [{ id: 'gpt-5.6-luna' }] }), {
                        status: 200
                    });
                }
                if (url.includes('localhost:5010/health')) {
                    return new Response(JSON.stringify({ embeddings: { ready: true } }), {
                        status: 200
                    });
                }
                if (url.includes('127.0.0.1:8188/system_stats')) {
                    return new Response(
                        JSON.stringify({
                            system: { comfyui_version: '0.3.1' },
                            devices: [{ name: 'RTX 4090' }]
                        }),
                        { status: 200 }
                    );
                }
                if (url.includes('UNETLoader')) {
                    return new Response(
                        JSON.stringify({
                            UNETLoader: {
                                input: { required: { unet_name: [['flux.safetensors', 'krea2_turbo.safetensors']] } }
                            }
                        }),
                        { status: 200 }
                    );
                }
                if (url.includes('CLIPLoader')) {
                    return new Response(
                        JSON.stringify({
                            CLIPLoader: {
                                input: { required: { clip_name: [['t5.safetensors', 'qwen3vl_4b.safetensors']] } }
                            }
                        }),
                        { status: 200 }
                    );
                }
                if (url.includes('VAELoader')) {
                    return new Response(
                        JSON.stringify({
                            VAELoader: {
                                input: { required: { vae_name: [['ae.safetensors', 'qwen_vae.safetensors']] } }
                            }
                        }),
                        { status: 200 }
                    );
                }
                if (url.includes('LoraLoaderModelOnly')) {
                    return new Response(
                        JSON.stringify({
                            LoraLoaderModelOnly: { input: { required: { lora_name: [['grain.safetensors']] } } }
                        }),
                        { status: 200 }
                    );
                }
                if (url.includes('KSampler')) {
                    return new Response(
                        JSON.stringify({
                            KSampler: {
                                input: {
                                    required: {
                                        sampler_name: [['euler', 'dpmpp_2m']],
                                        scheduler: [['simple', 'karras']]
                                    }
                                }
                            }
                        }),
                        { status: 200 }
                    );
                }
                return new Response(JSON.stringify({}), { status: 404 });
            })
        );

        const gemCatalog = await fetchGeminiCatalog('gem-key');
        expect(gemCatalog.models).toEqual(['gemini-2.5-flash', 'gemini-3.1-flash-image']);
        expect(gemCatalog.imageModels.map((m) => m.id)).toEqual(['gemini-3.1-flash-image']);

        const imgOnly = await fetchGeminiImageModelsCatalog('gem-key');
        expect(imgOnly).toHaveLength(1);

        const codex = await fetchCodexCatalog('http://localhost:5010');
        expect(codex.status.online).toBe(true);
        expect(codex.models).toEqual([{ id: 'gpt-5.6-luna' }]);
        expect(codex.embeddingStatus).toEqual({ ready: true });

        const comfy = await fetchComfyInfoCatalog('http://127.0.0.1:8188');
        expect(comfy.status.online).toBe(true);
        expect(comfy.status.device).toBe('RTX 4090');
        expect(comfy.options.unet[0]).toBe('krea2_turbo.safetensors');
        expect(comfy.defaults).toEqual({
            unet: 'krea2_turbo.safetensors',
            clip: 'qwen3vl_4b.safetensors',
            vae: 'qwen_vae.safetensors'
        });
    });

    it('dispatches AI calls with log updates, permanent error stop, length failover, and single timeout retry', async () => {
        expect(PROMPT_LOG_CAP).toBe(250);

        let logs: PromptLogEntry[] = [];
        const setPromptLog = (updater: (prev: PromptLogEntry[]) => PromptLogEntry[]) => {
            logs = updater(logs);
        };
        const showToast = vi.fn();
        const setStep = vi.fn();

        // 1. Happy path OpenRouter + deepseek-r1 length failover -> deepseek/deepseek-chat
        vi.stubGlobal(
            'fetch',
            vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
                const body = init?.body ? (JSON.parse(String(init.body)) as { model?: string }) : {};
                if (body.model !== 'deepseek/deepseek-chat') {
                    return new Response(
                        JSON.stringify({
                            choices: [{ finish_reason: 'length', message: { content: '' } }],
                            usage: { completion_tokens: 4000 }
                        }),
                        { status: 200, headers: { 'Content-Type': 'application/json' } }
                    );
                }
                return new Response(
                    JSON.stringify({
                        model: body.model,
                        choices: [{ finish_reason: 'stop', message: { content: '<ok>Done</ok>' } }],
                        usage: { prompt_tokens: 100, completion_tokens: 12, total_tokens: 112 }
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            })
        );

        const res = await dispatchAI(
            {
                prompt: 'Draft beat',
                systemPrompt: 'System',
                isJson: false,
                logName: 'Writing Agent Scene 1',
                modelRoleOrSize: 'prose'
            },
            {
                modelSettings: {
                    apiProvider: 'openrouter',
                    proseProvider: 'openrouter',
                    proseModel: 'deepseek/deepseek-r1'
                },
                thinkingSettings: {
                    enableThinkingWriting: true,
                    thinkingBudgetWriting: 8192
                },
                openRouterKey: 'sk-test'
            },
            {
                setCurrentPipelineStep: setStep,
                setPromptLog,
                showToast,
                sleepFn: async () => {}
            }
        );

        expect(res).toBe('<ok>Done</ok>');
        expect(setStep).toHaveBeenCalledWith(18);
        expect(logs[0]?.status).toBe('success');
        expect(logs[0]?.modelUsed).toBe('deepseek/deepseek-chat');

        // 2. Permanent 401 error fails on attempt 1 with error toast
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Invalid key' } }), { status: 401 }))
        );
        await expect(
            dispatchAI(
                { prompt: 'Hello', logName: 'Sequence Agent', modelRoleOrSize: 'dev' },
                {
                    modelSettings: { apiProvider: 'openrouter', devModel: 'openai/gpt-4o' },
                    thinkingSettings: {},
                    openRouterKey: 'bad-key'
                },
                { setPromptLog, showToast, sleepFn: async () => {} }
            )
        ).rejects.toThrow(/401|Authorization Failed/i);
        expect(logs[0]?.status).toBe('error');
        expect(showToast).toHaveBeenLastCalledWith('OpenRouter refused the key', 'warning', { goTo: 'settings' });

        // 3. AbortError timeout retries once with escalated timeout and fails on second timeout
        let abortCount = 0;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                abortCount++;
                const err = new Error('The operation was aborted');
                err.name = 'AbortError';
                throw err;
            })
        );
        await expect(
            dispatchAI(
                { prompt: 'Hello', logName: 'Act Agent', modelRoleOrSize: 'dev' },
                {
                    modelSettings: { apiProvider: 'gemini', geminiModel: 'gemini-2.5-flash' },
                    thinkingSettings: {},
                    apiKey: 'gem-key',
                    apiTimeout: 10
                },
                { setPromptLog, showToast, sleepFn: async () => {} }
            )
        ).rejects.toThrow(/did not answer within 1 min 10 s in 2 tries/);
        expect(abortCount).toBe(2);
        expect(logs[0]?.parameters?.timeoutSeconds).toBe(70);
        expect(logs[0]?.parameters?.timeoutMs).toBe(70000);
    });

});
