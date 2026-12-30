import { describe, expect, it } from 'vitest';
import {
    ACT_PLAN,
    actChange,
    actFields,
    SEQUENCE_PLAN,
    namedThreads,
    planNamesOf,
    plannedParts,
    readablePlan,
    sequenceChange,
    sequenceFields,
    threadIdsIn,
    type PlanListPart,
    type PlanPart,
    type PlanTextPart,
    type PlannedAct,
    type PlannedSequence
} from '@/domain/story';

const NAMES = planNamesOf({
    threads: [
        { id: 'T1', name: 'The missing page' },
        { id: 'T10', name: 'The flood' },
        { id: 'T2', name: 'The second book' }
    ],
    secret_vault: [{ id: 'sec_1', title: 'Who cut the page' }],
    cast: [
        { id: 'c1', name: 'Mara Vance' },
        { id: 'c2', name: 'Dov Kestrel' }
    ]
});

const ACT: PlannedAct = {
    title: 'Act I',
    opposition_and_counterpressure: 'The guild stops answering the bell.',
    knots: [
        {
            threads_involved: 'T1, T2',
            collision: 'One gives the other away.',
            irreversible_cost: 'The truce.'
        }
    ],
    setups_and_payoffs: [
        {
            kind: 'plant',
            target_id: 'sec_1',
            detail: 'A nick in the blade.',
            benign_cover: 'He opens letters.'
        }
    ],
    relationship_shifts: [
        { from: 'c1', to: 'Dov Kestrel', target_dynamic: 'Wary.', catalyst: 'The chain is cut.' }
    ],
    act_end_handoff: {
        point_of_no_return: 'She writes it in red.',
        thread_positions: [{ thread_id: 'T10', state: 'Rising.' }]
    }
};
const SEQUENCE: PlannedSequence = {
    number: 3,
    title: 'The Altered Ledger',
    dramatic_question: 'Will she say it?',
    summary: 'T1 (The missing page) opens.',
    canonical_locations: ['The registry', 'The harbour, lower deck'],
    thread_storylines: [{ thread_id: 'T2', storyline_advancement: 'Seen once.', weaving_interaction: '' }]
};

const part = <P>(parts: ReadonlyArray<PlanPart<P>>, label: string) => parts.find((p) => p.label === label);
const listOf = <P>(parts: ReadonlyArray<PlanPart<P>>, label: string) => part(parts, label) as PlanListPart<P>;
const textOf = <P>(parts: ReadonlyArray<PlanPart<P>>, label: string) => part(parts, label) as PlanTextPart<P>;

describe('planned text', () => {
    it('calls a thread by its name, however its code is written', () => {
        const { threads } = NAMES;
        expect(namedThreads('T1, T2', threads, ' and ')).toBe('The missing page and The second book');
        expect(namedThreads('[T10]', threads)).toBe('The flood');
        expect(namedThreads('T1 (The missing page) meets T10: “The flood”.', threads)).toBe(
            'The missing page meets The flood.'
        );
        expect(namedThreads('T1 opens and AT1 stays.', threads)).toBe(
            'The missing page opens and AT1 stays.'
        );
        expect(namedThreads('T7', threads)).toBe('A deleted thread');
        expect(threadIdsIn('The second book, T1', threads)).toEqual(['T2', 'T1']);
    });

    it('puts the planner’s five headings in plain words', () => {
        const text = readablePlan(
            '- **THEMATIC & STRUCTURAL FUNCTION:** a\n- **ANTICIPATED ISSUES &amp; CRITICAL CONSTRAINTS:** b',
            []
        );
        expect(text).toBe('- **What it is for:** a\n- **What to watch for:** b');
        expect(readablePlan(undefined, [])).toBe('');
    });
});

describe('the plan of an act', () => {
    it('names threads, secrets and people instead of showing their codes', () => {
        const shown = ACT_PLAN.flatMap((p) => (p.kind === 'list' ? (p.read(ACT, NAMES) ?? []) : []));
        expect(shown.map((entry) => entry.heading)).toEqual([
            'The missing page and The second book',
            'Setup: Who cut the page',
            'Mara Vance and Dov Kestrel',
            'The flood'
        ]);
        expect(JSON.stringify(shown)).not.toMatch(/T\d|sec_|"c1"/);
        expect(shown[0].notes).toEqual([{ label: 'What it costs', text: 'The truce.' }]);
    });

    it('says in one line what a folded plan holds, and nothing when it is empty', () => {
        expect(plannedParts(ACT_PLAN, ACT, NAMES)).toBe(
            'What stands in the way, where threads collide, setups and payoffs, relationships, point of no return, where the threads end up'
        );
        expect(
            plannedParts(ACT_PLAN, { title: 'Act I', knots: [], opposition_and_counterpressure: ' ' }, NAMES)
        ).toBe('');
    });

    it('changes, adds and deletes one entry and leaves the rest', () => {
        const setups = listOf(ACT_PLAN, 'Setups and payoffs');
        const form = setups.fields(ACT, NAMES, 0);
        expect(form.map((field) => [field.key, field.defaultValue])).toEqual([
            ['kind', 'plant'],
            ['target_id', 'sec_1'],
            ['detail', 'A nick in the blade.'],
            ['benign_cover', 'He opens letters.'],
            ['expectation_vs_reality', '']
        ]);
        const values = {
            kind: 'payoff',
            target_id: 'T1',
            detail: 'It matches.',
            benign_cover: '',
            expectation_vs_reality: 'Not his.'
        };
        const added = setups.change(ACT, values).setups_and_payoffs!;
        expect(added).toHaveLength(2);
        expect(added[0]).toEqual(ACT.setups_and_payoffs![0]);
        expect(added[1]).toEqual(values);
        expect(setups.change(ACT, values, 0).setups_and_payoffs).toEqual([values]);
        expect(setups.remove(ACT, 0)).toEqual({ setups_and_payoffs: [] });
        // An emptied list is still there to be filled; one the act never had is not drawn.
        expect(setups.read({ setups_and_payoffs: [] }, NAMES)).toEqual([]);
        expect(setups.read({}, NAMES)).toBeUndefined();
    });

    it('keeps the end of the act together when half of it changes', () => {
        expect(textOf(ACT_PLAN, 'Point of no return').change(ACT, 'She burns it.')).toEqual({
            act_end_handoff: {
                point_of_no_return: 'She burns it.',
                thread_positions: ACT.act_end_handoff!.thread_positions
            }
        });
        expect(listOf(ACT_PLAN, 'Where the threads end up').remove(ACT, 0)).toEqual({
            act_end_handoff: { point_of_no_return: 'She writes it in red.', thread_positions: [] }
        });
    });

    it('changes no thread of a collision by itself, also when one was deleted', () => {
        const collisions = listOf(ACT_PLAN, 'Where threads collide');
        const act: PlannedAct = {
            knots: [{ threads_involved: 'T9, T1', collision: 'x', irreversible_cost: '' }]
        };
        expect(collisions.read(act, NAMES)![0].heading).toMatch(/^A deleted thread and [A-Z]/);
        const fields = collisions.fields(act, NAMES, 0);
        const values = Object.fromEntries(fields.map((field) => [field.key, field.defaultValue!]));
        expect(collisions.change(act, values, 0)).toEqual(act);
    });

    it('edits the title and the text in one form, saved under both names the planners read', () => {
        expect(
            actFields({ title: 'Low Water', act_mandate: 'T1 opens.' }, NAMES).map((f) => f.defaultValue)
        ).toEqual(['Low Water', 'The missing page opens.']);
        expect(actChange({ title: 'High Water', description: ' It closes. ' })).toEqual({
            title: 'High Water',
            description: 'It closes.',
            act_mandate: 'It closes.'
        });
    });

    it('keeps a third thread that a form cannot show', () => {
        const collisions = listOf(ACT_PLAN, 'Where threads collide');
        const act: PlannedAct = {
            knots: [{ threads_involved: 'T1, T2, T10', collision: 'x', irreversible_cost: '' }]
        };
        const values = { first: 'T2', second: 'T1', collision: 'y', irreversible_cost: '' };
        expect(collisions.change(act, values, 0).knots![0].threads_involved).toBe('T2, T1, T10');
    });
});

describe('the plan of a sequence', () => {
    it('takes places one to a line, so a place can have a comma in it', () => {
        const places = textOf(SEQUENCE_PLAN, 'Places');
        expect(places.read(SEQUENCE)).toBe('The registry · The harbour, lower deck');
        expect(places.draft!(SEQUENCE)).toBe('The registry\nThe harbour, lower deck');
        expect(places.change(SEQUENCE, 'The quay\n\n The harbour, lower deck ')).toEqual({
            canonical_locations: ['The quay', 'The harbour, lower deck']
        });
    });

    it('edits the title, the question and the text in one form', () => {
        expect(sequenceFields(SEQUENCE, NAMES).map((field) => field.defaultValue)).toEqual([
            'The Altered Ledger',
            'Will she say it?',
            'The missing page opens.'
        ]);
        // Both names a question and a text have gone by are written, so no step reads an old one.
        expect(sequenceChange({ title: ' New ', question: 'Why?', description: 'It opens.' })).toEqual({
            title: 'New',
            tactical_question: 'Why?',
            dramatic_question: 'Why?',
            description: 'It opens.',
            summary: 'It opens.'
        });
    });

    it('offers a stored value that is on no list', () => {
        const [thread] = listOf(SEQUENCE_PLAN, 'Threads').fields(
            { thread_storylines: [{ thread_id: 'T9', storyline_advancement: '', weaving_interaction: '' }] },
            NAMES,
            0
        );
        expect(thread.defaultValue).toBe('T9');
        expect(thread.options![0]).toEqual({ value: 'T9', label: 'A deleted thread' });
    });

    it('starts a new entry on the first thread, and leaves a stored one without any as it is', () => {
        const threads = listOf(SEQUENCE_PLAN, 'Threads');
        expect(threads.fields({ thread_storylines: [] }, NAMES)[0].defaultValue).toBe('T1');
        const [bare] = threads.fields(
            { thread_storylines: [{ thread_id: '', storyline_advancement: 'x', weaving_interaction: '' }] },
            NAMES,
            0
        );
        expect([bare.defaultValue, bare.options![0].label]).toEqual(['', 'Not set']);
    });
});
