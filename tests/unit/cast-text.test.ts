import { describe, expect, it } from 'vitest';
import {
    castTextAsMarkdown,
    castTextToRead,
    castTextToStore,
    characterInStory,
    desiresOf,
    editCastField,
    isCastFieldLocked,
    knownCastFact,
    lockCastField,
    newCastMember
} from '@/domain/cast';
import type { CastMember, Story } from '@/types';

describe('a stored text about a character', () => {
    const stored = [
        'Identified in conceptual worldbuilding',
        '[So far]: Ned hid the notebook.',
        '- Lied to the constable.',
        '[New]: Has a brother.',
        '* Tore out a leaf.'
    ].join('\n');

    it('is read without the marks the pipeline keeps in it', () => {
        expect(castTextToRead(stored)).toBe(
            'Ned hid the notebook.\n• Lied to the constable.\n• Has a brother.\n• Tore out a leaf.'
        );
        expect(castTextToRead('Identified in conceptual worldbuilding')).toBe('');
        expect(castTextToRead('Spawned during Scene 2.1')).toBe('');
        expect(castTextToRead(undefined)).toBe('');
    });

    it('is a list on the page, with a paragraph after it on its own', () => {
        expect(castTextAsMarkdown('One.\n- Two.\nThree.')).toBe('One.\n- Two.\n\nThree.');
        expect(castTextAsMarkdown('- One.\n- Two.')).toBe('- One.\n- Two.');
    });

    it('keeps the line that says who was there from the start when the author writes over it', () => {
        expect(castTextToStore('Ned gave it back.', stored)).toBe(
            'Identified in conceptual worldbuilding\nNed gave it back.'
        );
        expect(castTextToStore('', stored)).toBe('Identified in conceptual worldbuilding');
        expect(castTextToStore('Born in Vell.', 'Born in Marr.')).toBe('Born in Vell.');
    });
});

describe('a short fact', () => {
    it('is nothing when a stand-in holds its place', () => {
        for (const standIn of [
            'Unspecified flaw',
            'unknown',
            'N/A',
            'Not revealed in this scene.',
            'Pursuing their personal goal within the story world',
            '  ',
            undefined
        ]) {
            expect(knownCastFact(standIn)).toBe('');
        }
    });

    it('is the text itself when it says something', () => {
        for (const said of ['Unknown to himself, he wants to be caught.', 'None of them trusts her.']) {
            expect(knownCastFact(said)).toBe(said);
        }
    });
});

describe('desiresOf', () => {
    const ned = {
        id: 'c1',
        name: 'Ned',
        core_desire: 'Hand over the notebook.',
        initial_core_desire: 'To be left alone.'
    };

    it('keeps the wish they came with apart from what the scenes made of it', () => {
        expect(desiresOf({}, ned)).toEqual({ lasting: 'To be left alone.', now: 'Hand over the notebook.' });
        expect(desiresOf({}, { ...ned, core_desire: 'To be left alone.' }).now).toBe('');
    });

    it('goes by what the author wrote, and by the only one that is known', () => {
        const wrote = { user_edited: lockCastField(undefined, ned, 'core_desire') };
        expect(desiresOf(wrote, ned)).toEqual({ lasting: 'Hand over the notebook.', now: '' });
        const spawned = { ...ned, initial_core_desire: 'Not revealed in this scene' };
        expect(desiresOf({}, spawned)).toEqual({ lasting: 'Hand over the notebook.', now: '' });
        expect(desiresOf({}, { name: 'Ada' })).toEqual({ lasting: '', now: '' });
    });
});

describe('characterInStory', () => {
    const ned = { id: 'c1', name: 'Ned Garrity', aliases: ['Garrity'] };

    it('finds what is kept under their name, their id or a name they go by', () => {
        const found = characterInStory(ned, {
            character_states: {
                'Violet Morgan': { location: 'Kitchen' },
                garrity: { location: 'The quay', emotional_state: ' ', last_updated_scene: 'Scene 3.2' }
            },
            character_arcs: [{ char_id: 'c1', description: 'Learns to be seen.' }],
            relationships: {
                'Ned Garrity->Violet Morgan': { current: 'Grieved', trust_level: 5 },
                'Violet Morgan->Ned Garrity': { current: 'Wary' },
                'Ned Garrity->Frank': { current: '' }
            }
        });
        expect(found).toEqual({
            state: [{ label: 'Where they are', text: 'The quay' }],
            stateScene: '3.2',
            arc: 'Learns to be seen.',
            ties: [{ name: 'Violet Morgan', text: 'Grieved', trust: '5' }]
        });
    });

    it('is empty for a story that says nothing of them yet', () => {
        expect(characterInStory(ned, null)).toEqual({ state: [], stateScene: '', arc: '', ties: [] });
        expect(characterInStory({ name: '' }, { character_states: { '': { location: 'x' } } }).state).toEqual(
            []
        );
    });
});

describe('editCastField', () => {
    const story = (over: Partial<Story> = {}) =>
        ({ cast: [{ id: 'c1', name: 'Ned' } as CastMember], ...over }) as Story;

    it('locks what the author wrote, so that no step writes over it', () => {
        const next = editCastField(story(), 0, 'core_flaw', 'Hides everything.');
        expect(next.cast![0].core_flaw).toBe('Hides everything.');
        expect(isCastFieldLocked(next, next.cast![0], 'core_flaw', 0)).toBe(true);
        expect(isCastFieldLocked(next, next.cast![0], 'core_desire', 0)).toBe(false);
    });

    it('takes what is said before the first scene as the start of the story', () => {
        const before = editCastField(story(), 0, 'core_desire', 'To be left alone.').cast![0];
        expect(before).toMatchObject({ initial_core_desire: 'To be left alone.' });
        const written = story({ prose: { '1.1': 'He ran.' } as never });
        const after = editCastField(written, 0, 'core_desire', 'To be caught.').cast![0];
        expect(after).not.toHaveProperty('initial_core_desire');
    });

    it('splits other names at the commas and drops a double one', () => {
        expect(editCastField(story(), 0, 'aliases', 'Garrity, , Neddy,Garrity').cast![0].aliases).toEqual([
            'Garrity',
            'Neddy'
        ]);
    });

    it('leaves the story alone when there is no such character', () => {
        const now = story();
        expect(editCastField(now, 4, 'name', 'X')).toBe(now);
    });
});

describe('newCastMember', () => {
    it('leaves empty what the author did not say', () => {
        expect(newCastMember({ name: '  Ada ', corner_role: 'THE_WARNING' }, 'char_1')).toEqual({
            id: 'char_1',
            name: 'Ada',
            role: 'Opponent',
            corner_role: 'THE_WARNING',
            summary: '',
            core_desire: '',
            core_flaw: '',
            details: { history: '', story_events: 'Newly added to cast.' }
        });
        expect(newCastMember({ role: 'Mentor' }, 'char_1')).toBeNull();
    });

    it('moves a role that is a description into the text about them', () => {
        const member = newCastMember(
            { name: 'Ada', role: 'The antagonist. She owns the ferry and every debt on the quay.' },
            'char_1'
        );
        expect(member?.role).toBe('Antagonist');
        expect(member?.summary).toContain('She owns the ferry');
    });
});
