import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatchAI, type PromptLogEntry } from '@/pipeline';
import { buildKoboldSamplerSettings } from '@/services/llm';
import { buildKoboldRequestPayload } from '@/services/llm/koboldcppRequestBuilder';

const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('KoboldCPP native sampler parameters', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('uses KoboldCPP-native keys, Gemma-safe truncation, recommended sampler_order, and standard prose DRY breakers', () => {
        const writing = buildKoboldRequestPayload({
            opts: { provider: 'koboldcpp', isWritingAgent: true },
            systemPrompt: 'System',
            prompt: 'Draft Scene 1.1',
            isJson: false,
            modelId: 'koboldcpp/TheDrummer_Artemis-31B-v1.2-Q4_K_M'
        });

        expect(writing.temperature).toBe(0.75);
        expect(writing.top_p).toBe(0.95);
        expect(writing.top_k).toBe(64);
        expect(writing.min_p).toBe(0.05);
        expect(writing.rep_pen).toBe(1.0);
        expect(writing.sampler_order).toEqual([6, 0, 1, 3, 4, 2, 5]);
        expect(writing.dry_multiplier).toBe(0.5);
        expect(writing.dry_base).toBe(1.75);
        expect(writing.dry_allowed_length).toBe(3);
        expect(writing.dry_penalty_last_n).toBe(2048);
        expect(writing.dry_sequence_breakers).toEqual(['\n', ':', '"', '*']);

        // XTC off by default (prevents subword glitches on SentencePiece models like Gemma 4),
        // and dead/ignored alias keys or hardcoded ChatML stop tokens are not emitted.
        expect(writing.xtc_probability).toBeUndefined();
        expect(writing.xtc_threshold).toBeUndefined();
        expect(writing.order).toBeUndefined();
        expect(writing.dry_range).toBeUndefined();
        expect(writing.adaptive_p).toBeUndefined();
        expect(writing.adaptive_p_decay).toBeUndefined();
        expect(writing.adaptive_target).toBeUndefined();
        expect(writing.adaptive_decay).toBeUndefined();
        expect(writing.enable_reasoning).toBeUndefined();
        expect(writing.stop).toBeUndefined();
    });

    it('uses gentler DRY with prose + XML breakers on creative architecture steps', () => {
        const interview = buildKoboldRequestPayload({
            opts: {
                provider: 'koboldcpp',
                logName: 'Character Developer (C1)',
                isCreativeArchitecture: true
            },
            systemPrompt: 'System',
            prompt: 'Interview Samuel Howell',
            isJson: false,
            modelId: 'koboldcpp/gemma-4-31b'
        });

        expect(interview.temperature).toBe(0.72);
        expect(interview.top_p).toBe(0.95);
        expect(interview.top_k).toBe(64);
        expect(interview.min_p).toBe(0.06);
        expect(interview.rep_pen).toBe(1.0);
        expect(interview.sampler_order).toEqual([6, 0, 1, 3, 4, 2, 5]);
        expect(interview.dry_multiplier).toBe(0.4);
        expect(interview.dry_allowed_length).toBe(3);
        expect(interview.dry_penalty_last_n).toBe(2048);
        expect(interview.dry_sequence_breakers).toEqual(['\n', ':', '"', '*', '<', '>', '/', '_']);
    });

    it('disables DRY on precision surgical edits and structured extraction so verbatim quotes stay intact', () => {
        const surgical = buildKoboldRequestPayload({
            opts: { provider: 'koboldcpp', logName: 'Surgical Editor (AI Slop)' },
            systemPrompt: 'System',
            prompt: 'Patch passage',
            isJson: false,
            modelId: 'koboldcpp/gemma-4-31b'
        });

        expect(surgical.temperature).toBe(0.25);
        expect(surgical.rep_pen).toBe(1.0);
        expect(surgical.dry_multiplier).toBe(0);
        expect(surgical.dry_base).toBeUndefined();
        expect(surgical.dry_allowed_length).toBeUndefined();
        expect(surgical.dry_penalty_last_n).toBeUndefined();
        expect(surgical.dry_sequence_breakers).toBeUndefined();

        const archivist = buildKoboldRequestPayload({
            opts: { provider: 'koboldcpp', logName: 'Archivist (1/2)', temperature: 0.15 },
            systemPrompt: 'System',
            prompt: 'Extract entities',
            isJson: true,
            modelId: 'koboldcpp/gemma-4-31b'
        });
        expect(archivist.temperature).toBe(0.15);
        expect(archivist.dry_multiplier).toBe(0);
        expect(archivist.dry_sequence_breakers).toBeUndefined();
    });

    it('maps legacy alias overrides cleanly to KoboldCPP-native keys and honors explicit opt-ins', () => {
        const overridden = buildKoboldRequestPayload({
            opts: {
                provider: 'koboldcpp',
                isWritingAgent: true,
                dry_range: 1024,
                adaptive_p: 0.4,
                adaptive_p_decay: 0.85,
                xtc_probability: 0.25,
                xtc_threshold: 0.2,
                stop: ['<end_of_turn>']
            },
            systemPrompt: 'System',
            prompt: 'Draft',
            isJson: false,
            modelId: 'koboldcpp/gemma-4-31b'
        });

        expect(overridden.dry_penalty_last_n).toBe(1024);
        expect(overridden.dry_range).toBeUndefined();
        expect(overridden.adaptive_target).toBe(0.4);
        expect(overridden.adaptive_decay).toBe(0.85);
        expect(overridden.adaptive_p).toBeUndefined();
        expect(overridden.xtc_probability).toBe(0.25);
        expect(overridden.xtc_threshold).toBe(0.2);
        expect(overridden.stop).toEqual(['<end_of_turn>']);
    });

    it('keeps dispatchAI prompt-log sampler telemetry in exact sync with the KoboldCPP wire payload', async () => {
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
                    choices: [{ finish_reason: 'stop', message: { content: '<response>ok</response>' } }],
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
                prompt: 'Interview character',
                systemPrompt: 'System',
                isJson: false,
                logName: 'Character Developer (C1)',
                modelRoleOrSize: 'prose'
            },
            {
                modelSettings: {
                    apiProvider: 'koboldcpp',
                    devProvider: 'koboldcpp',
                    koboldLoadedModel: 'koboldcpp/gemma-4-31b'
                },
                thinkingSettings: {},
                koboldUrl: 'http://localhost:5001'
            },
            {
                setCurrentPipelineStep: vi.fn(),
                setPromptLog,
                showToast: vi.fn(),
                sleepFn: async () => {}
            }
        );

        expect(sentBodies).toHaveLength(1);
        const expected = buildKoboldSamplerSettings({
            isWritingAgent: false,
            isCreativeArchitecture: true,
            isAudioDramaMode: false,
            isSurgicalOrExtraction: false
        });
        expect(logs[0]?.parameters?.sampler).toEqual(expected);
        expect(sentBodies[0].dry_sequence_breakers).toEqual(expected.dry_sequence_breakers);
        expect(sentBodies[0].dry_penalty_last_n).toBe(expected.dry_penalty_last_n);
        expect(sentBodies[0].sampler_order).toEqual(expected.sampler_order);
        expect(sentBodies[0].top_k).toBe(expected.top_k);
        expect(sentBodies[0].top_p).toBe(expected.top_p);
        expect(sentBodies[0].rep_pen).toBe(expected.rep_pen);
    });
});
