import { describe, expect, it } from 'vitest';
import { migrateStoryToSequences } from '@/domain/lifecycle';

describe('Canonical Story Migration: migrateStoryToSequences', () => {
    it('folds legacy story fields, scene cast_names, character_states, and event_log into canonical schema', () => {
        const legacy = {
            id: 'leg_canon_1',
            title: 'Harbor Fog',
            narrator_voice_profile: 'Warm, unhurried baritone.',
            characters: [
                {
                    id: 'C1',
                    name: 'Elena',
                    role: 'Protagonist',
                    vocal_profile: 'Crisp alto',
                    user_edited_cadence: true,
                    details: { deep_profile: '<first_person_interview>I keep watch.' }
                }
            ],
            character_states: {
                Elena: {
                    name: 'Elena',
                    role: 'Protagonist',
                    physical_state: 'Alert',
                    emotional_state: 'Guarded',
                    goals: 'Find the seal',
                    vocal_cadence: 'Crisp alto'
                }
            },
            sequences: [
                {
                    number: 1,
                    parent_act: 1,
                    title: 'Seq 1',
                    scenes: [
                        { number: '1.1', title: 'Pier', cast_names: ['Elena'] }
                    ]
                }
            ],
            scenes: {
                '0': [
                    { number: '1.1', title: 'Pier', cast_names: ['Elena'] }
                ]
            },
            bridge_scenes: [
                { number: '1.2', title: 'Bridge', cast_names: ['Elena'] }
            ],
            knowledge_graph: { nodes: [{ id: 'n1' }], edges: [] },
            graph_edges: [{ from: 'a', to: 'b' }],
            event_log: [
                {
                    id: 'evt_1',
                    scene_id: '1.1',
                    sequence: 0,
                    scene: 0,
                    summary: 'Elena spotted the forged manifest on the pier.'
                }
            ]
        };

        const migrated = migrateStoryToSequences(legacy) as unknown as Record<string, unknown>;

        // characters -> cast
        expect(migrated.characters).toBeUndefined();
        expect(Array.isArray(migrated.cast)).toBe(true);
        expect((migrated.cast as Array<Record<string, unknown>>)[0].name).toBe('Elena');
        expect((migrated.cast as Array<Record<string, unknown>>)[0].vocal_cadence).toBe('Crisp alto');

        // narrator_voice_profile -> narrator_vocal_cadence
        expect(migrated.narrator_voice_profile).toBeUndefined();
        expect(migrated.narrator_vocal_cadence).toBe('Warm, unhurried baritone.');

        // character_states stripped of goals and vocal_cadence
        const elenaState = (migrated.character_states as Record<string, Record<string, unknown>>).Elena;
        expect(elenaState.goals).toBeUndefined();
        expect(elenaState.vocal_cadence).toBeUndefined();

        // scene.cast_names -> scene.characters_present across sequences[].scenes[], scenes[], and bridge_scenes[]
        const seqScene = ((migrated.sequences as Array<Record<string, unknown>>)[0].scenes as Array<Record<string, unknown>>)[0];
        expect(seqScene.cast_names).toBeUndefined();
        expect(seqScene.characters_present).toEqual(['Elena']);

        const mapScene = ((migrated.scenes as Record<string, Array<Record<string, unknown>>>)['0'])[0];
        expect(mapScene.cast_names).toBeUndefined();
        expect(mapScene.characters_present).toEqual(['Elena']);

        const bridgeScene = (migrated.bridge_scenes as Array<Record<string, unknown>>)[0];
        expect(bridgeScene.cast_names).toBeUndefined();
        expect(bridgeScene.characters_present).toEqual(['Elena']);

        // story_memory.scenes backfilled from event_log; legacy graph/event fields deleted
        const storyMemory = migrated.story_memory as { scenes: Record<string, { synopsis: string }> };
        expect(storyMemory.scenes['0-0']?.synopsis).toContain('Elena spotted the forged manifest');
        expect(migrated.knowledge_graph).toBeUndefined();
        expect(migrated.event_log).toBeUndefined();
        expect(migrated.graph_edges).toBeUndefined();
    });

    it('merges duplicate alias cast members and remaps character_states, relationships, scenes, and epistemic_graph', () => {
        const legacy = {
            id: 'leg_dup_cast',
            title: 'Senate Shadow',
            cast: [
                {
                    id: 'C1',
                    name: 'Vice President Miller',
                    role: 'Antagonist',
                    vocal_cadence: 'Measured baritone',
                    user_edited_cadence: true,
                    voice_seed: 12345,
                    details: { history: '' }
                },
                {
                    id: 'C2',
                    name: 'Elena Vance',
                    role: 'Protagonist',
                    vocal_cadence: 'Crisp alto',
                    voice_seed: 54321
                },
                {
                    id: 'C3',
                    name: 'Miller',
                    role: 'Supporting',
                    vocal_cadence: 'Rough tenor',
                    voice_seed: 99999,
                    details: { history: 'Former senator from Ohio.' },
                    story_events: ['1.2: Signed the decree']
                }
            ],
            character_states: {
                Miller: {
                    name: 'Miller',
                    role: 'Supporting',
                    physical_state: 'Exhausted',
                    emotional_state: 'Defensive',
                    location: 'Bunker'
                }
            },
            relationships: {
                'Miller->Elena Vance': {
                    current: 'Suspicious',
                    trust_level: 3,
                    history: [{ chapter: 'Act 1, Scene 1', change: 'Met in corridor' }]
                }
            },
            sequences: [
                {
                    number: 1,
                    parent_act: 1,
                    title: 'Seq 1',
                    scenes: [
                        {
                            number: '1.1',
                            title: 'Briefing',
                            characters_present: ['Miller', 'Elena Vance']
                        }
                    ]
                }
            ],
            scenes: {
                '0': [
                    {
                        number: '1.1',
                        title: 'Briefing',
                        characters_present: ['Vice President Miller', 'Miller']
                    }
                ]
            },
            epistemic_graph: {
                entities: {
                    char_c1: { id: 'char_c1', name: 'Vice President Miller', type: 'character', status: 'active' },
                    char_c2: { id: 'char_c2', name: 'Elena Vance', type: 'character', status: 'active' },
                    char_c3: { id: 'char_c3', name: 'Miller', type: 'character', status: 'active' }
                },
                propositions: {
                    prop_leak: {
                        id: 'prop_leak',
                        subject_id: 'char_c3',
                        predicate: 'ACTED_IN',
                        object_id: 'char_c2',
                        claim_text: 'Miller leaked the memo.',
                        objective_truth: 'TRUE'
                    }
                },
                holds_belief_edges: [
                    {
                        id: 'hb_c3_leak',
                        holder_id: 'char_c3',
                        proposition_id: 'prop_leak',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.9,
                        acquired_at_scene: '1.1',
                        invalidated_at_scene: null
                    }
                ],
                second_order_edges: [],
                cascade_log: []
            }
        };

        const migrated = migrateStoryToSequences(legacy) as unknown as Record<string, unknown>;
        const cast = migrated.cast as Array<Record<string, unknown>>;
        expect(cast).toHaveLength(2);
        const miller = cast.find((c) => c.name === 'Vice President Miller');
        expect(miller).toBeDefined();
        expect(miller?.id).toBe('C1');
        expect(miller?.vocal_cadence).toBe('Measured baritone');
        expect(miller?.voice_seed).toBe(12345);
        expect(miller?.aliases).toContain('Miller');
        expect((miller?.details as Record<string, unknown>)?.history).toBe('Former senator from Ohio.');
        expect(miller?.story_events).toEqual(['1.2: Signed the decree']);

        const states = migrated.character_states as Record<string, Record<string, unknown>>;
        expect(states.Miller).toBeUndefined();
        expect(states['Vice President Miller']?.physical_state).toBe('Exhausted');
        expect(states['Vice President Miller']?.location).toBe('Bunker');

        const rels = migrated.relationships as Record<string, Record<string, unknown>>;
        expect(rels['Miller->Elena Vance']).toBeUndefined();
        expect(rels['Vice President Miller->Elena Vance']?.current).toBe('Suspicious');

        const seqScene = ((migrated.sequences as Array<Record<string, unknown>>)[0].scenes as Array<Record<string, unknown>>)[0];
        expect(seqScene.characters_present).toEqual(['Vice President Miller', 'Elena Vance']);

        const mapScene = ((migrated.scenes as Record<string, Array<Record<string, unknown>>>)['0'])[0];
        expect(mapScene.characters_present).toEqual(['Vice President Miller']);

        const graph = migrated.epistemic_graph as {
            entities: Record<string, unknown>;
            propositions: Record<string, { subject_id: string }>;
            holds_belief_edges: Array<{ holder_id: string; invalidated_at_scene: string | null }>;
        };
        expect(graph.entities.char_c3).toBeUndefined();
        expect(graph.propositions.prop_leak.subject_id).toBe('char_c1');
        expect(graph.holds_belief_edges.some((e) => e.holder_id === 'char_c1' && e.invalidated_at_scene === null)).toBe(true);
        expect(graph.holds_belief_edges.some((e) => e.holder_id === 'char_c3')).toBe(false);
    });

    it('prunes unresolvable collective relationships and expands/merges composite relationship keys', () => {
        const legacy = {
            id: 'leg_rels',
            title: 'The Manor',
            cast: [
                { id: 'C1', name: 'Pac' },
                { id: 'C2', name: 'Brittany Cox' },
                { id: 'C3', name: 'Riko Tanaka' },
                { id: 'C4', name: 'Jade Cross' }
            ],
            relationships: {
                'The Six Women->Pac': { current: 'Wary', history: [] },
                'Jade Cross->The Household Women': { current: 'Protective', history: [] },
                'Brittany Cox->Pac': {
                    current: 'Guarded',
                    trust_level: 7,
                    hidden_tension: 'none',
                    history: [{ chapter: 'Act 1, Scene 1', change: 'Initial distrust' }]
                },
                'Brittany Cox and Riko Tanaka->Pac': {
                    current: 'Conspiring',
                    trust_level: null,
                    hidden_tension: 'Secret debt',
                    history: [{ chapter: 'Act 1, Scene 2', change: 'Shared a glance' }]
                }
            }
        };

        const migrated = migrateStoryToSequences(legacy) as unknown as {
            relationships: Record<string, { current: string; trust_level?: number; hidden_tension?: string; history: unknown[] }>;
        };
        expect(migrated.relationships['The Six Women->Pac']).toBeUndefined();
        expect(migrated.relationships['Jade Cross->The Household Women']).toBeUndefined();
        expect(migrated.relationships['Brittany Cox and Riko Tanaka->Pac']).toBeUndefined();

        expect(migrated.relationships['Brittany Cox->Pac']).toBeDefined();
        expect(migrated.relationships['Brittany Cox->Pac'].trust_level).toBe(7);
        expect(migrated.relationships['Brittany Cox->Pac'].hidden_tension).toBe('Secret debt');
        expect(migrated.relationships['Brittany Cox->Pac'].history).toHaveLength(2);

        expect(migrated.relationships['Riko Tanaka->Pac']).toBeDefined();
        expect(migrated.relationships['Riko Tanaka->Pac'].current).toBe('Conspiring');
        expect(migrated.relationships['Riko Tanaka->Pac'].hidden_tension).toBe('Secret debt');
    });

    it('backfills persistence on legacy continuity_ledger entries and deduplicates active epistemic belief edges', () => {
        const legacy = {
            id: 'leg_ledger_epi',
            title: 'Rainy Harbor',
            cast: [{ id: 'C1', name: 'Elena Vance' }],
            continuity_ledger: [
                { category: 'Appearance', key: 'Shirt', detail: 'Wearing a soaked white dress shirt', status: 'active' },
                { category: 'Backstory', key: 'Birthplace', detail: 'Born in Prague', status: 'active' }
            ],
            epistemic_graph: {
                entities: {
                    c1: { id: 'c1', name: 'Elena Vance', type: 'character', status: 'active' }
                },
                propositions: {
                    prop_alibi: {
                        id: 'prop_alibi',
                        subject_id: 'c1',
                        predicate: 'KNOWS',
                        object_id: 'c1',
                        claim_text: 'The alibi is forged.',
                        objective_truth: 'TRUE'
                    }
                },
                holds_belief_edges: [
                    {
                        id: 'hb_1',
                        holder_id: 'c1',
                        proposition_id: 'prop_alibi',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.8,
                        acquired_at_scene: '1.1',
                        invalidated_at_scene: null
                    },
                    {
                        id: 'hb_2',
                        holder_id: 'c1',
                        proposition_id: 'prop_alibi',
                        stance: 'BELIEVES_FALSE',
                        confidence: 0.9,
                        acquired_at_scene: '2.1',
                        invalidated_at_scene: null
                    }
                ],
                second_order_edges: [],
                cascade_log: []
            }
        };

        const migrated = migrateStoryToSequences(legacy) as unknown as {
            continuity_ledger?: unknown;
            memory: {
                version: number;
                pinned_flags: Array<{ statement: string }>;
                canon_entries: Array<{ topic?: string; statement: string }>;
            };
            epistemic_graph: {
                holds_belief_edges: Array<{
                    id: string;
                    holder_id: string;
                    proposition_id: string;
                    stance: string;
                    invalidated_at_scene: string | null;
                }>;
            };
        };

        expect(migrated.continuity_ledger).toBeUndefined();
        expect(migrated.memory.version).toBe(1);
        expect(migrated.memory.pinned_flags.some((f) => f.statement.includes('Shirt'))).toBe(true);
        expect(migrated.memory.pinned_flags.some((f) => f.statement.includes('Birthplace'))).toBe(true);

        const activeAlibiEdges = migrated.epistemic_graph.holds_belief_edges.filter(
            (e) => e.holder_id === 'c1' && e.proposition_id === 'prop_alibi' && !e.invalidated_at_scene
        );
        expect(activeAlibiEdges).toHaveLength(1);
        expect(activeAlibiEdges[0].stance).toBe('BELIEVES_FALSE');
    });
});
