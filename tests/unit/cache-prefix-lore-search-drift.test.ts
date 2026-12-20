import { describe, expect, it, vi } from 'vitest';
import {
    isNearDuplicateLoreTopic,
    parseDestination,
    parseSpineEntries,
    scenePlannerBookendsBlock,
    selectRelevantLoreTopics
} from '@/domain/story';
import { triggerLoreExtraction } from '@/pipeline/loreRagRebuild';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { handleSearchStoryRecord } from '@/services/llm/writingToolRecordCases';

describe('Phase 4: Cache Prefix, Lore Cap, Search Tool & Minor Schema Drift', () => {
    it('bounds <current_lore_topics> to <= 100 entries combining relevance and recency', () => {
        const lore = Array.from({ length: 150 }, (_, idx) => ({
            topic: idx === 10 ? 'Geography: Godwin Avenue Liquor Store' : `Topic ${idx + 1}: Detail ${idx + 1}`
        }));
        const selected = selectRelevantLoreTopics(lore, 'Godwin Avenue liquor store errand', 100);
        const list = selected.split(', ').filter(Boolean);
        expect(list.length).toBeLessThanOrEqual(100);
        expect(list).toContain('Geography: Godwin Avenue Liquor Store');
        expect(list).toContain('Topic 150: Detail 150');
    });

    it('detects near-duplicate lore topics and caps Lore Extraction at 3 entries', async () => {
        expect(
            isNearDuplicateLoreTopic("Character Detail: Roy White's Electric Mower", [
                'Character Detail: Roy White Electric Mower'
            ])
        ).toBe(true);

        let capturedLoreUpdates: unknown[] = [];
        const ctx = {
            getStory: () => ({
                status_quo: 'Suburban street.',
                lore: [{ topic: 'Geography: Ford Avenue Diner', detail: 'A diner.' }]
            }),
            setStory: vi.fn((fn: (prev: Record<string, unknown>) => Record<string, unknown>) => {
                const next = fn({ lore: [] });
                capturedLoreUpdates = (next.lore as unknown[]) || [];
                return next;
            }),
            retrieveContext: vi.fn(async () => []),
            bumpRagIndexRevision: vi.fn(() => 1),
            getEmbeddingService: vi.fn(() => null),
            setRagStatus: vi.fn(),
            showToast: vi.fn(),
            callAI: vi.fn(async () => `<extracted_lore>
  <lore_entry><category>Geography</category><title>Ford Avenue Diner</title><new_fact>Dup</new_fact></lore_entry>
  <lore_entry><category>Place</category><title>Cedar Street Bank</title><new_fact>Fact 1</new_fact></lore_entry>
  <lore_entry><category>Place</category><title>Maple Bakery</title><new_fact>Fact 2</new_fact></lore_entry>
  <lore_entry><category>Place</category><title>Oak Hardware</title><new_fact>Fact 3</new_fact></lore_entry>
  <lore_entry><category>Place</category><title>Pine Pharmacy</title><new_fact>Fact 4</new_fact></lore_entry>
  <lore_entry><category>Place</category><title>Elm Library</title><new_fact>Fact 5</new_fact></lore_entry>
  <lore_entry><category>Place</category><title>Birch Park</title><new_fact>Fact 6</new_fact></lore_entry>
</extracted_lore>`)
        } as unknown as PipelineRuntimeContext;

        await triggerLoreExtraction(ctx, 'A long scene payload.', 1, 1);
        expect(capturedLoreUpdates.length).toBe(3);
        expect(
            (capturedLoreUpdates as Array<{ topic: string }>).some((l) =>
                l.topic.includes('Ford Avenue Diner')
            )
        ).toBe(false);
    });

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
