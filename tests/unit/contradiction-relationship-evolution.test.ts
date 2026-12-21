import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { syncWorldUpdateRelationships, type WorldUpdateStoryState } from '@/domain/continuity';
import { buildRelationshipFrictionBlock } from '@/domain/story';

describe('Relationship hidden_tension & trust_level evolution', () => {
    it('applyWorldUpdates updates and clamps trust_level to 1..10 on an existing relationship', () => {
        const baseStory: WorldUpdateStoryState = {
            cast: [
                { id: 'c1', name: 'Elena Vance', role: 'Protagonist' },
                { id: 'c2', name: 'Marcus Cole', role: 'Deuteragonist' }
            ],
            relationships: {
                'Elena Vance->Marcus Cole': {
                    current: 'Wary allies',
                    hidden_tension: 'Suspects he leaked the harbor manifest.',
                    trust_level: 4,
                    history: []
                },
                'Marcus Cole->Elena Vance': {
                    current: 'Guarded respect',
                    trust_level: 5,
                    history: []
                }
            }
        };

        const updatedHigh: WorldUpdateStoryState = {
            ...baseStory,
            relationships: syncWorldUpdateRelationships(
                baseStory,
                [
                    {
                        from: 'Elena Vance',
                        to: 'Marcus Cole',
                        new_feeling: 'Hard-won trust',
                        trigger: 'Marcus shielded her during the audit.',
                        trust_level: 14
                    },
                    {
                        from: 'Marcus Cole',
                        to: 'Elena Vance',
                        new_feeling: 'Bitter suspicion',
                        trigger: 'He found the torn ledger page.',
                        trust_level: -2
                    }
                ],
                baseStory.cast || [],
                2,
                1
            )
        };

        expect(updatedHigh.relationships?.['Elena Vance->Marcus Cole']?.trust_level).toBe(10);
        expect(updatedHigh.relationships?.['Marcus Cole->Elena Vance']?.trust_level).toBe(1);

        const updatedMid: WorldUpdateStoryState = {
            ...baseStory,
            relationships: syncWorldUpdateRelationships(
                baseStory,
                [
                    {
                        from: 'Elena Vance',
                        to: 'Marcus Cole',
                        new_feeling: 'Cautious alliance',
                        trigger: 'Shared the key.',
                        trust_level: '7'
                    }
                ],
                baseStory.cast || [],
                2,
                2
            )
        };
        expect(updatedMid.relationships?.['Elena Vance->Marcus Cole']?.trust_level).toBe(7);

        // Omitting trust_level preserves existing trust_level
        const updatedPreserved: WorldUpdateStoryState = {
            ...baseStory,
            relationships: syncWorldUpdateRelationships(
                baseStory,
                [
                    {
                        from: 'Elena Vance',
                        to: 'Marcus Cole',
                        new_feeling: 'Quiet solidarity',
                        trigger: 'Waited out the storm together.'
                    }
                ],
                baseStory.cast || [],
                2,
                3
            )
        };
        expect(updatedPreserved.relationships?.['Elena Vance->Marcus Cole']?.trust_level).toBe(4);
    });

    it('applyWorldUpdates updates hidden_tension and clears stale Act-1 hidden_tension when null, "", "none", or "resolved"', () => {
        const baseStory: WorldUpdateStoryState = {
            cast: [
                { id: 'c1', name: 'Elena Vance', role: 'Protagonist' },
                { id: 'c2', name: 'Marcus Cole', role: 'Deuteragonist' }
            ],
            relationships: {
                'Elena Vance->Marcus Cole': {
                    current: 'Wary allies',
                    hidden_tension: 'Act 1: Suspects he leaked the harbor manifest.',
                    trust_level: 4,
                    history: []
                }
            }
        };

        // Updates hidden_tension when provided
        const withNewTension: WorldUpdateStoryState = {
            ...baseStory,
            relationships: syncWorldUpdateRelationships(
                baseStory,
                [
                    {
                        from: 'Elena Vance',
                        to: 'Marcus Cole',
                        new_feeling: 'Strained partnership',
                        trigger: 'Found the encrypted radio.',
                        hidden_tension: 'Knows he is hiding a second passport.'
                    }
                ],
                baseStory.cast || [],
                2,
                1
            )
        };
        expect(withNewTension.relationships?.['Elena Vance->Marcus Cole']?.hidden_tension).toBe(
            'Knows he is hiding a second passport.'
        );

        // Preserves existing hidden_tension when omitted
        const preserved: WorldUpdateStoryState = {
            ...baseStory,
            relationships: syncWorldUpdateRelationships(
                baseStory,
                [
                    {
                        from: 'Elena Vance',
                        to: 'Marcus Cole',
                        new_feeling: 'Testy cooperation',
                        trigger: 'Brief truce.'
                    }
                ],
                baseStory.cast || [],
                2,
                2
            )
        };
        expect(preserved.relationships?.['Elena Vance->Marcus Cole']?.hidden_tension).toBe(
            'Act 1: Suspects he leaked the harbor manifest.'
        );

        // Clears stale hidden_tension for null, "", "none", "resolved"
        for (const clearingValue of [null, '', 'none', 'None', 'resolved'] as const) {
            const cleared: WorldUpdateStoryState = {
                ...baseStory,
                relationships: syncWorldUpdateRelationships(
                    baseStory,
                    [
                        {
                            from: 'Elena Vance',
                            to: 'Marcus Cole',
                            new_feeling: 'Open trust',
                            trigger: 'The manifest leak was proven to be Pendelton.',
                            hidden_tension: clearingValue,
                            trust_level: 8
                        }
                    ],
                    baseStory.cast || [],
                    3,
                    1
                )
            };
            const rel = cleared.relationships?.['Elena Vance->Marcus Cole'];
            expect(rel?.hidden_tension).toBeFalsy();
            expect(rel?.trust_level).toBe(8);
        }
    });

    it('buildRelationshipFrictionBlock omits <hidden_tension> when cleared/null/"none" and renders updated trust_level cleanly', () => {
        const cast = [
            { id: 'c1', name: 'Elena Vance', role: 'Protagonist' },
            { id: 'c2', name: 'Marcus Cole', role: 'Deuteragonist' }
        ];

        const blockNull = buildRelationshipFrictionBlock(cast, {
            'Elena Vance->Marcus Cole': {
                current: 'Open trust',
                hidden_tension: null,
                trust_level: 8
            }
        });
        expect(blockNull).toContain('<surface_dynamic>Open trust</surface_dynamic>');
        expect(blockNull).toContain('<trust_level>8/10</trust_level>');
        expect(blockNull).not.toContain('<hidden_tension>');

        const blockNone = buildRelationshipFrictionBlock(cast, {
            'Elena Vance->Marcus Cole': {
                current: 'Open trust',
                hidden_tension: 'none',
                trust_level: 9
            }
        });
        expect(blockNone).toContain('<trust_level>9/10</trust_level>');
        expect(blockNone).not.toContain('<hidden_tension>');

        const blockResolved = buildRelationshipFrictionBlock(cast, {
            'Elena Vance->Marcus Cole': {
                current: 'Open trust',
                hidden_tension: 'resolved',
                trust_level: 7
            }
        });
        expect(blockResolved).toContain('<trust_level>7/10</trust_level>');
        expect(blockResolved).not.toContain('<hidden_tension>');
    });

    it('Archivist prompt schema in postSceneMemoryPrompts.ts includes trust_level and hidden_tension in relationship_updates', () => {
        const pipelinePath = path.resolve(process.cwd(), 'src/prompts/tiers/postSceneMemoryPrompts.ts');
        const source = fs.readFileSync(pipelinePath, 'utf8');
        const schemaMatch = source.match(/"relationship_updates"\s*:\s*\[\s*\{[\s\S]*?\}\s*\]/);
        expect(schemaMatch).not.toBeNull();
        const relSchema = schemaMatch?.[0] || '';
        expect(relSchema).toContain('"trust_level"');
        expect(relSchema).toContain('"hidden_tension"');
        expect(source).toMatch(/hidden_tension[\s\S]{0,120}null/i);
    });
});
