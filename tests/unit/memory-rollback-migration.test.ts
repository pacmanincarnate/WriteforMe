import { describe, expect, it } from 'vitest';
import {
    commitEpistemicSceneDeltas,
    ensureEpistemicGraph,
    resolveEntityDisplayName,
    resolveEntityId,
    type EpistemicGraph
} from '@/domain/continuity';
import { buildRolledBackStoryState, hydrateStoredStory } from '@/domain/lifecycle';
import {
    commitPinnedFlag,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    migrateLegacyStoryToUnifiedMemory,
    resolveOrCreateEntity,
    rollbackMemoryForSingleScene,
    truncateMemoryFromCoord
} from '@/domain/memory';
import type { LegacyMigratableStory } from '@/domain/memory';

describe('Phase 2 — Unified GESM Spine, Atomic Rollback & Legacy Migration', () => {
    it('preserves non-character entity ID prefixes and resolves unified memory entities in GESM', () => {
        const memory = createEmptyUnifiedMemory();
        const harbor = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'Iron Harbor', aliases: ['the docks'] },
            '0.0'
        ).entity!;
        const cast = [{ id: 'c1', name: 'Ilse Varga' }];

        expect(resolveEntityId(harbor.id, cast, memory)).toBe(harbor.id);
        expect(resolveEntityId('the docks', cast, memory)).toBe(harbor.id);
        expect(resolveEntityId('place_custom_hall', cast, memory)).toBe('place_custom_hall');
        expect(resolveEntityId('conn_east_gate', cast, memory)).toBe('conn_east_gate');
        expect(resolveEntityId('group_guild', cast, memory)).toBe('group_guild');
        expect(resolveEntityDisplayName('place_iron_harbor', { cast, memory })).toBe('Iron Harbor');
        expect(resolveEntityDisplayName('world_main', { cast, memory })).toBe('World');

        const graph = ensureEpistemicGraph({ cast, memory });
        expect(graph.entities[harbor.id]?.name).toBe('Iron Harbor');
    });

    it('gates runEpistemicSleepCycle unless enabled or high-tension secret intersection', async () => {
        let sleepCalls = 0;
        const story = {
            cast: [{ id: 'c1', name: 'Alice' }],
            memory: createEmptyUnifiedMemory(),
            epistemic_graph: null as Record<string, unknown> | null
        };
        ensureCharacterRefEntity(story.memory, { id: 'c1', name: 'Alice' }, '0.0');
        const graph = ensureEpistemicGraph(story);
        graph.propositions['prop_old'] = {
            id: 'prop_old',
            subject_id: 'char_c1',
            predicate: 'ESTABLISHED_FACT',
            object_id: 'world_main',
            claim_text: 'The lock was rusty.',
            benign_behavioral_tell: '',
            benign_cover_interpretation: '',
            objective_truth: 'TRUE',
            world_valid_from_scene: '1.1',
            world_valid_to_scene: null,
            activation_context: [],
            tell_seeded_scenes: []
        };
        graph.holds_belief_edges.push({
            id: 'hb_old',
            holder_id: 'char_c1',
            proposition_id: 'prop_old',
            stance: 'BELIEVES_TRUE',
            confidence: 0.9,
            source_type: 'DIRECT_OBSERVATION',
            acquired_at_scene: '1.1',
            invalidated_at_scene: null,
            emotional_charge: 0.3
        });

        await commitEpistemicSceneDeltas(
            story,
            [
                {
                    holder_id: 'Alice',
                    new_claim_text: 'The latch was oiled recently.',
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.9
                }
            ],
            '1.2',
            { pov_character: 'Alice' },
            async () => {
                sleepCalls++;
                return '{}';
            }
        );
        expect(sleepCalls).toBe(0);

        await commitEpistemicSceneDeltas(
            story,
            [
                {
                    holder_id: 'Alice',
                    new_claim_text: 'The key is missing from the drawer.',
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.9
                }
            ],
            '1.3',
            { pov_character: 'Alice' },
            async () => {
                sleepCalls++;
                return '{}';
            },
            { enableSleepCycleConsolidation: true }
        );
        expect(sleepCalls).toBe(1);
    });

    it('performs exact single-scene rollback and chronological >= truncation including sequence 10', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        const graph = ensureEpistemicGraph({ cast: [{ id: 'c1', name: 'Alice' }], memory });
        const story: LegacyMigratableStory = {
            cast: [{ id: 'c1', name: 'Alice' }],
            memory,
            epistemic_graph: graph
        };

        // Sequence 2.1 sets minor injury; Sequence 10.1 escalates to severe (tests "10.1" > "2.1"!)
        commitSlotUpdate(memory, { entity_id: alice.id, slot_key: 'injury_severity', value: 'minor' }, '2.1', 1);
        commitSlotUpdate(memory, { entity_id: alice.id, slot_key: 'injury_severity', value: 'severe' }, '10.1', 5);
        commitPinnedFlag(memory, { entity_id: alice.id, statement: 'Wanted by watch' }, '10.1');
        memory.canon_entries.push(
            {
                id: 'u1',
                statement: 'Author canon stays forever.',
                entity_ids: ['world_main'],
                category: 'world_rule',
                scope: 'global',
                authority: 'user_canon',
                salience: 1,
                created_coord: '0.0',
                status: 'active'
            },
            {
                id: 'p1',
                statement: 'Bridge collapsed in sequence 10.',
                entity_ids: ['world_main'],
                category: 'history',
                scope: 'regional',
                authority: 'prose_derived',
                salience: 0.7,
                created_coord: '10.1',
                status: 'active'
            },
            {
                id: 'p2',
                statement: 'Sequence 11 rumor.',
                entity_ids: ['world_main'],
                category: 'general',
                scope: 'local',
                authority: 'prose_derived',
                salience: 0.4,
                created_coord: '11.1',
                status: 'active'
            }
        );
        graph.propositions['prop_emergent_10'] = {
            id: 'prop_emergent_10',
            subject_id: alice.id,
            predicate: 'ESTABLISHED_FACT',
            object_id: 'world_main',
            claim_text: 'Saw the thief at 10.1',
            benign_behavioral_tell: '',
            benign_cover_interpretation: '',
            objective_truth: 'TRUE',
            world_valid_from_scene: '10.1',
            world_valid_to_scene: null,
            activation_context: [],
            tell_seeded_scenes: []
        };
        graph.holds_belief_edges.push({
            id: 'hb_10',
            holder_id: alice.id,
            proposition_id: 'prop_emergent_10',
            stance: 'BELIEVES_TRUE',
            confidence: 0.9,
            source_type: 'DIRECT_OBSERVATION',
            acquired_at_scene: '10.1',
            invalidated_at_scene: null,
            emotional_charge: 0.5
        });

        // Single-scene rollback at 10.1 preserves 11.1 canon and reopens 2.1 slot!
        rollbackMemoryForSingleScene(story, '10.1');
        expect(memory.state_slots.map((s) => s.value)).toEqual(['minor']);
        expect(memory.state_slots[0].valid_until_coord).toBeNull();
        expect(memory.canon_entries.map((c) => c.id)).toEqual(['u1', 'p2']);
        expect((story.epistemic_graph as EpistemicGraph).propositions['prop_emergent_10']).toBeUndefined();

        // Add back 10.1 and run chronological truncation from 3.1 -> removes 10.1 and 11.1, keeps 2.1 & user_canon!
        commitSlotUpdate(memory, { entity_id: alice.id, slot_key: 'injury_severity', value: 'critical' }, '10.1', 6);
        truncateMemoryFromCoord(story, '3.1');
        expect(memory.state_slots.map((s) => s.value)).toEqual(['minor']);
        expect(memory.state_slots[0].valid_until_coord).toBeNull();
        expect(memory.canon_entries.map((c) => c.id)).toEqual(['u1']);
        expect(memory.active_heads[`${alice.id}::injury_severity`]).toBe(memory.state_slots[0].id);
    });

    it('idempotently migrates legacy lore, continuity_ledger, and epistemic_graph on hydration', () => {
        const legacyRaw = {
            id: 'legacy-1',
            title: 'Old Book',
            cast: [{ id: 'c1', name: 'Maren Vance' }],
            lore: [
                {
                    topic: 'Curfew Law',
                    detail: 'All gates lock at dusk.',
                    valid_from_act: 1,
                    valid_from_scene: 1,
                    description: 'World Bible Setting'
                }
            ],
            continuity_ledger: [
                {
                    key: 'Vault Key',
                    value: 'Hidden under floorboard',
                    category: 'Object',
                    source_scene: '1.2',
                    persistence: 'sequence',
                    status: 'active'
                },
                {
                    key: 'Harbor Rule',
                    value: 'Two seals required',
                    category: 'Rule',
                    source_scene: '1.1',
                    persistence: 'permanent',
                    status: 'active'
                },
                {
                    key: 'Old Resolved',
                    value: 'Gone',
                    category: 'Object',
                    status: 'resolved'
                }
            ],
            epistemic_graph: {
                version: 1,
                entities: {
                    meta_reader: { id: 'meta_reader', name: 'The Reader', type: 'meta_reader', status: 'active', attributes: {} },
                    place_dock: { id: 'place_dock', name: 'Pier Four', type: 'place', status: 'active', attributes: {} }
                },
                propositions: {},
                holds_belief_edges: [],
                second_order_edges: [],
                cascade_log: []
            }
        };

        const hydrated = hydrateStoredStory(legacyRaw, 'legacy-1');
        const mem = (hydrated.story as LegacyMigratableStory).memory!;
        expect(mem.version).toBe(1);
        expect(mem.entities['char_c1']?.canonical_name).toBe('Maren Vance');
        expect(mem.entities['place_dock']?.canonical_name).toBe('Pier Four');
        expect(mem.canon_entries.some((c) => c.authority === 'user_canon' && c.statement.includes('gates lock'))).toBe(true);
        expect(mem.canon_entries.some((c) => c.authority === 'prose_derived' && c.statement.includes('Two seals'))).toBe(true);
        expect(mem.pinned_flags.some((f) => f.statement.includes('Hidden under floorboard'))).toBe(true);
        expect(mem.pinned_flags.some((f) => f.statement.includes('Gone'))).toBe(false);

        const countBefore = mem.canon_entries.length;
        migrateLegacyStoryToUnifiedMemory(hydrated.story as LegacyMigratableStory);
        expect(mem.canon_entries.length).toBe(countBefore);

        // Stage rollback preserves user_canon and clears prose_derived canon & pinned_flags
        const rolled = buildRolledBackStoryState(hydrated.story as never, 'prose');
        const rolledMem = (rolled.nextStory as unknown as LegacyMigratableStory).memory!;
        expect(rolledMem.canon_entries.every((c) => c.authority === 'user_canon')).toBe(true);
        expect(rolledMem.pinned_flags).toEqual([]);
        expect(rolledMem.state_slots).toEqual([]);
    });
});
