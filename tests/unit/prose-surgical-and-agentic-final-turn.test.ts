import { afterEach, describe, expect, it, vi } from 'vitest';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import { PROMPTS } from '@/prompts';
import type { LlmCallOptions } from '@/services/llm';
import { runDraftDiagnostics } from '@/services/llm/writingToolDraftDiagnostics';
import { handleDraftOrFinalText } from '@/services/llm/agenticLoopDraftHandler';
import type { AgenticLoopSession } from '@/services/llm/agenticLoopTypes';
import { callGemini } from '@/services/llm/gemini';
import { callOpenRouter } from '@/services/llm/openRouterClient';
import { runWritingSurgicalLoop } from '@/pipeline/escalationSurgicalLoop';
import type { PipelineRuntimeContext } from '@/pipeline/context';

describe('PR 1: Prose Surgical Context & Agentic Final-Turn Tool Guard', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('prepends CACHE_POINT prose context raw before <original_text> in runWritingSurgicalLoop', async () => {
        const capturedPrompts: string[] = [];
        const ctx = {
            setLoadingStep: vi.fn(),
            showToast: vi.fn(),
            callAI: vi.fn(async (userPrompt: string) => {
                capturedPrompts.push(userPrompt);
                if (userPrompt.includes('<original_text>')) {
                    return `<edits><edit><type>search_replace</type><search>Old sentence.</search><replace>New sentence.</replace></edit></edits>`;
                }
                return '<status>PASS</status><critique>Fixed cleanly.</critique>';
            }),
            logPipelineValidation: vi.fn(),
            logPipelineError: vi.fn(),
            setFeedbackLedger: vi.fn(),
            getApiProvider: () => 'openrouter'
        } as unknown as PipelineRuntimeContext;

        const cachePrefix = `<story_bible>Stable facts</story_bible>${CACHE_POINT}<scene_brief>Scene 2</scene_brief>`;
        const res = await runWritingSurgicalLoop({
            ctx,
            tierName: 'Writing Agent',
            attempt: 1,
            chunkPrefix: '',
            genOutput: '<prose_text>Old sentence.</prose_text>',
            parsedIssues: [
                {
                    severity: 'MAJOR',
                    category: 'PROSE',
                    location: 'Old sentence.',
                    description: 'Stiff phrasing.',
                    fix_suggestion: 'Smooth it out.',
                    fixSuggestion: 'Smooth it out.'
                }
            ],
            critique: 'Needs smoother phrasing.',
            context: {},
            currentStory: { writing_mode: 'prose' },
            enableNarrativeLenses: false,
            reviewerPromptFn: (draft) => `<generated_prose>${draft}</generated_prose>`,
            reviewerSystemPrompt: 'Review prose.',
            surgicalContextFn: () => cachePrefix,
            effectiveParser: (raw) => ({ prose: raw }),
            lastGenOutput: '',
            lastParsedData: null as { prose: string } | null,
            activeActNum: 1,
            activeSceneNum: 2,
            spawnBriefs: vi.fn(async () => {})
        });

        expect(res.accepted).toBe(true);
        const surgicalPrompt = capturedPrompts[0];
        expect(surgicalPrompt.startsWith(cachePrefix)).toBe(true);
        expect(surgicalPrompt).not.toContain('<story_context>');
        expect(surgicalPrompt.indexOf(cachePrefix)).toBeLessThan(
            surgicalPrompt.indexOf('<original_text>')
        );
    });

    it('wraps non-CACHE_POINT surgical context in <story_context> and omits when absent', async () => {
        const capturedPrompts: string[] = [];
        const makeCtx = () =>
            ({
                setLoadingStep: vi.fn(),
                showToast: vi.fn(),
                callAI: vi.fn(async (userPrompt: string) => {
                    capturedPrompts.push(userPrompt);
                    if (userPrompt.includes('<original_text>')) {
                        return `<edits><edit><type>search_replace</type><search>Old sentence.</search><replace>New sentence.</replace></edit></edits>`;
                    }
                    return '<status>PASS</status><critique>Fixed.</critique>';
                }),
                logPipelineValidation: vi.fn(),
                logPipelineError: vi.fn(),
                setFeedbackLedger: vi.fn(),
                getApiProvider: () => 'openrouter'
            }) as unknown as PipelineRuntimeContext;

        await runWritingSurgicalLoop({
            ctx: makeCtx(),
            tierName: 'Writing Agent',
            attempt: 1,
            chunkPrefix: '',
            genOutput: '<prose_text>Old sentence.</prose_text>',
            parsedIssues: [
                {
                    severity: 'MINOR',
                    category: 'VOICE',
                    location: 'Old sentence.',
                    description: 'Adjust tone.',
                    fix_suggestion: '',
                    fixSuggestion: ''
                }
            ],
            critique: 'Adjust tone.',
            context: {},
            currentStory: { writing_mode: 'prose' },
            enableNarrativeLenses: false,
            reviewerPromptFn: (draft) => `<generated_prose>${draft}</generated_prose>`,
            reviewerSystemPrompt: 'Review prose.',
            surgicalContextFn: () => '<scene_brief>Scene 3</scene_brief>',
            effectiveParser: (raw) => ({ prose: raw }),
            lastGenOutput: '',
            lastParsedData: null as { prose: string } | null,
            activeActNum: 1,
            activeSceneNum: 3,
            spawnBriefs: vi.fn(async () => {})
        });

        expect(capturedPrompts[0]).toContain('<story_context>\n<scene_brief>Scene 3</scene_brief>\n</story_context>');

        capturedPrompts.length = 0;
        await runWritingSurgicalLoop({
            ctx: makeCtx(),
            tierName: 'Writing Agent',
            attempt: 1,
            chunkPrefix: '',
            genOutput: '<prose_text>Old sentence.</prose_text>',
            parsedIssues: [
                {
                    severity: 'MINOR',
                    category: 'VOICE',
                    location: 'Old sentence.',
                    description: 'Adjust tone.',
                    fix_suggestion: '',
                    fixSuggestion: ''
                }
            ],
            critique: 'Adjust tone.',
            context: {},
            currentStory: { writing_mode: 'prose' },
            enableNarrativeLenses: false,
            reviewerPromptFn: (draft) => `<generated_prose>${draft}</generated_prose>`,
            reviewerSystemPrompt: 'Review prose.',
            effectiveParser: (raw) => ({ prose: raw }),
            lastGenOutput: '',
            lastParsedData: null as { prose: string } | null,
            activeActNum: 1,
            activeSceneNum: 3,
            spawnBriefs: vi.fn(async () => {})
        });

        expect(capturedPrompts[0].trimStart().startsWith('<original_text>')).toBe(true);
        expect(PROMPTS.surgicalEditorProse).toContain('output only the edits themselves');
        expect(PROMPTS.audioDramaSurgicalEditorProse).toContain('output only the edits themselves');
    });

    it('swaps tool invitation for FINAL TURN directive in runDraftDiagnostics and handleDraftOrFinalText', () => {
        const normalDiag = runDraftDiagnostics('She opened the door and stepped inside.', {}, false);
        expect(normalDiag).toContain("You may also call an Author's-Desk tool first");
        expect(normalDiag).not.toContain('FINAL TURN:');

        const finalDiag = runDraftDiagnostics('She opened the door and stepped inside.', {}, true);
        expect(finalDiag).toContain('FINAL TURN: Tool calls are disabled on your next turn.');
        expect(finalDiag).not.toContain("You may also call an Author's-Desk tool first");

        const session = {
            maxTurns: 6,
            context: {},
            state: {
                currentTurn: 5,
                draftCount: 0,
                latestDraftProse: '',
                finalProseResult: ''
            }
        } as unknown as AgenticLoopSession;
        const outcome = handleDraftOrFinalText(
            '<draft_prose>She opened the door and stepped inside.</draft_prose>',
            session
        );
        expect(outcome.done).toBe(false);
        expect(outcome.followUpMessage).toContain('FINAL TURN: Tool calls are disabled on your next turn.');
    });

    it('sends tool_choice: none on OpenRouter and toolConfig NONE on Gemini when tool_choice is none', async () => {
        const capturedBodies: Array<Record<string, unknown>> = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
            const urlStr = String(_url);
            if (urlStr.includes('generativelanguage.googleapis.com')) {
                capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
                return new Response(
                    JSON.stringify({
                        candidates: [{ content: { parts: [{ text: '<prose_text>Done.</prose_text>' }] } }]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            if (!init?.body) {
                return new Response(JSON.stringify({ data: [] }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
            capturedBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
            const sse =
                'data: {"choices":[{"delta":{"content":"<prose_text>Done.</prose_text>"}}]}\n\ndata: [DONE]\n\n';
            return new Response(sse, {
                status: 200,
                headers: { 'Content-Type': 'text/event-stream' }
            });
        });

        const opts: LlmCallOptions = {
            tools: [
                {
                    type: 'function',
                    function: {
                        name: 'lookup_detail',
                        description: 'Lookup',
                        parameters: { type: 'object', properties: {} }
                    }
                }
            ],
            tool_choice: 'none',
            returnFullData: true
        };

        await callOpenRouter('test-key', 'openai/gpt-4o', 'Prompt', 'Sys', false, opts);
        await callGemini('test-key', 'gemini-2.5-flash', 'Prompt', 'Sys', false, opts);

        expect(capturedBodies).toHaveLength(2);
        expect(capturedBodies[0].tools).toBeDefined();
        expect(capturedBodies[0].tool_choice).toBe('none');
        expect(capturedBodies[1].tools).toBeDefined();
        expect(capturedBodies[1].toolConfig).toEqual({
            functionCallingConfig: { mode: 'NONE' }
        });
    });
});
