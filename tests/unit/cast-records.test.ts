import { describe, expect, it } from 'vitest';
import {
    castNameTaken,
    proseStillSays,
    removeCastMember,
    renameCastMember,
    scenesWithCastMember
} from '@/domain/cast';
import { findCastMember } from '@/domain/continuity';

const story = () => ({
    id: 's1',
    title: 'Ned Garrity',
    cast: [
        { id: 'C1', name: 'Ned Garrity', summary: 'A lamplighter' },
        { id: 'C2', name: 'Violet Morgan', summary: 'Ned Garrity’s neighbour', aliases: ['Vi'] },
        { name: 'Mr. Barnes' }
    ],
    character_states: { 'Ned Garrity': { name: 'Ned Garrity', location: 'Cinder Row' }, 'Mr. Barnes': {} },
    relationships: {
        'Ned Garrity->Violet Morgan': { from: 'Ned Garrity', to: 'Violet Morgan', current: 'wary' },
        'Violet Morgan->Mr. Barnes': { current: 'cold' }
    },
    character_arcs: [{ char_id: 'Ned Garrity' }, { char_id: 'Mr. Barnes' }],
    secret_vault: [
        { known_by_characters: ['Ned Garrity'], concealed_from_characters: ['Violet Morgan', 'Mr. Barnes'] }
    ],
    scenes: {
        '0': [
            {
                characters_present: ['Ned Garrity', 'Mr. Barnes'],
                cast_ids: ['C1'],
                pov_character: 'Ned Garrity'
            },
            { characters_present: ['Violet Morgan'], cast_ids: ['C2'] }
        ],
        '1': [{ characters_present: ['Ned Garrity'], synopsis: 'Ned Garrity goes home.' }]
    },
    prose: { '0-0': { final: 'Ned lit the lamp.' } },
    epistemic_graph: {
        holds_belief_edges: [{ holder_id: 'char_c1' }, { holder_id: 'char_mr_barnes' }],
        second_order_edges: [{ observer_id: 'char_c2', target_agent_id: 'char_c1' }]
    },
    memory: { entities: { char_c1: { canonical_name: 'Ned Garrity', aliases: [] } } },
    user_edited: {
        'cast:C1:core_flaw': true,
        'cast.Ned Garrity.voice_seed': true,
        'cast:Mr. Barnes:all': true,
        'cast.2.goals': true,
        title: true
    }
});

describe('renameCastMember', () => {
    const next = renameCastMember(story(), 0, 'Tom Garrity') as unknown as ReturnType<typeof story> & {
        cast: Array<{ aliases?: string[] }>;
        character_states: Record<string, { name?: string; location?: string }>;
    };

    it('carries the name through everything filed under it', () => {
        expect(next.character_states['Tom Garrity']).toEqual({ name: 'Tom Garrity', location: 'Cinder Row' });
        expect(Object.keys(next.relationships)).toEqual([
            'Tom Garrity->Violet Morgan',
            'Violet Morgan->Mr. Barnes'
        ]);
        expect(next.relationships['Tom Garrity->Violet Morgan' as never]).toMatchObject({
            from: 'Tom Garrity'
        });
        expect(next.character_arcs[0].char_id).toBe('Tom Garrity');
        expect(next.secret_vault[0].known_by_characters).toEqual(['Tom Garrity']);
        expect(next.scenes['0'][0]).toMatchObject({
            characters_present: ['Tom Garrity', 'Mr. Barnes'],
            pov_character: 'Tom Garrity'
        });
        expect(next.memory.entities.char_c1).toEqual({
            canonical_name: 'Tom Garrity',
            aliases: ['Ned Garrity']
        });
        expect(next.user_edited).toMatchObject({
            'cast:C1:core_flaw': true,
            'cast.Tom Garrity.voice_seed': true
        });
    });

    it('leaves the texts, and remembers the old name while one still has it', () => {
        expect(next.title).toBe('Ned Garrity');
        expect(next.scenes['1'][0].synopsis).toBe('Ned Garrity goes home.');
        expect(next.cast[0].aliases).toEqual(['Ned Garrity']);
        expect(findCastMember('Ned', next.cast)).toBe(next.cast[0]);
        expect(proseStillSays(story(), 'Ned Garrity', 'Tom Garrity')).toBe(true);
        expect(proseStillSays(story(), 'Ned Garrity', 'Ned Garritty')).toBe(false);
    });

    it('keeps no other name when no text has the old one, or when it goes back', () => {
        const plain = { ...story(), title: '', scenes: {}, prose: {} };
        plain.cast[1].summary = 'A neighbour';
        expect(renameCastMember(plain, 0, 'Tom Garrity').cast[0]).not.toHaveProperty('aliases');
        expect(renameCastMember(next, 0, 'Ned Garrity').cast[0].aliases).toEqual([]);
    });

    it('keeps what a character without an id knows', () => {
        const named = renameCastMember(story(), 2, 'Mr. Baines');
        expect(named.cast[2]).toMatchObject({ id: 'Mr. Barnes', name: 'Mr. Baines' });
        expect(named.user_edited).toMatchObject({ 'cast:Mr. Baines:all': true });
    });

    it('changes a name, not a word that is spelled like it', () => {
        const before = {
            ...story(),
            theme: 'hope',
            scenes: { '0': [{ location: 'Hope', pov_character: 'Hope' }] }
        };
        before.cast[0] = { id: 'C1', name: 'Hope', summary: '' };
        const after = renameCastMember(before, 0, 'Ann');
        expect(after).toMatchObject({
            theme: 'hope',
            scenes: { '0': [{ location: 'Hope', pov_character: 'Ann' }] }
        });
    });

    it('tells names in any script apart', () => {
        const before = { cast: [{ name: 'Анна' }, { name: 'Иван' }] };
        expect(castNameTaken(before, 1, 'Пётр')).toBeUndefined();
        expect(castNameTaken(before, 1, 'анна')).toBe('Анна');
    });

    it('does not make two people one', () => {
        expect(castNameTaken(story(), 0, 'Vi')).toBe('Violet Morgan');
        const before = story();
        expect(castNameTaken(before, 0, 'violet  morgan')).toBe('Violet Morgan');
        expect(renameCastMember(before, 0, 'Violet Morgan')).toBe(before);
    });
});

describe('removeCastMember', () => {
    it('takes what is filed under them and leaves the scenes', () => {
        const next = removeCastMember(story(), 0);
        expect(next.cast.map(({ name }) => name)).toEqual(['Violet Morgan', 'Mr. Barnes']);
        expect(Object.keys(next.character_states)).toEqual(['Mr. Barnes']);
        expect(Object.keys(next.relationships)).toEqual(['Violet Morgan->Mr. Barnes']);
        expect(next.character_arcs).toEqual([{ char_id: 'Mr. Barnes' }]);
        expect(next.secret_vault[0].known_by_characters).toEqual([]);
        expect(next.epistemic_graph).toEqual({
            holds_belief_edges: [{ holder_id: 'char_mr_barnes' }],
            second_order_edges: []
        });
        expect(next.scenes).toEqual(story().scenes);
        expect(next.user_edited).toEqual({ 'cast:Mr. Barnes:all': true, 'cast.1.goals': true, title: true });
    });

    it('leaves someone who has their old name alone', () => {
        const before = story();
        before.cast[1].aliases = ['Ned Garrity'];
        expect(Object.keys(removeCastMember(before, 1).character_states)).toEqual([
            'Ned Garrity',
            'Mr. Barnes'
        ]);
    });

    it('does nothing for nobody', () => {
        const before = story();
        expect(removeCastMember(before, -1)).toBe(before);
    });
});

describe('scenesWithCastMember', () => {
    it('counts the written and the planned ones', () => {
        expect(scenesWithCastMember(story(), 0)).toEqual({ planned: 1, written: 1 });
        expect(scenesWithCastMember(story(), 1)).toEqual({ planned: 1, written: 0 });
    });
});
