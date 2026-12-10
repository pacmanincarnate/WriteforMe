import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
    applyWorldUpdates,
    canonicalizeTrackingSlot,
    classifyFactPersistence,
    formatCanonicalWorldFactsForArchivist,
    isFactKnownAt,
    type ContinuityStoryState,
    type WorldUpdateStoryState
} from '@/domain/continuity';

describe('Task 3: continuity_ledger persistence, auto-expiry, & canonical drift protection', () => {
    describe('classifyFactPersistence & canonicalizeTrackingSlot', () => {
        it('classifies transient attire/condition/posture as scene and permanent traits/places as permanent', () => {
            expect(
                classifyFactPersistence('Attire', 'Pac Shirt', 'damp linen shirt unbuttoned at collar')
            ).toBe('scene');
            expect(
                classifyFactPersistence('Condition', 'Sweat', 'beads of sweat along his brow')
            ).toBe('scene');
            expect(
                classifyFactPersistence('Appearance', 'Elara Hair Color', 'auburn hair')
            ).toBe('permanent');
            expect(
                classifyFactPersistence('Appearance', 'Pac Scar', 'jagged scar across left eyebrow')
            ).toBe('permanent');
            expect(
                classifyFactPersistence('Place', 'Unit 42B', 'eighteenth-floor Unit 42B')
            ).toBe('permanent');
            expect(
                classifyFactPersistence('Agreement', 'Truce', 'three-day ceasefire')
            ).toBe('permanent');
            expect(
                classifyFactPersistence('Condition', 'Sprained Ankle', 'twisted ankle', 'sequence')
            ).toBe('sequence');
        });

        it('maps transient attire and physical condition keys to canonical tracking slots', () => {
            expect(canonicalizeTrackingSlot('Attire', 'char_pac', 'Shirt', 'scene')).toBe(
                'entity:char_pac:slot:attire'
            );
            expect(canonicalizeTrackingSlot('Condition', 'char_pac', 'Sweat', 'scene')).toBe(
                'entity:char_pac:slot:physical_condition'
            );
            expect(
                canonicalizeTrackingSlot('Appearance', 'char_pac', 'Hair Color', 'permanent')
            ).toBeNull();
        });
    });

    describe('isFactKnownAt persistence auto-expiry', () => {
        const storyState: ContinuityStoryState = {};

        it('expires scene-scoped facts after more than 1 scene or in a later sequence', () => {
            const shirtFact = {
                key: 'Pac Shirt',
                value: 'stained white shirt',
                category: 'Attire',
                persistence: 'scene',
                valid_from_sequence: 6,
                valid_from_scene: 7,
                status: 'active'
            };

            expect(isFactKnownAt(shirtFact, '6.7', storyState)).toBe(true);
            expect(isFactKnownAt(shirtFact, '6.8', storyState)).toBe(true);
            expect(isFactKnownAt(shirtFact, '6.9', storyState)).toBe(false);
            expect(isFactKnownAt(shirtFact, '8.5', storyState)).toBe(false);
        });

        it('expires sequence-scoped facts at the next sequence', () => {
            const seqFact = {
                key: 'Power Outage',
                value: 'backup generator running',
                category: 'Condition',
                persistence: 'sequence',
                valid_from_sequence: 6,
                valid_from_scene: 2,
                status: 'active'
            };

            expect(isFactKnownAt(seqFact, '6.5', storyState)).toBe(true);
            expect(isFactKnownAt(seqFact, '7.1', storyState)).toBe(false);
        });

        it('treats resolved_at_scene as inactive and keeps permanent facts active', () => {
            const resolvedFact = {
                key: 'Bruise',
                value: 'swollen jaw',
                persistence: 'permanent',
                valid_from_sequence: 1,
                valid_from_scene: 1,
                resolved_at_scene: 'Scene 2.1'
            };
            const permanentFact = {
                key: 'Unit 42B',
                value: 'eighteenth-floor Unit 42B',
                persistence: 'permanent',
                valid_from_sequence: 1,
                valid_from_scene: 1,
                status: 'active'
            };

            expect(isFactKnownAt(resolvedFact, '2.2', storyState)).toBe(false);
            expect(isFactKnownAt(permanentFact, '8.5', storyState)).toBe(true);
        });
    });

    describe('applyWorldUpdates slot supersession, resolved_facts, & earliest-wins drift protection', () => {
        it('supersedes prior transient attire slot entries and resolves facts listed in resolved_facts', () => {
            const baseStory: WorldUpdateStoryState = {
                cast: [{ name: 'Pac', id: 'char_pac' }],
                lore: [],
                relationships: {},
                continuity_ledger: [
                    {
                        key: 'Pac Shirt',
                        value: 'bloodstained dress shirt',
                        category: 'Attire',
                        entity_id: 'char_pac',
                        tracking_tag: 'entity:char_pac:slot:attire',
                        tracking_slot: 'entity:char_pac:slot:attire',
                        persistence: 'scene',
                        valid_from_act: 1,
                        valid_from_sequence: 1,
                        valid_from_scene: 1,
                        status: 'active'
                    },
                    {
                        key: 'Muddy Boots',
                        value: 'caked with river mud',
                        category: 'Attire',
                        entity_id: 'char_elara',
                        tracking_tag: 'entity:char_elara:muddy_boots',
                        persistence: 'scene',
                        valid_from_act: 1,
                        valid_from_sequence: 1,
                        valid_from_scene: 1,
                        status: 'active'
                    }
                ]
            };

            const updated = applyWorldUpdates(
                baseStory,
                {
                    continuity_facts: [
                        {
                            category: 'Attire',
                            key: 'Pac Jacket',
                            detail: 'charcoal wool overcoat',
                            character: 'char_pac',
                            persistence: 'scene'
                        }
                    ],
                    resolved_facts: ['Muddy Boots']
                },
                [],
                1,
                '1.2'
            );

            const ledger = updated.continuity_ledger || [];
            const oldShirt = ledger.find((e) => e.key === 'Pac Shirt');
            const newJacket = ledger.find((e) => e.key === 'Pac Jacket');
            const boots = ledger.find((e) => e.key === 'Muddy Boots');

            expect(oldShirt?.status).toBe('resolved');
            expect(oldShirt?.resolved_at_scene).toBeTruthy();
            expect(newJacket?.status).toBe('active');
            expect(newJacket?.tracking_slot).toBe('entity:char_pac:slot:attire');
            expect(boots?.status).toBe('resolved');
            expect(boots?.resolved_at_scene).toBeTruthy();
        });

        it('preserves earliest permanent continuity_ledger and lore facts unless is_intentional_change is true', () => {
            const baseStory: WorldUpdateStoryState = {
                cast: [],
                lore: [
                    {
                        topic: 'Unit 42B',
                        detail: 'eighteenth-floor Unit 42B overlooking the canal'
                    }
                ],
                relationships: {},
                continuity_ledger: [
                    {
                        key: 'Unit 42B Floor',
                        value: 'eighteenth-floor Unit 42B',
                        category: 'Place',
                        tracking_tag: 'fact:place:unit_42b_floor',
                        persistence: 'permanent',
                        valid_from_act: 1,
                        valid_from_sequence: 1,
                        valid_from_scene: 1,
                        status: 'active'
                    }
                ]
            };

            // Attempt silent drift without is_intentional_change
            const drifted = applyWorldUpdates(
                baseStory,
                {
                    continuity_facts: [
                        {
                            category: 'Place',
                            key: 'Unit 42B Floor',
                            detail: 'forty-second floor Unit 42B',
                            persistence: 'permanent'
                        }
                    ]
                },
                [
                    {
                        topic: 'Unit 42B',
                        detail: 'forty-second floor penthouse Unit 42B',
                        is_merged: true,
                        merged_from_topic: 'Unit 42B'
                    }
                ],
                2,
                '3.4'
            );

            expect(drifted.continuity_ledger?.[0]?.value).toBe('eighteenth-floor Unit 42B');
            expect(drifted.lore?.[0]?.detail).toBe('eighteenth-floor Unit 42B overlooking the canal');

            // Explicit intentional change updates both cleanly
            const intentional = applyWorldUpdates(
                baseStory,
                {
                    continuity_facts: [
                        {
                            category: 'Place',
                            key: 'Unit 42B Floor',
                            detail: 'relocated to the forty-second floor annex',
                            persistence: 'permanent',
                            is_intentional_change: true
                        }
                    ]
                },
                [
                    {
                        topic: 'Unit 42B',
                        detail: 'relocated to the forty-second floor annex',
                        is_merged: true,
                        merged_from_topic: 'Unit 42B',
                        is_intentional_change: true
                    }
                ],
                2,
                '3.5'
            );

            expect(intentional.continuity_ledger?.find((e) => e.key === 'Unit 42B Floor')?.value).toBe(
                'relocated to the forty-second floor annex'
            );
            expect(intentional.lore?.[0]?.detail).toBe('relocated to the forty-second floor annex');
        });

        it('ignores whitespace-only trust_level strings instead of clamping 0 to 1', () => {
            const baseStory: WorldUpdateStoryState = {
                cast: [{ name: 'Elara' }, { name: 'Pac' }],
                relationships: {
                    'Elara->Pac': { current: 'wary', trust_level: 6, history: [] }
                }
            };

            const updated = applyWorldUpdates(
                baseStory,
                {
                    relationship_updates: [
                        {
                            from: 'Elara',
                            to: 'Pac',
                            new_feeling: 'still wary',
                            trigger: 'quiet nod',
                            trust_level: '   '
                        }
                    ]
                },
                [],
                1,
                '1.2'
            );

            expect(updated.relationships?.['Elara->Pac']?.trust_level).toBe(6);
        });
    });

    describe('formatCanonicalWorldFactsForArchivist & Archivist prompt schema', () => {
        it('formats permanent facts & lore into <canonical_world_facts> and transient facts into <active_transient_facts>', () => {
            const storyState: ContinuityStoryState = {
                lore: [
                    {
                        topic: 'Unit 42B',
                        detail: 'eighteenth-floor Unit 42B'
                    }
                ],
                continuity_ledger: [
                    {
                        key: 'Elara Eye Color',
                        value: 'emerald green',
                        category: 'Appearance',
                        persistence: 'permanent',
                        status: 'active'
                    },
                    {
                        key: 'Pac Shirt',
                        value: 'damp linen shirt',
                        category: 'Attire',
                        persistence: 'scene',
                        tracking_tag: 'entity:char_pac:slot:attire',
                        status: 'active'
                    }
                ]
            };

            const formatted = formatCanonicalWorldFactsForArchivist(
                storyState,
                [{ name: 'Elara' }, { name: 'Pac' }],
                'Unit 42B'
            );

            expect(formatted).toContain('<canonical_world_facts>');
            expect(formatted).toContain('emerald green');
            expect(formatted).toContain('eighteenth-floor Unit 42B');
            expect(formatted).toContain('<active_transient_facts>');
            expect(formatted).toContain('damp linen shirt');
        });

        it('includes persistence, is_intentional_change, resolved_facts, and canonical fact blocks in continuityArchivist.ts', () => {
            const pipelinePath = path.resolve(process.cwd(), 'src/pipeline/continuityArchivist.ts');
            const src = fs.readFileSync(pipelinePath, 'utf8');

            expect(src).toContain('formatCanonicalWorldFactsForArchivist');
            expect(src).toContain('"persistence"');
            expect(src).toContain('"is_intentional_change"');
            expect(src).toContain('"resolved_facts"');
        });
    });
});
