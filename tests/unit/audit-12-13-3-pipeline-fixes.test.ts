import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractArcCharacterNameCandidates, mergeDiscoveredCastAliases } from '@/domain/cast';
import {
    commitEpistemicSceneDeltas,
    ensureEpistemicGraph,
    formatCanonicalWorldFactsForArchivist,
    resolvePropositionMatch,
    selectActivePropositionsForPrompt,
    type ContinuityStoryState
} from '@/domain/continuity';
import {
    ensureCharacter,
    isCollectiveOrBackgroundName,
    resolveCharacter,
    stripCharacterStageDirections
} from '@/domain/story';
import { validateStructuralOutput } from '@/domain/validation';
import { parseConceptFoundation } from '@/pipeline/initStoryConceptCastParser';
import { triggerLoreExtraction } from '@/pipeline/loreRagRebuild';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import {
    flattenToolMessagesForFinalTurn,
    runOpenAiCompatAgenticLoop
} from '@/services/llm/agenticLoopOpenAiRunner';
import type { AgenticLoopSession } from '@/services/llm/agenticLoopTypes';
import { callKoboldCPP } from '@/services/llm/koboldcpp';
import { callOpenRouter } from '@/services/llm/openrouter';

vi.mock('@/services/llm/koboldcpp', () => ({
    callKoboldCPP: vi.fn()
}));
vi.mock('@/services/llm/openrouter', () => ({
    callOpenRouter: vi.fn()
}));

describe('Uninvited Guests 12.13-3 Audit Fixes', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('Issue #1: flattens tool history and omits tools on Basalt final turn while keeping tool_choice: none on OpenRouter', async () => {
        const flattened = flattenToolMessagesForFinalTurn([
            { role: 'system', content: 'Sys' },
            { role: 'user', content: 'Write scene' },
            {
                role: 'assistant',
                content: null,
                tool_calls: [
                    { id: 'c1', type: 'function', function: { name: 'lookup_world_bible', arguments: '{}' } }
                ]
            },
            { role: 'tool', tool_call_id: 'c1', name: 'lookup_world_bible', content: '{"ok":true}' }
        ]);
        expect(flattened[2]).toEqual({ role: 'assistant', content: '[Called tools: lookup_world_bible]' });
        expect(flattened[3]).toEqual({
            role: 'user',
            content: '[Tool result (lookup_world_bible)]: {"ok":true}'
        });

        const basaltCalls: Array<Record<string, unknown>> = [];
        vi.mocked(callKoboldCPP).mockImplementation(
            async (_a: string, _b: string, _c: string, _d?: boolean, ...rest: unknown[]) => {
                const opts = (rest[rest.length - 1] || {}) as Record<string, unknown>;
                basaltCalls.push({ ...opts });
                if (basaltCalls.length === 1) {
                    return {
                        text: '',
                        tool_calls: [
                            { id: 't1', type: 'function', function: { name: 'lookup_world_bible', arguments: '{"query":"porch"}' } }
                        ]
                    };
                }
                return { text: '<prose_text>Final prose.</prose_text>', tool_calls: [] };
            }
        );

        const makeSession = (provider: 'basalt' | 'openrouter'): AgenticLoopSession => ({
            effectiveProvider: provider,
            prompt: 'Write scene',
            systemPrompt: 'Sys',
            apiKey: 'k',
            model: 'm',
            baseUrl: 'http://127.0.0.1:8081',
            maxTurns: 2,
            onProgress: null,
            isAudioDramaMode: false,
            enrichedOptions: {},
            context: {},
            toolXmlDocumentation: '',
            state: { currentTurn: 1, draftCount: 0, latestDraftProse: '', finalProseResult: '' },
            waitForToolStep: async () => {},
            runLoggedAgenticTurn: async (_t, _p, fn) => fn(() => {})
        });

        const basaltSession = makeSession('basalt');
        await runOpenAiCompatAgenticLoop(basaltSession);
        expect(basaltSession.state.finalProseResult).toBe('Final prose.');
        expect(basaltCalls).toHaveLength(2);
        expect(basaltCalls[0].tools).toBeDefined();
        expect(basaltCalls[1].tools).toBeUndefined();
        expect(basaltCalls[1].tool_choice).toBeUndefined();
        const finalMsgs = basaltCalls[1].messages as Array<{ role: string; tool_calls?: unknown }>;
        expect(finalMsgs.some((m) => m.role === 'tool' || m.tool_calls)).toBe(false);

        const orCalls: Array<Record<string, unknown>> = [];
        vi.mocked(callOpenRouter).mockImplementation(async (_k, _m, _p, _sys, _j, opts) => {
            orCalls.push({ ...(opts as Record<string, unknown>) });
            if (orCalls.length === 1) {
                return {
                    text: '',
                    tool_calls: [
                        { id: 't1', type: 'function', function: { name: 'lookup_world_bible', arguments: '{"query":"porch"}' } }
                    ]
                };
            }
            return { text: '<prose_text>OR prose.</prose_text>', tool_calls: [] };
        });
        const orSession = makeSession('openrouter');
        await runOpenAiCompatAgenticLoop(orSession);
        expect(orCalls[1].tools).toBeDefined();
        expect(orCalls[1].tool_choice).toBe('none');
    });

    it('Issue #2: strips parentheticals, rejects collective crowds, and avoids mutating context.cast during Scene validation', () => {
        expect(stripCharacterStageDirections('Luke Foster (phone)')).toBe('Luke Foster');
        expect(stripCharacterStageDirections('Tammy Aguirre (seen across the street)')).toBe('Tammy Aguirre');
        expect(isCollectiveOrBackgroundName('Kerrytown vendors')).toBe(true);
        expect(isCollectiveOrBackgroundName('Saturday crowd (background)')).toBe(true);
        expect(isCollectiveOrBackgroundName('Luke Foster (phone)')).toBe(false);

        const cast = [{ id: 'C1', name: 'Darren Carr', role: 'Protagonist' }];
        expect(ensureCharacter('Kerrytown vendors', cast)).toBeNull();
        expect(ensureCharacter('Saturday crowd (background)', cast)).toBeNull();
        const luke1 = ensureCharacter('Luke Foster (email)', cast);
        const luke2 = ensureCharacter('Luke Foster (phone)', cast);
        expect(luke1?.name).toBe('Luke Foster');
        expect(luke2).toBe(luke1);
        expect(resolveCharacter('Luke Foster (voicemail)', cast)).toBe(luke1);
        expect(cast).toHaveLength(2);

        const originalCast = [{ id: 'C1', name: 'Darren Carr', role: 'Protagonist' }];
        const val = validateStructuralOutput(
            'Scene Agent',
            {
                scenes: [
                    {
                        number: 1,
                        title: 'Market',
                        pov_character: 'Darren Carr',
                        setting: 'Kerrytown Market',
                        characters_present: ['Darren Carr', 'Luke Foster (phone)', 'Kerrytown vendors'],
                        objective: 'Buy groceries',
                        description: 'Darren shops at the market.'
                    }
                ]
            },
            { cast: originalCast }
        );
        expect(val.errors.some((e) => e.includes('unknown character'))).toBe(false);
        expect(originalCast).toHaveLength(1);
    });

    it('Issue #3: blocks unrevealed secret truths from Lore Extraction and Archivist canonical world facts', async () => {
        const savedLore: unknown[] = [];
        const secretVault = [
            {
                id: 'sec_3',
                title: 'The Mirror',
                truth: 'Megan has been uploading continuously to a four-member group chat with a mirror.',
                status: 'seeded',
                reveal_anchor: { sequence_number: 7 }
            }
        ];
        const storyState = {
            status_quo: 'Suburban house.',
            cast: [{ name: 'Darren' }, { name: 'Megan Brown' }],
            secret_vault: secretVault,
            lore: [
                {
                    topic: 'Sociopolitical Rule: Megan Content Distribution',
                    detail: 'Megan has been uploading continuously to a four-member group chat with a mirror.'
                },
                {
                    topic: 'Geography: Kerrytown Market',
                    detail: 'Saturday market with an espresso counter.'
                }
            ]
        };

        const ctx = {
            getStory: () => storyState,
            setStory: vi.fn((fn: (prev: Record<string, unknown>) => Record<string, unknown>) => {
                const next = fn({ ...storyState });
                savedLore.push(...((next.lore as unknown[]) || []));
                return next;
            }),
            setRagStatus: vi.fn(),
            showToast: vi.fn(),
            retrieveContext: vi.fn(async () => []),
            bumpRagIndexRevision: vi.fn(() => 1),
            getEmbeddingService: vi.fn(() => null),
            getVectorStore: vi.fn(() => null),
            callAI: vi.fn(async () => `<extracted_lore>
  <lore_entry>
    <category>Sociopolitical Rule</category>
    <title>Megan Upload Mirror</title>
    <new_fact>Megan has been uploading continuously to a four-member group chat with a mirror.</new_fact>
  </lore_entry>
  <lore_entry>
    <category>Geography</category>
    <title>Felch Street Bakery</title>
    <new_fact>A bakery on Felch Street opens at 5 a.m.</new_fact>
  </lore_entry>
</extracted_lore>`)
        } as unknown as PipelineRuntimeContext;

        await triggerLoreExtraction(ctx, '<sequences><sequence>Seq 4</sequence></sequences>', 2, 1);
        const topics = savedLore.map((l) => (l as { topic?: string }).topic);
        expect(topics).not.toContain('Sociopolitical Rule: Megan Upload Mirror');
        expect(topics).toContain('Geography: Felch Street Bakery');

        const archivistBlock = formatCanonicalWorldFactsForArchivist(
            storyState as unknown as ContinuityStoryState,
            [{ name: 'Megan Brown' }],
            'Kerrytown Market'
        );
        expect(archivistBlock).toContain('Geography: Kerrytown Market');
        expect(archivistBlock).not.toContain('four-member group chat');
    });

    it('Issue #4: pins SECRET_TRUTH in Archivist selection, matches by secret title, and syncs revealed secrets to POV', async () => {
        const graph = ensureEpistemicGraph({});
        graph.propositions.prop_sec_1_truth = {
            id: 'prop_sec_1_truth',
            subject_id: 'sec_1',
            predicate: 'SECRET_TRUTH',
            object_id: 'world',
            claim_text: 'Four years ago Darren looked at Vanessa at the tailgate.',
            benign_behavioral_tell: '',
            benign_cover_interpretation: '',
            objective_truth: 'TRUE',
            world_valid_from_scene: '0.0',
            world_valid_to_scene: null,
            secret_id: 'sec_1',
            activation_context: [],
            tell_seeded_scenes: []
        };
        for (let i = 0; i < 30; i++) {
            graph.propositions[`prop_em_${i}`] = {
                id: `prop_em_${i}`,
                subject_id: 'char_darren',
                predicate: 'ESTABLISHED_FACT',
                object_id: 'world',
                claim_text: `Emergent fact ${i}`,
                benign_behavioral_tell: '',
                benign_cover_interpretation: '',
                objective_truth: 'TRUE',
                world_valid_from_scene: `3.${i + 1}`,
                world_valid_to_scene: null,
                activation_context: [],
                tell_seeded_scenes: []
            };
        }

        const selected = selectActivePropositionsForPrompt(graph, [{ name: 'Darren' }], { limit: 25 });
        expect(selected.some((p) => p.id === 'prop_sec_1_truth')).toBe(true);

        const vault = [
            {
                id: 'sec_1',
                title: 'Four Years, Not Four Days',
                truth: 'Four years ago Darren looked at Vanessa at the tailgate.',
                status: 'revealed',
                reveal_anchor: { sequence_number: 4 }
            }
        ];
        expect(resolvePropositionMatch('Four Years, Not Four Days', graph, vault)?.id).toBe(
            'prop_sec_1_truth'
        );

        const storyState = {
            story_form: 'novel',
            cast: [{ id: 'C2', name: 'Darren Carr' }, { id: 'C_v', name: 'Vanessa Dhillon' }],
            secret_vault: vault,
            epistemic_graph: graph
        } as unknown as ContinuityStoryState;

        await commitEpistemicSceneDeltas(
            storyState,
            [
                {
                    operation: 'ACQUIRE',
                    holder_id: 'Vanessa Dhillon',
                    new_claim_text: 'Vanessa told Darren aloud about the tailgate.',
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.9,
                    source_type: 'DIRECT_OBSERVATION'
                }
            ],
            '4.1',
            {
                pov_character: 'Darren Carr',
                target_epistemic_deltas: [
                    {
                        holder: 'Darren Carr',
                        proposition_id: 'Four Years, Not Four Days',
                        operation: 'ACQUIRE',
                        to_stance: 'BELIEVES_TRUE',
                        to_confidence: 0.9
                    }
                ]
            }
        );

        const darrenEdge = graph.holds_belief_edges.find(
            (e) =>
                e.proposition_id === 'prop_sec_1_truth' &&
                e.stance === 'BELIEVES_TRUE' &&
                e.acquired_at_scene === '4.1'
        );
        expect(darrenEdge).toBeDefined();
    });

    it('Issue #5: retires blind regex prose scraping so "Erotic" and "Rome" are never seeded as cast', () => {
        const ctx = {
            logPipelineValidation: vi.fn(),
            showToast: vi.fn()
        } as unknown as PipelineRuntimeContext;

        const parsed = parseConceptFoundation({
            ctx,
            conceptOutput: '<genre_classification>Erotic Thriller</genre_classification><status_quo>Darren lives in Ann Arbor while his wife is in Rome.</status_quo>',
            conceptToUse: 'NSFW 18+ Erotic thriller. Darren is a 40 year old man whose wife went to Rome.',
            seriesReturningCast: [],
            allowPlaceholderFallback: false
        });

        expect(parsed.parsedCastCount).toBe(0);
        expect(parsed.startingCast).toEqual([]);
    });

    it('Issue #6: captures surname expansions from <concealed_from> tags in Cast Alias Discovery', () => {
        const candidates = extractArcCharacterNameCandidates(
            '<secret_vault><secret><concealed_from>Darren Carr</concealed_from></secret></secret_vault>'
        );
        expect(candidates).toContain('Darren Carr');

        const castInput: Array<{ name: string; aliases?: string[] }> = [{ name: 'Darren' }];
        const merged = mergeDiscoveredCastAliases(castInput, candidates);
        expect(merged.added).toEqual([{ canonicalName: 'Darren', alias: 'Darren Carr' }]);
        expect(merged.cast[0].aliases).toEqual(['Darren Carr']);
    });
});
