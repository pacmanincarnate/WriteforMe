import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatchAI, type PromptLogEntry } from '@/pipeline';
import { callKoboldCPP } from '@/services/llm';
import {
    buildKoboldRequestPayload,
    stripBasaltUnsupportedSamplers
} from '@/services/llm/koboldcppRequestBuilder';
import { resetVaultDetectorForTests } from '@/services/storage';

const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Basalt --more-samplers fallback', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        resetVaultDetectorForTests();
    });

    it('strips only the rejected sampler group when --more-samplers names a specific parameter', () => {
        const payload = {
            model: 'qwen4',
            min_p: 0.05,
            xtc_probability: 0.5,
            xtc_threshold: 0.1,
            dry_multiplier: 0.8,
            dry_base: 1.75
        };

        const { nextPayload, strippedKeys } = stripBasaltUnsupportedSamplers(
            payload,
            'xtc_probability: start the server with --more-samplers on'
        );
        expect(strippedKeys).toEqual(['xtc_probability', 'xtc_threshold']);
        expect(nextPayload).toEqual({
            model: 'qwen4',
            min_p: 0.05,
            dry_multiplier: 0.8,
            dry_base: 1.75
        });
    });

    it('retries without XTC when Basalt rejects extended samplers with --more-samplers', async () => {
        const sent: Array<Record<string, unknown>> = [];
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
                const url = String(input);
                if (url === 'http://localhost:8080/v1/chat/completions') {
                    const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
                    sent.push(body);
                    if ('xtc_probability' in body) {
                        return json(
                            {
                                error: {
                                    message:
                                        'xtc_probability: start the server with --more-samplers on'
                                }
                            },
                            400
                        );
                    }
                    return json({
                        model: body.model,
                        choices: [{ finish_reason: 'stop', message: { content: 'Fallback prose.' } }],
                        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
                    });
                }
                return json({}, 404);
            })
        );

        try {
            const text = await callKoboldCPP(
                'http://localhost:8080',
                'qwen4',
                'Write a line.',
                'System',
                false,
                {
                    provider: 'basalt',
                    isWritingAgent: true,
                    xtc_probability: 0.3,
                    xtc_threshold: 0.15
                }
            );
            expect(text).toBe('Fallback prose.');
            expect(sent).toHaveLength(2);
            expect(sent[0].top_k).toBe(64);
            expect(sent[0].dry_multiplier).toBeUndefined();
            expect(sent[0].xtc_probability).toBe(0.3);
            expect(sent[0].xtc_threshold).toBe(0.15);
            expect(sent[1].xtc_probability).toBeUndefined();
            expect(sent[1].xtc_threshold).toBeUndefined();
            expect(sent[1].top_k).toBe(64);
            expect(sent[1].min_p).toBe(0.05);
        } finally {
            warnSpy.mockRestore();
        }
    });

    it('surfaces unrelated Basalt 400 errors without retrying', async () => {
        let completionCalls = 0;
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                if (url.endsWith('/v1/chat/completions')) {
                    completionCalls++;
                    return json({ error: { message: 'context length exceeded' } }, 400);
                }
                return json({}, 404);
            })
        );

        await expect(
            callKoboldCPP('http://localhost:8080', 'qwen4', 'Write a line.', 'System', false, {
                provider: 'basalt',
                isWritingAgent: true
            })
        ).rejects.toThrow(/context length exceeded/);
        expect(completionCalls).toBe(1);
    });

    it('sends precision temperature and neutral penalties for Basalt surgical calls, and logs real Basalt sampler telemetry', async () => {
        const basaltSurgical = buildKoboldRequestPayload({
            opts: { provider: 'basalt', logName: 'Surgical Editor (AI Slop)' },
            systemPrompt: 'System',
            prompt: 'Patch',
            isJson: false,
            modelId: 'g4-moonlight'
        });
        expect(basaltSurgical.temperature).toBe(0.25);
        expect(basaltSurgical.top_p).toBe(0.95);
        expect(basaltSurgical.repetition_penalty).toBe(1.0);
        expect(basaltSurgical.presence_penalty).toBe(0);
        expect(basaltSurgical.frequency_penalty).toBe(0);

        const basaltGreedy = buildKoboldRequestPayload({
            opts: { provider: 'basalt', logName: 'Archivist (1/2) (JSON retry)', temperature: 0 },
            systemPrompt: 'System',
            prompt: 'Extract',
            isJson: false,
            modelId: 'g4-moonlight'
        });
        expect(basaltGreedy.temperature).toBe(0);
        expect(basaltGreedy.repetition_penalty).toBeUndefined();
        expect(basaltGreedy.presence_penalty).toBeUndefined();
        expect(basaltGreedy.frequency_penalty).toBeUndefined();

        const sentBodies: Array<Record<string, unknown>> = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
                const url = String(input);
                if (!url.endsWith('/v1/chat/completions')) return json({}, 404);
                const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
                sentBodies.push(body);
                return json({
                    model: body.model,
                    choices: [{ finish_reason: 'stop', message: { content: '<edits></edits>' } }],
                    usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 }
                });
            })
        );

        const logs: PromptLogEntry[] = [];
        const setPromptLog = (updater: (prev: PromptLogEntry[]) => PromptLogEntry[]): void => {
            const next = updater(logs);
            logs.splice(0, logs.length, ...next);
        };

        await dispatchAI(
            {
                prompt: 'Patch passage',
                systemPrompt: 'System',
                isJson: false,
                logName: 'Surgical Editor (AI Slop)',
                modelRoleOrSize: 'review'
            },
            {
                modelSettings: { apiProvider: 'basalt', devProvider: 'basalt', basaltModel: 'g4-moonlight' },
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

        expect(sentBodies).toHaveLength(1);
        expect(sentBodies[0].temperature).toBe(0.25);
        expect(sentBodies[0].repetition_penalty).toBe(1.0);
        expect(sentBodies[0].presence_penalty).toBe(0);
        expect(sentBodies[0].frequency_penalty).toBe(0);
        expect(logs[0]?.parameters).toMatchObject({
            temperature: 0.25,
            sampler: {
                profile: 'basalt_precision',
                temperature: 0.25,
                top_p: 0.95,
                top_k: 64,
                repetition_penalty: 1.0,
                presence_penalty: 0,
                frequency_penalty: 0
            }
        });
    });
});
