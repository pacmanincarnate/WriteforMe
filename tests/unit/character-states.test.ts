import { describe, expect, it } from 'vitest';
import {
    buildSceneCharacterStates,
    repairCharacterStates,
    resolveStateName,
    uniqueStateNames
} from '@/domain/continuity/characterStates';
import { applyWorldUpdates } from '@/domain/continuity/worldUpdates';

const LO = 'Lauren "Lo" Kaminski';
const cast = [
    { id: 'C1', name: 'Cassandra "Cass" Whitley', core_flaw: 'Hides.' },
    { id: 'C2', name: 'Jessica "Jess" Macmillan', aliases: ['Mac'] },
    { id: 'C3', name: LO, core_flaw: 'Avoids weight.' }
];

describe('resolveStateName', () => {
    it('lands notes, nicknames, aliases and cast ids on the cast member', () => {
        expect(resolveStateName(`${LO} (by text)`, cast)).toBe(LO);
        expect(resolveStateName('Lauren Kaminski [on the phone]', cast)).toBe(LO);
        expect(resolveStateName('Lo', cast)).toBe(LO);
        expect(resolveStateName('lo (by text)', cast)).toBe(LO);
        expect(resolveStateName('Mac', cast)).toBe(cast[1].name);
        expect(resolveStateName('C1', cast)).toBe(cast[0].name);
        expect(resolveStateName('c2', cast)).toBe(cast[1].name);
    });

    it('keeps a walk-on, drops an id that names nobody, and does not guess between two', () => {
        expect(resolveStateName('The courier (offscreen)', cast)).toBe('The courier (offscreen)');
        expect(resolveStateName('C9', cast)).toBe('');
        expect(resolveStateName('C1', [])).toBe('');
        const twoSams = [{ name: 'Sam Reed' }, { name: 'Sam Okafor' }];
        expect(resolveStateName('Sam', twoSams)).toBe('Sam');
    });
});

describe('scene state cards', () => {
    const raw = [`${LO} (by text)`, 'C1', 'C2', LO, 'Cass Whitley', 'C7'];

    it('shows one card per character', () => {
        expect(uniqueStateNames(raw, cast)).toEqual([LO, cast[0].name, cast[1].name]);
    });

    it('uses the stored state, however an earlier build filed it', () => {
        const cards = buildSceneCharacterStates(
            raw,
            {
                [`${LO} (by text)`]: { name: `${LO} (by text)`, location: 'Her car', last_updated_scene: '2.3' },
                [LO]: { name: LO, location: 'Starting status quo', emotional_state: 'Guarded' }
            },
            cast,
            'Unit 602'
        );
        expect(cards.map((c) => c.name)).toEqual([LO, cast[0].name, cast[1].name]);
        expect(cards[0].state).toMatchObject({ name: LO, location: 'Her car', emotional_state: 'Guarded' });
        expect(cards[1].state).toMatchObject({ location: 'Unit 602', emotional_state: 'Hides.' });
    });
});

describe('repairCharacterStates', () => {
    it('returns the same object when every entry is already filed under its character', () => {
        const states = { [LO]: { name: LO }, 'The courier': { name: 'The courier' } };
        expect(repairCharacterStates(states, cast)).toBe(states);
    });

    it('folds strays into the cast entry, the writer’s edit first, then the latest scene', () => {
        const repaired = repairCharacterStates(
            {
                [LO]: { name: LO, location: 'Home', holding: 'Keys', last_updated_scene: '1.2' },
                'Lo (by text)': { name: 'Lo (by text)', character: 'Lo (by text)', location: 'Her car', last_updated_scene: '2.1' },
                C1: { name: 'C1', location: 'Kitchen', user_edited: true },
                [cast[0].name]: { name: cast[0].name, location: 'Bedroom', emotional_state: 'Raw', last_updated_scene: '3.1' },
                C9: { name: 'C9', location: 'Nowhere' }
            },
            cast
        );
        expect(Object.keys(repaired).sort()).toEqual([cast[0].name, LO].sort());
        expect(repaired[LO]).toMatchObject({ name: LO, character: LO, location: 'Her car', holding: 'Keys' });
        expect(repaired[cast[0].name]).toMatchObject({ name: cast[0].name, location: 'Kitchen', emotional_state: 'Raw' });
    });
});

describe('applyWorldUpdates', () => {
    it('files a state update under the cast member it names', () => {
        const next = applyWorldUpdates(
            { cast, character_states: {} },
            {
                character_state_updates: [
                    { name: `${LO} (by text)`, location: 'Her car' },
                    { name: 'C9', location: 'Nowhere' }
                ]
            } as Parameters<typeof applyWorldUpdates>[1],
            [],
            2,
            '2.1'
        );
        expect(Object.keys(next.character_states || {})).toEqual([LO]);
    });
});
