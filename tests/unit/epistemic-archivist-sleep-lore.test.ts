import { describe, expect, it, vi } from 'vitest';
import {
    ensureEpistemicGraph,
    findIntersectingBeliefsForConsolidation,
    runEpistemicSleepCycle,
    type ContinuityStoryState
} from '@/domain/continuity';
import { runArchivistForScene } from '@/pipeline/continuityArchivist';
import { runPostAcceptLore } from '@/pipeline/escalationAcceptance';
import { handleWorldUpdates } from '@/pipeline/loreRagRebuild';
import type { PipelineRuntimeContext } from '@/pipeline/context';

describe('PR 2: Archivist Root-Lie Ownership, Sleep Cycle & Consolidated Lore', () => {
    it('labels HOLDS_ROOT_LIE and NEEDS_TRUTH propositions with Owner-only character names in Archivist prompt', async () => {
        let capturedPrompt = '';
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
            callAI: vi.fn(async (prompt: string) => {
                capturedPrompt = prompt;
                return JSON.stringify({
                    scene_synopsis: 'Alice and Bob talked.',
                    scene_importance: 5,
                    cast_updates: [],
                    lore_updates: [],
                    continuity_facts: [],
                    relationship_updates: [],
                    epistemic_transitions: []
                });
            }),
            retrieveContext: vi.fn(async () => []),
            bumpRagIndexRevision: vi.fn(() => 1),
            getEmbeddingService: vi.fn(() => null),
            getSlopConfig: vi.fn(() => ({}))
        } as unknown as PipelineRuntimeContext;

        await runArchivistForScene(ctx, storyState, 0, 0);

        expect(capturedPrompt).toContain(
            '[Root Lie — Owner-only: Alice]: "She believes vulnerability invites betrayal." (Truth: FALSE)'
        );
        expect(capturedPrompt).toContain(
            '- prop_needs_truth_alice [Needs Truth — Owner-only: Alice]: "Trusting allies is worth the risk." (Truth: TRUE)'
        );
        expect(capturedPrompt).toContain('- prop_emergent_key: "Bob hid the cellar key." (Truth: TRUE)');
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

        // Next scene with only the root-lie pair left should still run once, then skip both once consolidated
        const secondRun = await runEpistemicSleepCycle(storyState, 'alice', ['prop_new'], '1.3', aiSpy);
        expect(secondRun).not.toBeNull();
        expect(aiSpy).toHaveBeenCalledTimes(2);

        const thirdRun = await runEpistemicSleepCycle(storyState, 'alice', ['prop_new'], '1.4', aiSpy);
        expect(thirdRun).toBeNull();
        expect(aiSpy).toHaveBeenCalledTimes(2);
    });

    it('skips triggerLoreExtraction for Writing Agent and deduplicates Archivist lore_updates', async () => {
        const callAI = vi.fn(async () => '<extracted_lore>NONE</extracted_lore>');
        const ctx = {
            getApiProvider: () => 'koboldcpp',
            getStory: () => ({
                status_quo: 'Small town.',
                lore: [{ topic: 'Geography: Ford Avenue Diner', detail: '24-hour diner.' }]
            }),
            setStory: vi.fn((fn: (prev: Record<string, unknown>) => Record<string, unknown>) =>
                fn({ lore: [{ topic: 'Geography: Ford Avenue Diner', detail: '24-hour diner.' }] })
            ),
            setRagStatus: vi.fn(),
            setLoadingStep: vi.fn(),
            showToast: vi.fn(),
            retrieveContext: vi.fn(async () => []),
            bumpRagIndexRevision: vi.fn(() => 1),
            getEmbeddingService: vi.fn(() => null),
            getVectorStore: vi.fn(() => null),
            callAI
        } as unknown as PipelineRuntimeContext;

        await runPostAcceptLore(ctx, '<prose_text>Scene prose</prose_text>', 1, 1, 'Writing Agent');
        expect(callAI).not.toHaveBeenCalled();

        await runPostAcceptLore(ctx, '<sequences><sequence>...</sequence></sequences>', 1, 1, 'Sequence Agent');
        expect(callAI).toHaveBeenCalledTimes(1);

        const updated = await handleWorldUpdates(
            ctx,
            {
                lore_updates: [
                    { topic: 'Geography: Ford Avenue Diner', detail: 'Duplicate existing lore.' },
                    { topic: 'Rule: Curfew Bell', detail: 'Rings at 9pm.' },
                    { topic: 'Rule: The Curfew Bell', detail: 'Intra-batch near duplicate.' },
                    { topic: 'Faction: Harbor Guild', detail: 'Controls the docks.' },
                    { topic: 'Tradition: Lantern Walk', detail: 'Held each autumn.' },
                    { topic: 'Magic: Salt Ward', detail: 'Blocks sea spirits.' },
                    { topic: 'History: 1920 Flood', detail: 'Fifth novel item.' },
                    { topic: 'Architecture: Iron Pier', detail: 'Sixth novel item (should be capped).' }
                ]
            },
            1,
            2,
            {
                id: 's1',
                lore: [{ topic: 'Geography: Ford Avenue Diner', detail: '24-hour diner.' }]
            }
        );

        const loreTopics = ((updated?.lore as Array<{ topic?: string }>) || []).map((l) => l.topic);
        expect(loreTopics).toEqual([
            'Geography: Ford Avenue Diner',
            'Rule: Curfew Bell',
            'Faction: Harbor Guild',
            'Tradition: Lantern Walk',
            'Magic: Salt Ward',
            'History: 1920 Flood'
        ]);

        const intentional = await handleWorldUpdates(
            ctx,
            {
                lore_updates: [
                    {
                        topic: 'Geography: Ford Avenue Diner',
                        detail: 'Burned down in the riot.',
                        is_intentional_change: true
                    } as unknown as { topic: string; detail: string }
                ]
            },
            1,
            3,
            {
                id: 's1',
                lore: [{ topic: 'Geography: Ford Avenue Diner', detail: '24-hour diner.' }]
            }
        );
        const intentionalEntry = ((intentional?.lore as Array<{ topic?: string; detail?: string }>) || []).find(
            (l) => l.topic === 'Geography: Ford Avenue Diner'
        );
        expect(intentionalEntry?.detail).toBe('Burned down in the riot.');
    });
});
