import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    WRITING_AGENT_TOOLS,
    callAgenticLoop,
    executeLocalTool,
    isMetaCommentaryText,
    runDraftDiagnostics,
    type LocalToolContext
} from '@/services/llm';

const originalFetch = globalThis.fetch;

afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
});

const jsonResponse = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' }
    });

describe('services/llm executeLocalTool', () => {
    const baseContext: LocalToolContext = {
        sequenceData: { number: 2 },
        sceneNumber: 1,
        currentCoord: '2.1',
        currentScene: {
            number: '2.1',
            title: 'Cellar Audit',
            pov_character: 'Maren Vance',
            exit_hook: 'Wait at the harbor gate.'
        },
        nextScene: {
            number: '2.2',
            title: 'Drydock Inspection',
            setting: 'Drydock Vault',
            entrance_conditions: 'Lantern lit'
        },
        previousScene: {
            title: 'Harbor Arrival',
            setting: 'North Pier',
            characters_present: ['Maren Vance', 'Tomas Kell'],
            exit_hook: 'Wet footprints leading down to the Tide Registry'
        },
        previousSceneProseText: 'Maren locked the grate and descended into the dark corridor.',
        activeCast: [
            { name: 'Maren Vance', id: 'maren' },
            { name: 'Tomas Kell', id: 'tomas' }
        ],
        story: {
            id: 'story_1',
            title: 'The Salt Clock',
            writing_mode: 'novel',
            status_quo: 'Storms have cut Oakhaven off from the mainland.',
            cast: [
                {
                    id: 'maren',
                    name: 'Maren Vance',
                    role: 'Protagonist',
                    core_flaw: 'Distrusts allies',
                    core_desire: 'Expose the forged 1918 tide ledger',
                    details: {
                        deep_profile:
                            'Maren secretly hid the brass cipher inside the cathedral bell.'
                    }
                }
            ],
            character_states: {
                'Maren Vance': {
                    location: 'Tide Registry',
                    emotional_state: 'Guarded vigilance'
                }
            },
            lore: [
                {
                    topic: 'Brass Cipher',
                    detail: 'Maren secretly hid the brass cipher inside the cathedral bell.'
                },
                {
                    topic: 'Tide Registry',
                    detail: 'Oakhaven customs registry built into the sea wall.'
                }
            ],
            continuity_ledger: [
                {
                    key: 'Lantern Oil',
                    value: 'Quarter-full',
                    category: 'inventory',
                    source_scene: '1.2'
                }
            ],
            prose: {
                '0-0': { final: 'Maren checked the brass lantern on the wet slate.' }
            },
            scenes: {
                '0': [{ number: '1.1', title: 'North Pier', pov_character: 'Maren Vance' }]
            },
            secret_vault: [
                {
                    status: 'hidden',
                    title: 'Brass Cipher',
                    truth: 'Maren secretly hid the brass cipher inside the cathedral bell',
                    reveal_anchor: { sequence_number: 6 },
                    cover_story: {
                        character_masks: {
                            'Maren Vance': {
                                apparent_flaw: 'Overworked archivist'
                            }
                        }
                    }
                }
            ]
        }
    };

    it('masks unrevealed secrets in character dossier and world bible queries prior to reveal anchor', async () => {
        expect(WRITING_AGENT_TOOLS.length).toBe(6);

        const charRes = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Maren' },
            { ...baseContext, activeCast: [] }
        )) as {
            ok: boolean;
            current_state: { emotional_state: string };
        };
        expect(charRes.ok).toBe(true);
        expect(charRes.current_state.emotional_state).toBe('Overworked archivist');
        expect(JSON.stringify(charRes)).not.toContain('cathedral bell');

        const loreRes = (await executeLocalTool(
            'lookup_world_bible',
            { query: 'Brass Cipher Tide Registry' },
            baseContext
        )) as {
            ok: boolean;
            entries: Array<{ title: string; content: string }>;
        };
        expect(loreRes.ok).toBe(true);
        expect(loreRes.entries.length).toBeGreaterThan(0);
        expect(JSON.stringify(loreRes)).not.toContain('cathedral bell');
    });

    it('reads earlier scenes, searches story record, checks upcoming scene, and draws complications', async () => {
        const earlier = await executeLocalTool(
            'read_earlier_scene',
            { scene_coord: '1.1', excerpt_focus: 'ending' },
            baseContext
        );
        expect(earlier.ok).toBe(true);
        expect(String(earlier.prose_excerpt)).toContain('brass lantern');

        const record = (await executeLocalTool(
            'search_story_record',
            { query: 'Lantern', entity: 'Lantern' },
            baseContext
        )) as { ok: boolean; continuity_facts: Array<{ key: string; value: string }> };
        expect(record.ok).toBe(true);
        expect(record.continuity_facts[0].value).toContain('Lantern Oil');

        const upcoming = await executeLocalTool(
            'check_upcoming_scene',
            { aspect: 'both' },
            baseContext
        );
        expect(upcoming.ok).toBe(true);
        expect(String(upcoming.stop_before)).toContain('2.2');

        const comp = await executeLocalTool(
            'draw_scene_complication',
            { kind: 'status_flip', context_hint: 'Vault interrogation' },
            baseContext
        );
        expect(comp.ok).toBe(true);
        expect(comp.kind).toBe('status_flip');
        expect(String(comp.complication).length).toBeGreaterThan(10);

        const unknown = await executeLocalTool('nonexistent_tool', {}, baseContext);
        expect(unknown.ok).toBe(false);
    });

    it('runs deterministic draft diagnostics for novel anti-patterns and audio drama formatting rules', () => {
        const clinicalNovel = runDraftDiagnostics(
            'His cortisol spiked sharply as he stood three steps ahead in the dim limestone hallway.',
            baseContext
        );
        expect(clinicalNovel).toContain('<author_self_check>');
        expect(clinicalNovel).toContain('cortisol');

        const audioDrama = runDraftDiagnostics(
            'Maren Vance: (whispering) [steps to the door] <angry>Keep your voice down.</angry>',
            {
                ...baseContext,
                writing_mode: 'audio_drama',
                story: { ...baseContext.story, writing_mode: 'audio_drama' }
            }
        );
        expect(audioDrama).toContain('Audio Drama Format:');
    });
});

describe('services/llm callAgenticLoop', () => {
    it('executes Gemini multi-turn function calls through Two-Stage XML and logs turns', async () => {
        let turnCount = 0;
        globalThis.fetch = vi.fn<typeof fetch>(async () => {
            turnCount++;
            if (turnCount === 1) {
                return jsonResponse({
                    candidates: [
                        {
                            content: {
                                parts: [
                                    {
                                        functionCall: {
                                            name: 'check_upcoming_scene',
                                            args: { aspect: 'boundary' }
                                        }
                                    }
                                ]
                            }
                        }
                    ]
                });
            }
            if (turnCount === 2) {
                return jsonResponse({
                    candidates: [
                        {
                            content: {
                                parts: [
                                    {
                                        text: '<draft_prose>Maren set the lamp on the wet slate and opened the ledger.</draft_prose>'
                                    }
                                ]
                            }
                        }
                    ]
                });
            }
            return jsonResponse({
                candidates: [
                    {
                        content: {
                            parts: [{ text: '<publish_draft/>' }]
                        }
                    }
                ]
            });
        });

        let loggedEntries: Record<string, unknown>[] = [];
        const result = await callAgenticLoop({
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            apiKey: 'gem-key',
            prompt: 'Draft scene 2.1',
            systemPrompt: 'Literary style',
            options: {
                toolDelayMs: 0,
                onPromptLog: (updater) => {
                    loggedEntries = updater(loggedEntries);
                }
            }
        });

        expect(result.prose).toBe('Maren set the lamp on the wet slate and opened the ledger.');
        expect(result.turnsCompleted).toBe(3);
        expect(loggedEntries).toHaveLength(3);
        expect(loggedEntries[0].status).toBe('success');
    });

    it('falls back from OpenAI native tool error to XML tool call and guards meta-commentary', async () => {
        expect(isMetaCommentaryText('Let me check my draft is at target')).toBe(true);
        expect(isMetaCommentaryText('Maren unlatched the brass lantern beside the quay.')).toBe(
            false
        );

        let callIdx = 0;
        const draftedText =
            'Maren held the salted parchment to the flame. "Look at the ledger margin," she whispered, pressing her thumb over the scraped ink.';
        globalThis.fetch = vi.fn<typeof fetch>(async () => {
            callIdx++;
            if (callIdx === 1) {
                return jsonResponse(
                    { error: { message: 'tools parameter unrecognized in schema' } },
                    400
                );
            }
            if (callIdx === 2) {
                return jsonResponse({
                    choices: [
                        {
                            message: {
                                content: `<tool_call name="draw_scene_complication">${JSON.stringify({
                                    kind: 'interruption'
                                })}</tool_call>\n<draft_prose>${draftedText}</draft_prose>`
                            }
                        }
                    ]
                });
            }
            return jsonResponse({
                choices: [
                    {
                        message: {
                            content: 'Let me check author_self_check dialogue percentage now.'
                        }
                    }
                ]
            });
        });

        const res = await callAgenticLoop({
            provider: 'koboldcpp',
            model: 'local-gguf',
            baseUrl: 'http://localhost:5001',
            prompt: 'Write scene',
            systemPrompt: 'System',
            maxTurns: 4,
            options: { toolDelayMs: 0 }
        });

        expect(res.prose).toBe(draftedText);
    });

    it('runs OpenRouter native tool_calls with story-scoped sessionId and <prose_text>', async () => {
        const bodies: Array<Record<string, unknown>> = [];
        let turn = 0;
        globalThis.fetch = vi.fn<typeof fetch>(async (url, init) => {
            if (String(url).includes('/endpoints')) {
                return jsonResponse({ data: { endpoints: [] } });
            }
            turn++;
            bodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
            if (turn === 1) {
                return jsonResponse({
                    choices: [
                        {
                            message: {
                                role: 'assistant',
                                content: null,
                                tool_calls: [
                                    {
                                        id: 'call_1',
                                        type: 'function',
                                        function: {
                                            name: 'lookup_world_bible',
                                            arguments: JSON.stringify({ query: 'Tide Registry' })
                                        }
                                    }
                                ]
                            }
                        }
                    ]
                });
            }
            return jsonResponse({
                choices: [
                    {
                        message: {
                            role: 'assistant',
                            content:
                                '<prose_text>"Where is the ledger?" Maren asked beside the damp stone gate.</prose_text>'
                        }
                    }
                ]
            });
        });

        const res = await callAgenticLoop({
            provider: 'openrouter',
            model: 'deepseek/deepseek-chat',
            apiKey: 'or-key',
            prompt: 'Write scene',
            systemPrompt: 'System',
            context: { story: { id: 'story_salt' } },
            options: { toolDelayMs: 0, disableSmartRouting: true }
        });

        expect(res.prose).toBe('"Where is the ledger?" Maren asked beside the damp stone gate.');
        expect(res.turnsCompleted).toBe(2);
        expect(bodies[0].session_id).toBe('ep:story_salt:prose:deepseek_deepseek-chat');
    });
});
