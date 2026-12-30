import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    findCastMember,
    resolveRelationshipEndpoints,
    syncWorldUpdateCast,
    syncWorldUpdateRelationships,
    type WorldUpdateStoryState
} from '@/domain/continuity';

describe('findCastMember honorific/title stripping, unique surname, and alias matching', () => {
    it('matches title-prefixed queries to bare names and bare surnames to title-prefixed cast members', () => {
        expect(findCastMember('Vice President Miller', [{ name: 'Miller' }])?.name).toBe('Miller');
        expect(findCastMember('Miller', [{ name: 'Vice President Miller' }])?.name).toBe(
            'Vice President Miller'
        );
        expect(findCastMember('Dr. Elena Vance', [{ name: 'Elena Vance' }])?.name).toBe(
            'Elena Vance'
        );
        expect(findCastMember('Mr. Henderson', [{ name: 'Henderson' }])?.name).toBe('Henderson');
    });

    it('matches unique surname when cast member has first and last name', () => {
        const cast = [{ name: 'Elena Vance' }, { name: 'Marcus Cole' }];
        expect(findCastMember('Vance', cast)?.name).toBe('Elena Vance');
        expect(findCastMember('Ms. Vance', cast)?.name).toBe('Elena Vance');
    });

    it('does not merge distinct characters who share a surname or have conflicting titles', () => {
        const siblings = [{ name: 'John Miller' }, { name: 'Sarah Miller' }];
        expect(findCastMember('Miller', siblings)).toBeUndefined();
        expect(findCastMember('Vice President Miller', siblings)).toBeUndefined();

        expect(findCastMember('Ms. Vance', [{ name: 'Mr. Vance' }])).toBeUndefined();
        expect(findCastMember('Mr. Vance', [{ name: 'Ms. Vance' }])).toBeUndefined();
    });

    it('matches via member.aliases', () => {
        const cast = [
            {
                id: 'char_vp_miller',
                name: 'Vice President Arthur Pendelton',
                aliases: ['Miller', 'The Broker']
            }
        ];
        expect(findCastMember('Miller', cast)?.id).toBe('char_vp_miller');
        expect(findCastMember('char_miller', cast)?.id).toBe('char_vp_miller');
        expect(findCastMember('The Broker', cast)?.id).toBe('char_vp_miller');
    });
});

describe('applyWorldUpdates new_characters alias merging', () => {
    it('merges matched new_characters into existing cast member, records alias, and preserves voice fields', () => {
        const baseStory: WorldUpdateStoryState = {
            cast: [
                {
                    id: 'char_vp_miller',
                    name: 'Vice President Miller',
                    role: 'Antagonist',
                    core_flaw: 'Ruthless ambition',
                    core_desire: 'Control the board',
                    vocal_cadence: 'Measured baritone with clipped consonants',
                    voice_seed: 424242,
                    details: {
                        history: 'Rose through finance.',
                        story_events: ''
                    }
                }
            ],
            lore: [],
            relationships: {}
        };

        const updated: WorldUpdateStoryState = {
            ...baseStory,
            cast: syncWorldUpdateCast(
                baseStory,
                {
                    new_characters: [
                        {
                            name: 'Miller',
                            role: 'Executive',
                            description: 'Attended the emergency board meeting.'
                        }
                    ]
                },
                '1.1'
            )
        };

        expect(updated.cast).toHaveLength(1);
        const miller = updated.cast?.[0];
        expect(miller?.id).toBe('char_vp_miller');
        expect(miller?.name).toBe('Vice President Miller');
        expect(miller?.vocal_cadence).toBe('Measured baritone with clipped consonants');
        expect(miller?.voice_seed).toBe(424242);
        expect(miller?.aliases).toContain('Miller');
    });
});

describe('resolveRelationshipEndpoints and relationship_updates hygiene', () => {
    const cast = [
        { name: 'Brittany Cox' },
        { name: 'Riko Tanaka' },
        { name: 'Vice President Miller' },
        { name: 'Elena Vance' }
    ];

    it('resolves canonical cast names including title/alias variants', () => {
        expect(resolveRelationshipEndpoints('Miller', 'Dr. Elena Vance', cast)).toEqual({
            from: ['Vice President Miller'],
            to: ['Elena Vance']
        });
    });

    it('splits compound "A and B" endpoints when both exist in cast', () => {
        expect(
            resolveRelationshipEndpoints('Brittany Cox and Riko Tanaka', 'Elena Vance', cast)
        ).toEqual({
            from: ['Brittany Cox', 'Riko Tanaka'],
            to: ['Elena Vance']
        });
    });

    it('rejects unresolvable collective phrases', () => {
        expect(resolveRelationshipEndpoints('The Six Women', 'Elena Vance', cast)).toEqual({
            from: [],
            to: ['Elena Vance']
        });
        expect(
            resolveRelationshipEndpoints('Elena Vance', 'The Household Women', cast)
        ).toEqual({
            from: ['Elena Vance'],
            to: []
        });
    });

    it('drops unresolvable group keys and expands split endpoints in applyWorldUpdates', () => {
        const baseStory: WorldUpdateStoryState = {
            cast: cast.map((c) => ({ ...c })),
            relationships: {}
        };

        const updated: WorldUpdateStoryState = {
            ...baseStory,
            relationships: syncWorldUpdateRelationships(
                baseStory,
                [
                    {
                        from: 'Brittany Cox and Riko Tanaka',
                        to: 'Dr. Elena Vance',
                        new_feeling: 'Suspicious',
                        trigger: 'Found the ledger'
                    },
                    {
                        from: 'The Six Women',
                        to: 'Miller',
                        new_feeling: 'Hostile',
                        trigger: 'Board vote'
                    }
                ],
                baseStory.cast || [],
                1,
                2
            )
        };

        expect(Object.keys(updated.relationships || {})).toEqual([
            'Brittany Cox->Elena Vance',
            'Riko Tanaka->Elena Vance'
        ]);
        expect(updated.relationships?.['The Six Women->Miller']).toBeUndefined();
        expect(updated.relationships?.['The Six Women->Vice President Miller']).toBeUndefined();
    });
});

describe('Archivist prompt schema and cast/relationship instructions', () => {
    const archivistBlock = fs.readFileSync(
        path.resolve(process.cwd(), 'src/prompts/tiers/postSceneMemoryPrompts.ts'),
        'utf8'
    );

    it('uses core_desire and core_flaw instead of details.goals in new_characters schema', () => {
        const newCharMatch = archivistBlock.match(/"new_characters":\s*\[[\s\S]*?\]/);
        expect(newCharMatch).not.toBeNull();
        const newCharSchema = newCharMatch?.[0] ?? '';
        expect(newCharSchema).toContain('"core_desire"');
        expect(newCharSchema).toContain('"core_flaw"');
        expect(newCharSchema).not.toContain('"goals"');
    });

    it('instructs Archivist to reuse exact <cast_list> names and emit individual cast-to-cast relationship_updates', () => {
        expect(archivistBlock).toMatch(/exact.*<cast_list>/i);
        expect(archivistBlock).toMatch(/individual.*cast/i);
    });
});
