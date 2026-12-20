import { describe, expect, it, vi } from 'vitest';
import {
    ensureEpistemicGraph,
    findIntersectingBeliefsForConsolidation,
    runEpistemicSleepCycle,
    type ContinuityStoryState
} from '@/domain/continuity';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import type { UnifiedStoryMemory } from '@/types';

describe('PR 2: Archivist Root-Lie Ownership, Sleep Cycle & Unified Canon Gate', () => {
    it('labels HOLDS_ROOT_LIE and NEEDS_TRUTH propositions with Owner-only character names in Archivist prompt', async () => {
        const capturedPrompts: string[] = [];
        const graph = ensureEpistemicGraph({});
        graph.propositions = {
            prop_core_lie_alice: {
                id: 'prop_core_lie_alice',
                subject_id: 'alice',
                predicate: 'HOLDS_ROOT_LIE',
                object_id: 'alice',
                claim_text: 'She believes vulnerability invites betrayal.',
                benign_behavioral_tell: '',
                benign_cover_interpretation: '',
                objective_truth: 'FALSE',
                world_valid_from_scene: '0.0',
                world_valid_to_scene: null,
                activation_context: [],
                tell_seeded_scenes: []
            },
            prop_needs_truth_alice: {
                id: 'prop_needs_truth_alice',
                subject_id: 'alice',
                predicate: 'NEEDS_TRUTH',
                object_id: 'alice',
                claim_text: 'Trusting allies is worth the risk.',
                benign_behavioral_tell: '',
                benign_cover_interpretation: '',
                objective_truth: 'TRUE',
                world_valid_from_scene: '0.0',
                world_valid_to_scene: null,
                activation_context: [],
                tell_seeded_scenes: []
            },
            prop_emergent_key: {
                id: 'prop_emergent_key',
                subject_id: 'bob',
                predicate: 'KNOWS',
                object_id: 'cellar_key',
                claim_text: 'Bob hid the cellar key.',
                benign_behavioral_tell: '',
                benign_cover_interpretation: '',
                objective_truth: 'TRUE',
                world_valid_from_scene: '1.1',
                world_valid_to_scene: null,
                activation_context: [],
                tell_seeded_scenes: []
            }
        };

        const storyState = {
            id: 's1',
            story_form: 'short_story',
            cast: [{ name: 'Alice' }, { name: 'Bob' }],
            sequences: [{ number: 1, parent_act: 1 }],
            scenes: {
                '0': [
                    {
                        scene_number: 1,
                        title: 'Porch',
                        pov_character: 'Alice',
                        characters_present: ['Alice', 'Bob']
                    }
                ]
            },
            prose: { '0-0': { final: 'Alice spoke with Bob on the porch.' } },
            lore: [],
            epistemic_graph: graph
        };

        const ctx = {
            getStory: () => storyState,
            setStory: vi.fn((fn: (prev: Record<string, unknown>) => Record<string, unknown>) => fn(storyState)),
            setLoadingStep: vi.fn(),
            showToast: vi.fn(),
            callAI: vi.fn(async (prompt: string, _sys: string, _json: boolean, label?: string) => {
                capturedPrompts.push(prompt);
                if (label === 'Archivist (1/2)') {
                    return JSON.stringify({
                        scene_synopsis: 'Alice and Bob talked.',
                        scene_importance: 5,
                        cast_updates: [],
                        new_characters: [],
                        character_state_updates: [],
                        relationship_updates: [],
                        epistemic_transitions: []
                    });
                }
                return JSON.stringify({
                    continuity_handoff: [],
                    entity_creations: [],
                    slot_updates: [],
                    pinned_flag_creations: [],
                    emergent_canon: []
                });
            }),
            getEmbeddingService: vi.fn(() => null),
            getVectorStore: vi.fn(() => null),
            getSlopConfig: vi.fn(() => ({}))
        } as unknown as PipelineRuntimeContext;

        await runPostSceneMemoryUpdate(ctx, storyState, 0, 0);

        const combined = capturedPrompts.join('\n');
        expect(combined).toContain(
            '[Root Lie — Owner-only: Alice]: "She believes vulnerability invites betrayal." (Truth: FALSE)'
        );
        expect(combined).toContain(
            '- prop_needs_truth_alice [Needs Truth — Owner-only: Alice]: "Trusting allies is worth the risk." (Truth: TRUE)'
        );
        expect(combined).toContain('- prop_emergent_key: "Bob hid the cellar key." (Truth: TRUE)');
    });

    it('prioritizes emergent intersections over root lies and skips already-consolidated pairs in Sleep Cycle', async () => {
        const graph = ensureEpistemicGraph({});
        graph.propositions = {
            prop_core_lie_char_alice: {
                id: 'prop_core_lie_char_alice',
                subject_id: 'char_alice',
                predicate: 'HOLDS_ROOT_LIE',
                object_id: 'char_alice',
                claim_text: 'Never rely on anyone.',
                benign_behavioral_tell: '',
                benign_cover_interpretation: '',
                objective_truth: 'FALSE',
                world_valid_from_scene: '0.0',
                world_valid_to_scene: null,
                activation_context: [],
                tell_seeded_scenes: []
            },
            prop_emergent_old: {
                id: 'prop_emergent_old',
                subject_id: 'char_alice',
                predicate: 'OBSERVED',
                object_id: 'ledgers',
                claim_text: 'The ledger page was missing.',
                benign_behavioral_tell: '',
                benign_cover_interpretation: '',
                objective_truth: 'TRUE',
                world_valid_from_scene: '1.1',
                world_valid_to_scene: null,
                activation_context: [],
                tell_seeded_scenes: []
            },
            prop_new: {
                id: 'prop_new',
                subject_id: 'char_alice',
                predicate: 'OBSERVED',
                object_id: 'safe',
                claim_text: 'The safe was locked from inside.',
                benign_behavioral_tell: '',
                benign_cover_interpretation: '',
                objective_truth: 'TRUE',
                world_valid_from_scene: '1.2',
                world_valid_to_scene: null,
                activation_context: [],
                tell_seeded_scenes: []
            }
        };
        graph.holds_belief_edges = [
            {
                id: 'hb1',
                holder_id: 'char_alice',
                proposition_id: 'prop_core_lie_char_alice',
                stance: 'BELIEVES_TRUE',
                confidence: 0.9,
                source_type: 'DIRECT_OBSERVATION',
                acquired_at_scene: '0.0',
                invalidated_at_scene: null,
                emotional_charge: 0.9
            },
            {
                id: 'hb2',
                holder_id: 'char_alice',
                proposition_id: 'prop_emergent_old',
                stance: 'BELIEVES_TRUE',
                confidence: 0.8,
                source_type: 'DIRECT_OBSERVATION',
                acquired_at_scene: '1.1',
                invalidated_at_scene: null,
                emotional_charge: 0.5
            },
            {
                id: 'hb3',
                holder_id: 'char_alice',
                proposition_id: 'prop_new',
                stance: 'BELIEVES_TRUE',
                confidence: 0.8,
                source_type: 'DIRECT_OBSERVATION',
                acquired_at_scene: '1.2',
                invalidated_at_scene: null,
                emotional_charge: 0.6
            }
        ];

        const storyState = {
            cast: [{ name: 'Alice' }],
            epistemic_graph: graph
        } as unknown as ContinuityStoryState;

        const ranked = findIntersectingBeliefsForConsolidation(
            graph,
            'alice',
            ['prop_new'],
            '1.2',
            storyState
        );
        expect(ranked[0].existingProp.id).toBe('prop_emergent_old');

        const aiSpy = vi.fn(async () =>
            JSON.stringify({
                operation: 'COGNITIVE_DISSONANCE_RATIONALIZATION',
                deduced_claim: 'Someone inside the house removed the ledger.',
                stance: 'SUSPECTS_TRUE',
                confidence: 0.65
            })
        );
        const firstRun = await runEpistemicSleepCycle(storyState, 'alice', ['prop_new'], '1.2', aiSpy);
        expect(firstRun).not.toBeNull();
        expect(aiSpy).toHaveBeenCalledTimes(1);
        expect(graph.cascade_log[0].source_prop_ids).toEqual(['prop_emergent_old', 'prop_new']);

        const secondRun = await runEpistemicSleepCycle(storyState, 'alice', ['prop_new'], '1.3', aiSpy);
        expect(secondRun).not.toBeNull();
        expect(aiSpy).toHaveBeenCalledTimes(2);

        const thirdRun = await runEpistemicSleepCycle(storyState, 'alice', ['prop_new'], '1.4', aiSpy);
        expect(thirdRun).toBeNull();
        expect(aiSpy).toHaveBeenCalledTimes(2);
    });

    it('commits novel emergent_canon via runPostSceneMemoryUpdate without duplicating existing user_canon', async () => {
        const storyState = {
            id: 's1',
            cast: [{ name: 'Alice' }],
            sequences: [{ number: 1, parent_act: 1 }],
            scenes: { '0': [{ scene_number: 1, title: 'Diner', pov_character: 'Alice', characters_present: ['Alice'] }] },
            prose: { '0-0': { final: 'Alice waited at Ford Avenue Diner as the curfew bell rang.' } },
            lore: [{ topic: 'Geography: Ford Avenue Diner', detail: '24-hour diner.' }]
        };
        const ctx = {
            getStory: () => storyState,
            setStory: vi.fn((fn: (prev: Record<string, unknown>) => Record<string, unknown>) => fn(storyState)),
            setLoadingStep: vi.fn(),
            showToast: vi.fn(),
            getEmbeddingService: vi.fn(() => null),
            getVectorStore: vi.fn(() => null),
            getSlopConfig: vi.fn(() => ({})),
            callAI: vi.fn(async (_p: string, _s: string, _j: boolean, label?: string) => {
                if (label === 'Archivist (1/2)') {
                    return JSON.stringify({ scene_synopsis: 'Alice waited.', scene_importance: 4 });
                }
                return JSON.stringify({
                    continuity_handoff: [],
                    emergent_canon: [
                        {
                            category: 'geography',
                            topic: 'Geography: Ford Avenue Diner',
                            statement: '24-hour diner.',
                            scope: 'local'
                        },
                        {
                            category: 'world_rule',
                            topic: 'Rule: Curfew Bell',
                            statement: 'Rings at 9pm across the harbor.',
                            scope: 'global'
                        }
                    ]
                });
            })
        } as unknown as PipelineRuntimeContext;

        const updated = await runPostSceneMemoryUpdate(ctx, storyState, 0, 0);
        const mem = updated.memory as UnifiedStoryMemory;
        const topics = mem.canon_entries.filter((c) => c.status === 'active').map((c) => c.topic);
        expect(topics).toContain('Geography: Ford Avenue Diner');
        expect(topics).toContain('Rule: Curfew Bell');
    });
});
