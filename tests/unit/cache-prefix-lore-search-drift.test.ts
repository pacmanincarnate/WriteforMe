import { describe, expect, it } from 'vitest';
import {
    parseDestination,
    parseSpineEntries,
    scenePlannerBookendsBlock
} from '@/domain/story';
import { handleSearchStoryRecord } from '@/services/llm/writingToolRecordCases';

describe('Phase 4: Search Tool & Bookends Schema Drift', () => {
    it('matches multi-word natural-language queries in handleSearchStoryRecord', () => {
        const result = handleSearchStoryRecord(
            { query: 'CR-V glovebox envelope twelve hundred cash' },
            {
                story: {
                    continuity_ledger: [
                        {
                            key: 'Glovebox Cash Envelope',
                            value: 'Twelve hundred dollars in cash inside the CR-V glovebox.',
                            category: 'Object',
                            source_scene: '5.2'
                        }
                    ],
                    cast: [{ id: 'C1', name: 'Darren Peterson' }],
                    epistemic_graph: {
                        version: 1,
                        entities: {
                            char_c1: { id: 'char_c1', name: 'Darren Peterson', type: 'character' }
                        },
                        propositions: {
                            p1: {
                                id: 'p1',
                                subject_id: 'char_c1',
                                predicate: 'ESTABLISHED_FACT',
                                object_id: 'entity_world',
                                claim_text: 'Darren hid the cash envelope in the CR-V glovebox.',
                                benign_behavioral_tell: '',
                                benign_cover_interpretation: '',
                                objective_truth: 'TRUE',
                                world_valid_from_scene: '5.2',
                                world_valid_to_scene: null,
                                activation_context: [],
                                tell_seeded_scenes: []
                            }
                        },
                        holds_belief_edges: [
                            {
                                id: 'hb1',
                                holder_id: 'char_c1',
                                proposition_id: 'p1',
                                stance: 'BELIEVES_TRUE',
                                confidence: 0.9,
                                source_type: 'DIRECT_OBSERVATION',
                                source_agent_id: null,
                                acquired_at_scene: '5.2',
                                invalidated_at_scene: null,
                                emotional_charge: 0.5
                            }
                        ],
                        second_order_edges: [],
                        cascade_log: []
                    }
                },
                currentScene: { pov_character: 'Darren Peterson' },
                activeCast: [{ name: 'Darren Peterson' }],
                unrevealedVaultSecrets: [],
                resolvedCoord: '5.5'
            } as never
        );
        expect((result.continuity_facts as unknown[]).length).toBe(1);
        expect((result.epistemic_notes as unknown[]).length).toBe(1);
    });

    it('uses <stakes_shift> rather than <value_shift> in scenePlannerBookendsBlock', () => {
        const dest = parseDestination(
            `<response>
              <closing_scene><event>Close</event><stakes>High</stakes><no_return>Done</no_return></closing_scene>
              <first_turn><event>Open</event><stakes>Low</stakes><no_return>Started</no_return></first_turn>
              <midpoint><event>Mid</event><stakes>Med</stakes><no_return>Turned</no_return></midpoint>
            </response>`
        );
        const spine = parseSpineEntries(
            `<response><sequence_anchor><number>2</number><opens>O</opens><closes>C</closes><stakes>S</stakes></sequence_anchor></response>`,
            [2]
        );
        const text = scenePlannerBookendsBlock({ bookends: { destination: dest, spine } }, 2);
        expect(text).toContain('<stakes_shift>');
        expect(text).not.toContain('<value_shift>');
    });
});
