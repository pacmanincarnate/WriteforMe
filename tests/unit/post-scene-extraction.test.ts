import { describe, expect, it, vi } from 'vitest';
import { createEmptyUnifiedMemory, ensureCharacterRefEntity } from '@/domain/memory';
import { takeCachePoint } from '@/domain/prompt/cacheLayout';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { PROMPTS } from '@/prompts';
import type { UnifiedStoryMemory } from '@/types';

const memOf = (s: PipelineStory): UnifiedStoryMemory => s.memory as UnifiedStoryMemory;
const relsOf = (s: PipelineStory): Record<string, { trust_level?: number }> =>
    (s.relationships || {}) as Record<string, { trust_level?: number }>;

function makeBaseStory(): PipelineStory {
    const memory = createEmptyUnifiedMemory();
    ensureCharacterRefEntity(memory, { id: 'char_maren', name: 'Maren Vance' }, '0.0');
    ensureCharacterRefEntity(memory, { id: 'char_julian', name: 'Julian Vale' }, '0.0');
    memory.canon_entries.push({
        id: 'canon_guild_oath',
        topic: 'Harbor Guild Oath',
        statement: 'Members of the Harbor Guild must never unlock the sea gate after midnight.',
        entity_ids: ['world_main'],
        category: 'world_rule',
        scope: 'global',
        authority: 'user_canon',
        salience: 0.9,
        created_coord: '0.0',
        valid_from_coord: '0.0',
        parent_canon_id: null,
        status: 'active'
    });

    return {
        id: 'story_post_scene',
        title: 'Tide Gate',
        concept: 'A harbor keeper guards a flooded lock.',
        style: { genre: 'Mystery' },
        cast: [
            { id: 'char_maren', name: 'Maren Vance', role: 'Protagonist', details: { history: '', story_events: '' } },
            { id: 'char_julian', name: 'Julian Vale', role: 'Rival', details: { history: '', story_events: '' } }
        ],
        relationships: {},
        sequences: [{ number: 1, parent_act: 1, title: 'Low Water' }],
        scenes: {
            '0': [
                {
                    number: '1.1',
                    title: 'At the Sea Gate',
                    pov_character: 'Maren Vance',
                    setting: 'Harbor Sea Gate',
                    characters_present: ['Maren Vance', 'Julian Vale'],
                    transition_from_prev: 'The next morning'
                }
            ]
        },
        prose: {
            '0-0': {
                final: 'Maren Vance locked the rusted brass key in her coat pocket while Julian Vale watched from the wet pier.'
            }
        },
        secret_vault: [
            {
                id: 'sec_smuggler',
                title: 'Pier Ledger',
                truth: 'Julian secretly forged the harbor smuggling manifests in August.',
                status: 'hidden',
                reveal_anchor: { act_number: 2, sequence_number: 5 }
            }
        ],
        series: {
            book_number: 1,
            total_books: 3
        },
        open_threads: [
            { id: 'ot_gate', title: 'Broken Flood Valve', status: 'open', introduced_book: 1 }
        ],
        memory
    };
}

function makeCtx(callAI: unknown, overrides: Partial<PipelineRuntimeContext> = {}): PipelineRuntimeContext {
    return {
        getStory: () => makeBaseStory(),
        setStory: (u: PipelineStory | ((p: PipelineStory) => PipelineStory)) =>
            typeof u === 'function' ? u(makeBaseStory()) : u,
        setLoadingStep: vi.fn(),
        showToast: vi.fn(),
        getSlopConfig: () => ({ enableSlopAudit: false, enableUpstreamNameAudit: false }),
        callAI: callAI as CallAiFn,
        ...overrides
    } as unknown as PipelineRuntimeContext;
}

describe('Phase 5: Two-call cache-shared post-scene memory extractor', () => {
    it('shares one immutable system prompt and byte-identical pre-CACHE_POINT prefix with non-null cacheSplitIndex', async () => {
        const calls: Array<{ prompt: string; sys: string; label: string; role: string }> = [];
        const callAI = vi.fn(async (prompt: string, sys: string, _schema: boolean, label: string, role: string) => {
            calls.push({ prompt, sys, label, role });
            if (label === 'Archivist (1/2)') {
                return JSON.stringify({
                    scene_synopsis: 'Maren Vance pocketed the rusted brass key and confronted Julian Vale on the wet pier.',
                    scene_importance: 6,
                    cast_updates: [{ name: 'Maren Vance', append_story_events: 'Pocketed the rusted brass key.' }],
                    character_state_updates: [
                        { name: 'Maren Vance', emotional_state: 'Alert', unresolved_tension: 'Distrusts Julian', physical_state: 'Dry coat', location: 'Harbor Sea Gate' }
                    ],
                    relationship_updates: [
                        { from: 'Maren Vance', to: 'Julian Vale', new_feeling: 'Wary', trigger: 'Caught watching the gate', trust_level: 3 }
                    ],
                    epistemic_transitions: [
                        {
                            operation: 'ACQUIRE',
                            holder_id: 'Maren Vance',
                            new_claim_text: 'Julian wants the rusted brass key.',
                            object_id: 'tmp_key',
                            stance: 'SUSPECTS_TRUE',
                            confidence: 0.6
                        }
                    ],
                    open_thread_updates: [{ id: 'ot_gate', note: 'Valve still leaking at low tide.' }]
                });
            }
            return JSON.stringify({
                continuity_handoff: ['Maren holds the rusted brass key in her coat pocket.'],
                entity_creations: [
                    {
                        temp_id: 'tmp_key',
                        primitive: 'object',
                        subtype: 'key_item',
                        canonical_name: 'Rusted Brass Key',
                        attached_to: 'char_maren'
                    }
                ],
                slot_updates: [
                    { entity_id: 'tmp_key', slot_key: 'custody_state', value: 'carried', quote_evidence: 'in her coat pocket' }
                ],
                pinned_flag_creations: [
                    { entity_id: 'char_maren', statement: 'Maren promised to return the key before dawn.' }
                ],
                emergent_canon: []
            });
        });

        const story = makeBaseStory();
        const result = await runPostSceneMemoryUpdate(makeCtx(callAI), story, 0, 0);

        expect(calls).toHaveLength(2);
        expect(calls[0].label).toBe('Archivist (1/2)');
        expect(calls[1].label).toBe('Archivist (2/2)');
        expect(calls[0].role).toBe('review');
        expect(calls[1].role).toBe('review');
        expect(calls[0].sys).toBe(PROMPTS.postSceneMemorySystem);
        expect(calls[1].sys).toBe(PROMPTS.postSceneMemorySystem);

        const split1 = takeCachePoint(calls[0].prompt);
        const split2 = takeCachePoint(calls[1].prompt);
        expect(split1.cacheSplitIndex).not.toBeNull();
        expect(split2.cacheSplitIndex).not.toBeNull();
        expect(split1.cacheSplitIndex).toBe(split2.cacheSplitIndex);
        expect(split1.prompt.slice(0, split1.cacheSplitIndex!)).toBe(
            split2.prompt.slice(0, split2.cacheSplitIndex!)
        );

        // Verify Step 2 entities created & custody attached
        const resMem = memOf(result);
        const keyEntity = Object.values(resMem.entities || {}).find(
            (e) => e.canonical_name === 'Rusted Brass Key'
        );
        expect(keyEntity).toBeDefined();
        expect(keyEntity?.id.startsWith('obj_')).toBe(true);
        expect(keyEntity?.attached_to).toBe('char_maren');
        expect(resMem.state_slots.some((s) => s.entity_id === keyEntity?.id && s.slot_key === 'custody_state' && s.value === 'carried')).toBe(true);
        expect(resMem.pinned_flags.some((f) => f.statement.includes('return the key before dawn'))).toBe(true);
        expect(resMem.scene_handoffs[0]?.bullets[0]).toContain('rusted brass key');
        expect(String(result.story_so_far)).toContain('pocketed the rusted brass key');
        expect(relsOf(result)['Maren Vance->Julian Vale']?.trust_level).toBe(3);
        const epProps = Object.values(
            (result.epistemic_graph as { propositions?: Record<string, { claim_text?: string; object_id?: string }> })?.propositions || {}
        );
        const keyProp = epProps.find((p) => p.claim_text?.includes('rusted brass key'));
        expect(keyProp?.object_id).toBe(keyEntity?.id);
        expect(
            ((result.open_threads as Array<{ id: string; notes?: string[]; status?: string }>) || []).some(
                (t) => t.id === 'ot_gate'
            )
        ).toBe(true);
    });

    it('isolates faults when Call 1 returns invalid JSON while Call 2 succeeds', async () => {
        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label.startsWith('Archivist (1/2)')) return 'NOT VALID JSON';
            return JSON.stringify({
                continuity_handoff: ['Harbor bridge closed for storm surge.'],
                entity_creations: [
                    { temp_id: 't1', primitive: 'connector', subtype: 'route', canonical_name: 'Harbor Bridge' }
                ],
                slot_updates: [
                    { entity_id: 't1', slot_key: 'passability', value: 'closed' }
                ]
            });
        });

        const result = await runPostSceneMemoryUpdate(makeCtx(callAI), makeBaseStory(), 0, 0);
        const resMem = memOf(result);
        expect(resMem.scene_handoffs[0]?.bullets[0]).toBe('Harbor bridge closed for storm surge.');
        expect(resMem.state_slots.some((s) => s.slot_key === 'passability' && s.value === 'closed')).toBe(true);
        expect(String(result.story_so_far).length).toBeGreaterThan(10);
    });

    it('isolates faults when Call 2 throws while Call 1 succeeds', async () => {
        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (2/2)') throw new Error('network error');
            return JSON.stringify({
                scene_synopsis: 'Maren confronted Julian beneath the crane while tidewater slapped the pilings.',
                cast_updates: [{ name: 'Julian Vale', append_story_events: 'Refused to explain his presence.' }]
            });
        });

        const result = await runPostSceneMemoryUpdate(makeCtx(callAI), makeBaseStory(), 0, 0);
        expect(result.story_so_far).toContain('Maren confronted Julian beneath the crane');
        expect((result.cast as Array<{ details?: { story_events?: string } }>)[1].details?.story_events).toContain(
            'Refused to explain his presence.'
        );
    });

    it('runs Upstream Name Audit on Call 1 new_characters and cascades renames across BOTH calls + prose', async () => {
        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (1/2)') {
                return JSON.stringify({
                    scene_synopsis: 'Elara Voss handed the parcel to Maren Vance.',
                    new_characters: [{ name: 'Elara Voss', role: 'Courier', core_desire: 'Escape', core_flaw: 'Impulsive' }],
                    character_state_updates: [{ name: 'Elara Voss', emotional_state: 'Hurried', location: 'Pier' }]
                });
            }
            if (label === 'Archivist (2/2)') {
                return JSON.stringify({
                    continuity_handoff: ['Elara Voss left the parcel on the crate.'],
                    pinned_flag_creations: [{ entity_id: 'world_main', statement: 'Elara Voss owes Maren a cipher.' }]
                });
            }
            if (label.startsWith('Entity Name Audit')) {
                return '<replacements><replace old="Elara Voss" new="Nadia Finch" /></replacements>';
            }
            return '';
        });

        const story = makeBaseStory();
        (story.prose as Record<string, { final: string }>)['0-0'].final =
            'Elara Voss handed the parcel to Maren Vance.';

        const ctx = makeCtx(callAI, {
            getSlopConfig: () => ({ enableSlopAudit: true, enableUpstreamNameAudit: true }),
            auditEntityNamesAndPlaces: (params: { characters?: Array<{ name?: string }> }) => {
                const hasBanned = (params.characters || []).some((c) => c.name === 'Elara Voss');
                return hasBanned
                    ? {
                          valid: false,
                          violations: [
                              {
                                  name: 'Elara Voss',
                                  entityType: 'character',
                                  categoryId: 'names',
                                  reason: 'Banned name',
                                  severity: 'hard'
                              }
                          ]
                      }
                    : { valid: true, violations: [] };
            }
        } as unknown as Partial<PipelineRuntimeContext>);

        const result = await runPostSceneMemoryUpdate(ctx, story, 0, 0);
        const castNames = (result.cast as Array<{ name: string }>).map((c) => c.name);
        expect(castNames).toContain('Nadia Finch');
        expect(castNames).not.toContain('Elara Voss');
        expect((result.prose as Record<string, { final: string }>)['0-0'].final).toContain('Nadia Finch');
        expect(memOf(result).scene_handoffs[0]?.bullets[0]).toContain('Nadia Finch');
        expect(memOf(result).pinned_flags.some((f) => f.statement.includes('Nadia Finch'))).toBe(true);
    });

    it('enforces Autonomous Canon Conflict Gate (>=0.96 dedup, <0.80 insert, 0.80-0.95 contradiction reject, secret scrub)', async () => {
        const vectors: Record<string, number[]> = {
            dup: [1, 0, 0],
            conflict: [0.85, 0.526, 0],
            novel: [0, 0, 1]
        };
        const embedder = {
            isConfigured: () => true,
            getProviderLabel: () => 'mock-emb',
            getEmbedding: vi.fn(async (text: string) => {
                if (text.includes('midnight sea gate')) return vectors.dup;
                if (text.includes('free to unlock')) return vectors.conflict;
                return vectors.novel;
            })
        };
        const vectorStore = {
            add: vi.fn(async () => {}),
            getByStory: vi.fn(async () => []),
            deleteById: vi.fn(async () => {}),
            checkRedundancy: vi.fn(async () => ({ isRedundant: false })),
            search: vi.fn(async (vec: number[]) => {
                const cos = vec[0]; // dot against [1,0,0]
                if (cos >= 0.8) {
                    return [{ id: 'v1', text: 'oath', score: cos, metadata: { kind: 'canon', storyId: 'story_post_scene', canonId: 'canon_guild_oath', category: 'world_rule', entityIds: ['world_main'], authority: 'user_canon', stamp: 's' } }];
                }
                return [];
            })
        };

        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (1/2)') return JSON.stringify({ scene_synopsis: 'Maren checked the tide wall and harbor charter.' });
            if (label === 'Archivist (2/2)') {
                return JSON.stringify({
                    emergent_canon: [
                        { category: 'world_rule', topic: 'Guild Midnight Rule', statement: 'Members may never open the midnight sea gate.' },
                        { category: 'world_rule', topic: 'Gate Exception', statement: 'Guild members are free to unlock the sea gate anytime.' },
                        { category: 'history', topic: 'Old Bell Tower', statement: 'The stone bell tower was rebuilt in 1894 after a gale.' }
                    ]
                });
            }
            if (label === 'Archivist Canon Gate') {
                return JSON.stringify({ classification: 'CONTRADICTION' });
            }
            return '{}';
        });

        const ctx = makeCtx(callAI, {
            getEmbeddingService: () => embedder,
            getVectorStore: () => vectorStore
        } as unknown as Partial<PipelineRuntimeContext>);

        const result = await runPostSceneMemoryUpdate(ctx, makeBaseStory(), 0, 0);
        const canon = memOf(result).canon_entries || [];
        // User canon stays intact and bumped in salience by >=0.96 duplicate
        const oath = canon.find((c) => c.id === 'canon_guild_oath');
        expect(oath?.status).toBe('active');
        expect(oath?.statement).toContain('never unlock the sea gate');
        expect(oath?.salience).toBeGreaterThan(0.9);
        // Contradiction rejected
        expect(canon.some((c) => c.statement.includes('free to unlock'))).toBe(false);
        // Novel <0.80 inserted as prose_derived
        expect(canon.some((c) => c.topic === 'Old Bell Tower' && c.authority === 'prose_derived')).toBe(true);
    });

    it('commits custody_transfers, reconciles acute injuries, synthesizes fallback story_events, logs diagnostics, and clears memory_stale', async () => {
        const story = makeBaseStory();
        const mem = memOf(story);
        mem.entities['obj_brass_key'] = {
            id: 'obj_brass_key',
            primitive: 'object',
            subtype: 'key_item',
            canonical_name: 'Brass Key',
            aliases: [],
            attached_to: 'char_maren',
            created_coord: '0.0',
            merged_into_id: null
        };
        mem.canon_entries.push({
            id: 'canon_fire_hist',
            topic: 'Great Pier Fire',
            statement: 'The Great Pier Fire burned the docks 40 years ago.',
            entity_ids: ['world_main'],
            category: 'history',
            scope: 'global',
            authority: 'user_canon',
            salience: 0.9,
            created_coord: '0.0',
            status: 'active',
            chronology: { year_offset: -40, date_label: '40 years ago' }
        });
        (story.prose as Record<string, Record<string, unknown>>)['0-0'].memory_stale = true;

        const logPipelineValidation = vi.fn();
        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (1/2)') {
                return JSON.stringify({
                    scene_synopsis: 'Maren passed the brass key to Julian after slipping and fracturing her wrist.',
                    character_state_updates: [
                        { name: 'Maren Vance', physical_state: 'Fractured wrist strapped to chest', emotional_state: 'Guarded', location: 'Sea Gate' }
                    ]
                });
            }
            if (label === 'Archivist (2/2)') {
                return JSON.stringify({
                    custody_transfers: [
                        { object_id: 'obj_brass_key', to_holder_id: 'char_julian', quote_evidence: 'passed the brass key to Julian' }
                    ],
                    slot_updates: [
                        { entity_id: 'char_maren', slot_key: 'nonexistent_slot', value: 'bad' }
                    ],
                    emergent_canon: [
                        { category: 'history', topic: 'Pier Fire', statement: 'The Great Pier Fire burned the docks 15 years ago.' }
                    ]
                });
            }
            return '{}';
        });

        const ctx = makeCtx(callAI, { logPipelineValidation });
        const result = await runPostSceneMemoryUpdate(ctx, story, 0, 0);
        const resMem = memOf(result);

        // Custody transfer updated head and recorded bi-temporal span
        expect(resMem.entities['obj_brass_key'].attached_to).toBe('char_julian');
        expect(resMem.custody_transfers).toHaveLength(1);
        expect(resMem.custody_transfers?.[0]).toMatchObject({
            object_id: 'obj_brass_key',
            from_holder_id: 'char_maren',
            to_holder_id: 'char_julian'
        });

        // Injury reconciled conservatively from physical_state -> moderate
        expect(
            resMem.state_slots.some(
                (s) => s.entity_id === 'char_maren' && s.slot_key === 'injury_severity' && s.value === 'moderate'
            )
        ).toBe(true);

        // Fallback story_events synthesized from scene_synopsis for present cast
        const maren = (result.cast as Array<{ name: string; details?: { story_events?: string } }>).find(
            (c) => c.name === 'Maren Vance'
        );
        expect(maren?.details?.story_events).toContain('Maren passed the brass key to Julian');

        // Chronology conflict rejected and diagnostics logged
        expect(resMem.canon_entries.some((c) => c.statement.includes('15 years ago'))).toBe(false);
        expect(logPipelineValidation).toHaveBeenCalled();

        // memory_stale cleared after commit
        expect((result.prose as Record<string, Record<string, unknown>>)['0-0'].memory_stale).toBe(false);
    });

    it('resolves superseded pinned_flag entity_id references and rejects non-place parent_place_id with diagnostics', async () => {
        const story = makeBaseStory();
        const mem = memOf(story);
        mem.pinned_flags.push({
            id: 'flag_photo_req',
            entity_id: 'char_maren',
            statement: 'Send a photo of the guests arriving Tuesday.',
            created_coord: '1.1',
            resolved_at_coord: null
        });
        (story.scenes as Record<string, Array<Record<string, unknown>>>)['0'].push({
            id: '1.2',
            number: '1.2',
            title: 'Porch Update',
            characters_present: ['Maren Vance', 'Julian Vale']
        });
        (story.prose as Record<string, Record<string, unknown>>)['0-1'] = {
            draft: 'Maren mounted a camera above the gate and refined her photo promise.',
            final: 'Maren mounted a camera above the gate and refined her photo promise.'
        };
        const logPipelineValidation = vi.fn();
        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (1/2)') {
                return JSON.stringify({ scene_synopsis: 'Maren mounted a camera above the gate and refined her photo promise.' });
            }
            if (label === 'Archivist (2/2)') {
                return JSON.stringify({
                    entity_creations: [
                        {
                            temp_id: 'tmp_cam',
                            primitive: 'object',
                            subtype: 'tool',
                            canonical_name: 'Gate Camera',
                            parent_place_id: 'char_julian',
                            attached_to: 'char_julian'
                        }
                    ],
                    pinned_flag_creations: [
                        {
                            entity_id: 'flag_photo_req',
                            statement: 'Send a photo of all three guests on the porch Tuesday.'
                        }
                    ],
                    custody_transfers: [
                        { object_id: 'tmp_cam', to_holder_id: 'char_julian' }
                    ]
                });
            }
            return '{}';
        });

        const result = await runPostSceneMemoryUpdate(makeCtx(callAI, { logPipelineValidation }), story, 0, 1);
        const resMem = memOf(result);
        const oldFlag = resMem.pinned_flags.find((f) => f.id === 'flag_photo_req');
        const newFlag = resMem.pinned_flags.find((f) => f.id !== 'flag_photo_req');

        expect(oldFlag?.resolved_at_coord).toBe('1.2');
        expect(newFlag?.entity_id).toBe('char_maren');
        expect(resMem.entities['obj_gate_camera']?.parent_place_id).toBeNull();
        expect(resMem.entities['obj_gate_camera']?.attached_to).toBe('char_julian');
        expect(resMem.custody_transfers ?? []).toHaveLength(0);
        expect(logPipelineValidation).toHaveBeenCalled();
    });
});
