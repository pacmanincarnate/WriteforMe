import { describe, expect, it } from 'vitest';
import { ensureEpistemicGraph } from '@/domain/continuity/epistemicGraph';
import { repairEntityIds } from '@/domain/continuity/entityIds';
import { applyWorldUpdates } from '@/domain/continuity/worldUpdates';
import { lockCastField } from '@/domain/cast/canonicalCast';
import { executeLocalTool } from '@/services/llm/tools';

describe('epistemic_graph deduplication & shadow store retirement', () => {
    it('ensureEpistemicGraph does not serialize first_order_edges or provenance_log aliases', () => {
        const story = {
            cast: [
                {
                    id: 'char_elena_vance',
                    name: 'Elena Vance',
                    role: 'Protagonist',
                    core_lie: 'I must solve every mystery alone.',
                    core_truth: 'Trusting allies makes us stronger.'
                }
            ],
            secret_vault: [],
            relationships: {}
        };

        const graph = ensureEpistemicGraph(story);
        const serialized = JSON.stringify(graph);

        expect(serialized).not.toContain('"first_order_edges"');
        expect(serialized).not.toContain('"provenance_log"');
        expect(Array.isArray(graph.holds_belief_edges)).toBe(true);
        expect(Array.isArray(graph.cascade_log)).toBe(true);
    });

    it('repairEntityIds remaps legacy prop_core_lie_char_<slug> and prop_truth_needed_char_<slug> into canonical IDs without duplicating root propositions', () => {
        const cast = [
            {
                id: 'char_elena_vance',
                name: 'Elena Vance',
                role: 'Protagonist',
                core_lie: 'I must solve every mystery alone.',
                core_truth: 'Trusting allies makes us stronger.'
            }
        ];

        const legacyLieId = 'prop_core_lie_char_elena';
        const canonicalLieId = 'prop_core_lie_char_elena_vance';
        const legacyTruthId = 'prop_truth_needed_char_elena';
        const canonicalTruthId = 'prop_truth_needed_char_elena_vance';

        const graph = {
            entities: {
                char_elena_vance: { id: 'char_elena_vance', name: 'Elena Vance' }
            },
            propositions: {
                [legacyLieId]: {
                    id: legacyLieId,
                    subject_id: 'char_elena',
                    predicate: 'BELIEVES_CORE_LIE',
                    object_id: 'char_elena',
                    claim_text: 'Old lie text',
                    since_scene: '1.1',
                    last_reaffirmed_scene: '1.2'
                },
                [canonicalLieId]: {
                    id: canonicalLieId,
                    subject_id: 'char_elena_vance',
                    predicate: 'BELIEVES_CORE_LIE',
                    object_id: 'char_elena_vance',
                    claim_text: 'I must solve every mystery alone.',
                    since_scene: '0.0',
                    last_reaffirmed_scene: '1.1'
                },
                [legacyTruthId]: {
                    id: legacyTruthId,
                    subject_id: 'char_elena',
                    predicate: 'NEEDS_CORE_TRUTH',
                    object_id: 'char_elena',
                    claim_text: 'Trusting allies makes us stronger.',
                    since_scene: '1.3',
                    last_reaffirmed_scene: '2.1'
                }
            } as Record<
                string,
                {
                    id: string;
                    subject_id: string;
                    predicate: string;
                    object_id: string;
                    claim_text: string;
                    since_scene?: string;
                    last_reaffirmed_scene?: string;
                }
            >,
            holds: [
                {
                    id: 'hb_lie_old',
                    holder_id: 'char_elena',
                    proposition_id: legacyLieId,
                    stance: 'TRUE',
                    acquired_at_scene: '1.1',
                    invalidated_at_scene: null
                },
                {
                    id: 'hb_lie_new',
                    holder_id: 'char_elena_vance',
                    proposition_id: canonicalLieId,
                    stance: 'TRUE',
                    acquired_at_scene: '0.0',
                    invalidated_at_scene: null
                },
                {
                    id: 'hb_truth_old',
                    holder_id: 'char_elena',
                    proposition_id: legacyTruthId,
                    stance: 'UNAWARE',
                    acquired_at_scene: '1.3',
                    invalidated_at_scene: null
                }
            ],
            secondOrder: [
                {
                    id: 'sob_char_elena_char_elena',
                    observer_id: 'char_elena',
                    target_agent_id: 'char_elena_vance',
                    proposition_id: legacyTruthId,
                    assumed_stance: 'UNAWARE',
                    acquired_at_scene: '1.3',
                    invalidated_at_scene: null
                }
            ],
            cascadeLog: [
                {
                    scene: '1.2',
                    proposition_id: legacyLieId,
                    affected_proposition_ids: [legacyLieId, legacyTruthId]
                }
            ]
        };

        const repaired = repairEntityIds(graph, cast);

        expect(graph.propositions[legacyLieId]).toBeUndefined();
        expect(graph.propositions[legacyTruthId]).toBeUndefined();
        expect(graph.propositions[canonicalLieId]).toBeDefined();
        expect(graph.propositions[canonicalTruthId]).toBeDefined();
        expect(
            (graph.propositions[canonicalLieId] as { last_reaffirmed_scene?: string })
                .last_reaffirmed_scene
        ).toBe('1.2');

        expect(repaired.holds.every((e) => e.proposition_id !== legacyLieId)).toBe(true);
        expect(repaired.holds.every((e) => e.proposition_id !== legacyTruthId)).toBe(true);
        expect(repaired.holds.filter((e) => e.proposition_id === canonicalLieId)).toHaveLength(1);
        expect(repaired.holds.filter((e) => e.proposition_id === canonicalTruthId)).toHaveLength(1);

        expect(repaired.secondOrder.every((e) => e.proposition_id !== legacyTruthId)).toBe(true);
        expect(graph.cascadeLog[0].proposition_id).toBe(canonicalLieId);
        expect(graph.cascadeLog[0].affected_proposition_ids).toEqual([
            canonicalLieId,
            canonicalTruthId
        ]);

        // Subsequent ensureEpistemicGraph must not mint duplicate root lies/truths
        const story = {
            cast,
            secret_vault: [],
            epistemic_graph: {
                version: 1,
                entities: graph.entities,
                propositions: graph.propositions,
                holds_belief_edges: repaired.holds,
                second_order_edges: repaired.secondOrder,
                cascade_log: graph.cascadeLog
            }
        };
        const ensured = ensureEpistemicGraph(story);
        const propIds = Object.keys(ensured.propositions);
        expect(propIds.filter((id) => id.startsWith('prop_core_lie_'))).toEqual([canonicalLieId]);
        expect(propIds.filter((id) => id.startsWith('prop_truth_needed_'))).toEqual([
            canonicalTruthId
        ]);
    });

    it('applyWorldUpdates updates char.core_desire (respecting field locks), avoids details.history->core_flaw fallback, and writes zero shadow stores', () => {
        const storyBase = {
            cast: [
                {
                    id: 'char_elena',
                    name: 'Elena Vance',
                    role: 'Protagonist',
                    core_desire: 'Find the missing ledger',
                    details: { history: 'Former archivist', story_events: '', evolution: '' }
                },
                {
                    id: 'char_marcus',
                    name: 'Marcus Cole',
                    role: 'Antagonist',
                    core_desire: 'Protect the syndicate',
                    details: { history: 'Ex-inspector', story_events: '', evolution: '' }
                }
            ],
            lore: [],
            relationships: {},
            continuity_ledger: [],
            character_states: {}
        };
        const lockedStory = {
            ...storyBase,
            user_edited: lockCastField(undefined, storyBase.cast[1], 'core_desire')
        };

        const next = applyWorldUpdates(
            lockedStory,
            {
                cast_updates: [
                    { name: 'Elena Vance', update_goals: 'Expose the harbor conspiracy' },
                    { name: 'Marcus Cole', update_goals: 'Should be blocked by lock' }
                ],
                new_characters: [
                    {
                        name: 'Sora Lin',
                        role: 'Ally',
                        description: 'Dockyard smuggler with a quiet past.'
                    }
                ]
            },
            [],
            1,
            2
        );

        const elena = next.cast?.find((c) => c.name === 'Elena Vance');
        const marcus = next.cast?.find((c) => c.name === 'Marcus Cole');
        const sora = next.cast?.find((c) => c.name === 'Sora Lin') as
            | { core_flaw?: string; details?: Record<string, unknown> }
            | undefined;

        expect(elena?.core_desire).toBe('Expose the harbor conspiracy');
        expect((elena?.details as Record<string, unknown> | undefined)?.goals).toBeUndefined();
        expect(marcus?.core_desire).toBe('Protect the syndicate');
        expect(sora?.core_flaw).toBe('Unspecified flaw');
        expect((sora?.details as Record<string, unknown> | undefined)?.goals).toBeUndefined();

        expect((next as Record<string, unknown>).knowledge_graph).toBeUndefined();
        expect((next as Record<string, unknown>).event_log).toBeUndefined();
    });

    it('query_archivist resolves cast, relationships, lore, ledger facts, and story_memory scenes without knowledge_graph or event_log', () => {
        const story = {
            cast: [
                {
                    id: 'char_elena',
                    name: 'Elena Vance',
                    role: 'Protagonist',
                    archetype: 'Reluctant Detective',
                    core_desire: 'Uncover the truth',
                    core_flaw: 'Paranoia'
                }
            ],
            relationships: {
                'Elena Vance->Marcus Cole': {
                    current: 'Deeply suspicious',
                    history: [{ chapter: 'Act 1, Scene 1', change: 'Caught him burning files' }]
                }
            },
            lore: [
                {
                    topic: 'Harbor Signal Tower',
                    detail: 'Old beacon used by smugglers during fog.'
                }
            ],
            continuity_ledger: [
                {
                    key: 'Elena Vance injury',
                    value: 'Sprained left wrist at the Harbor Signal Tower',
                    category: 'Injury',
                    source_scene: 'Scene 1.1',
                    status: 'active'
                }
            ],
            story_memory: {
                acts: {},
                sequences: {},
                scenes: {
                    '1-1': {
                        key: '1-1',
                        seqIdx: 1,
                        sceneIdx: 1,
                        sceneNumber: '1.1',
                        title: 'Fog on the Pier',
                        synopsis:
                            'Elena Vance discovered the burned ledger at the Harbor Signal Tower.',
                        updatedAt: 1
                    }
                }
            },
            secret_vault: []
        };

        const result = executeLocalTool(
            'query_archivist',
            { query: 'Harbor Signal Tower', focus_entity: 'Elena Vance' },
            { story, activeCast: story.cast }
        );

        const groundTruth = result.historical_ground_truth as Record<string, unknown>;
        expect(groundTruth).toBeDefined();
        expect(Array.isArray(groundTruth.entities)).toBe(true);
        expect((groundTruth.entities as Array<{ name: string }>).some((e) => e.name === 'Elena Vance')).toBe(
            true
        );
        expect(Array.isArray(groundTruth.relationships)).toBe(true);
        expect(
            (groundTruth.relationships as Array<{ from: string; to: string }>).some(
                (r) => r.from === 'Elena Vance' && r.to === 'Marcus Cole'
            )
        ).toBe(true);
        expect(Array.isArray(groundTruth.recent_events)).toBe(true);
        expect(
            (groundTruth.recent_events as Array<{ scene: string; summary: string }>).some(
                (ev) => ev.scene === '1.1' && ev.summary.includes('Harbor Signal Tower')
            )
        ).toBe(true);
        expect(Array.isArray(groundTruth.continuity_facts)).toBe(true);
        expect((groundTruth.continuity_facts as Array<unknown>).length).toBeGreaterThan(0);
        expect(Array.isArray(groundTruth.world_lore)).toBe(true);
        expect((groundTruth.world_lore as Array<unknown>).length).toBeGreaterThan(0);
    });
});
