import { describe, expect, it } from 'vitest';
import {
    SCENE_DETAILS,
    SCENE_PLAN,
    changedPartNames,
    peopleInScene,
    planNamesOf,
    plannedParts,
    stateEntry,
    stateFields,
    type PlanChoicePart,
    type PlanListPart,
    type PlanNames,
    type PlanTextPart,
    type PlannedScene
} from '@/domain/story';

const NAMES: PlanNames = {
    ...planNamesOf({
        threads: [
            { id: 'T1', name: 'The missing page' },
            { id: 'T2', name: 'The second book' }
        ],
        secret_vault: [{ id: 'sec_1', title: 'Who cut the page' }],
        cast: [
            { id: 'c1', name: 'Mara Vance' },
            { id: 'c2', name: 'Dov Kestrel' }
        ]
    }),
    facts: [{ id: 'prop_flood', text: 'The flood was planned.' }]
};

const SCENE: PlannedScene = {
    goal: 'Get the ledger.',
    active_thread_ids: ['T1', 'T2'],
    thread_storylines: [{ thread_id: 'T2', scene_storyline: 'It is seen once.' }],
    modality_hand: ['Subtextual Evasion', 'Slow burn'],
    plot_commitments: ['Dov lends her his knife.', { description: 'A bell rings.', exact_terms: 'Twice.' }],
    relationship_shifts: [{ from: 'c1', to: 'Dov Kestrel', feeling: 'Wary.', trigger: 'The chain is cut.' }],
    target_epistemic_deltas: [
        {
            holder: 'c1',
            proposition_id: 'prop_sec_1_truth',
            operation: 'ELEVATE_SUSPICION',
            to_stance: 'SUSPECTS_TRUE',
            to_confidence: 0.6,
            trigger_clue: 'The nick in the blade.'
        }
    ],
    epistemic_friction_level: 'MODERATE'
};

const ALL = [...SCENE_PLAN, ...SCENE_DETAILS];
const part = (label: string) => ALL.find((one) => one.label === label);
const list = (label: string) => part(label) as PlanListPart<PlannedScene>;
const text = (label: string) => part(label) as PlanTextPart<PlannedScene>;
const valuesOf = (label: string, scene: PlannedScene, index?: number) =>
    Object.fromEntries(
        list(label)
            .fields(scene, NAMES, index)
            .map((field) => [field.key, field.defaultValue || ''])
    );

describe('the plan of a scene', () => {
    it('shows no stored code', () => {
        const shown = ALL.map((one) => one.read(SCENE, NAMES)).filter(Boolean);
        expect(JSON.stringify(shown)).not.toMatch(/\bT\d|sec_|"c1"|MODERATE|SUSPECTS|ELEVATE/);
        expect(plannedParts(SCENE_DETAILS, SCENE, NAMES)).toBe(
            'Styles, what it sets up, relationships, risk to the secrets, who learns what'
        );
    });

    it('saves a goal under both of its stored names', () => {
        expect(text('Goal').read(SCENE)).toBe('Get the ledger.');
        expect(text('Goal').change(SCENE, 'Run.')).toEqual({ objective: 'Run.', goal: 'Run.' });
    });

    it('keeps the threads of the scene and what happens to them together', () => {
        const threads = list('Threads');
        expect(threads.read(SCENE, NAMES)).toEqual([
            { heading: 'The second book', text: 'It is seen once.', notes: [] },
            { heading: 'The missing page', text: '', notes: [] }
        ]);
        expect(threads.change(SCENE, { thread_id: 'T1', scene_storyline: 'It burns.' }, 1)).toEqual({
            thread_storylines: [
                { thread_id: 'T2', scene_storyline: 'It is seen once.' },
                { thread_id: 'T1', scene_storyline: 'It burns.' }
            ],
            active_thread_ids: ['T2', 'T1']
        });
        expect(threads.remove(SCENE, 0)).toMatchObject({ active_thread_ids: ['T1'] });
    });

    it('says who learns what, and keeps how it was stored when nothing changed', () => {
        const discoveries = list('Who learns what');
        expect(discoveries.read(SCENE, NAMES)).toEqual([
            {
                heading: 'Mara Vance starts to suspect',
                text: 'Who cut the page',
                notes: [{ label: 'What tells them', text: 'The nick in the blade.' }]
            }
        ]);
        const values = valuesOf('Who learns what', SCENE, 0);
        const [stored] = SCENE.target_epistemic_deltas!;
        expect(discoveries.change(SCENE, values, 0).target_epistemic_deltas).toEqual([
            { ...stored, holder: 'Mara Vance' }
        ]);
        const learnt = discoveries.change(SCENE, { ...values, change: 'LEARNS', about: 'prop_flood' }, 0);
        expect(learnt.target_epistemic_deltas![0]).toMatchObject({
            proposition_id: 'prop_flood',
            operation: 'ACQUIRE',
            to_stance: 'BELIEVES_TRUE',
            to_confidence: 0.9
        });
        const read = (proposition_id: string) =>
            discoveries.read({ target_epistemic_deltas: [{ holder: 'Dov', proposition_id }] }, NAMES)![0]
                .text;
        expect(read('prop_flood')).toBe('The flood was planned.');
        expect(read('prop_long_gone')).toBe('Something no longer in the story');
        expect(read('the bell was cracked')).toBe('the bell was cracked');
        // Something the story does not know yet can be typed.
        const [, , about] = discoveries.fields(SCENE, NAMES);
        expect(about).toMatchObject({ type: 'text', required: true, defaultValue: '' });
        expect(about.options!.map(({ label }) => label)).toEqual(['Who cut the page', 'The flood was planned.']);
    });

    it('reads setups and relationships written as plain lines', () => {
        const setups = list('What it sets up');
        expect(setups.read(SCENE, NAMES)!.map((entry) => entry.text)).toEqual([
            'Dov lends her his knife.',
            'A bell rings.'
        ]);
        expect(setups.remove(SCENE, 0).plot_commitments).toEqual([
            { description: 'A bell rings.', exact_terms: 'Twice.' }
        ]);
        // The cover a planner repeated as the exact words stays the same as them.
        const covered: PlannedScene = {
            plot_commitments: [{ description: 'The count.', exact_terms: 'Forty-two.', cover: 'Forty-two.' }]
        };
        const values = { ...valuesOf('What it sets up', covered, 0), exact_terms: 'Forty-three.' };
        expect(setups.change(covered, values, 0).plot_commitments).toEqual([
            { description: 'The count.', exact_terms: 'Forty-three.', cover: 'Forty-three.', consequence: '' }
        ]);
        const changed = list('Relationships').change(SCENE, valuesOf('Relationships', SCENE, 0), 0);
        expect(changed.relationship_changes).toEqual(changed.relationship_shifts);
        expect(changed.relationship_changes).toEqual([
            { from: 'Mara Vance', to: 'Dov Kestrel', feeling: 'Wary.', trigger: 'The chain is cut.' }
        ]);
        expect(
            list('Relationships').read({ relationship_changes: ['They stop talking.'] }, NAMES)![0]
        ).toEqual({ heading: '', text: 'They stop talking.', notes: [] });
    });

    it('offers every style with its own words and keeps one it does not know', () => {
        const styles = list('Styles');
        expect(styles.read(SCENE, NAMES)!.map((entry) => entry.heading)).toEqual([
            'Subtextual evasion',
            'Slow burn'
        ]);
        expect(valuesOf('Styles', SCENE, 1)).toEqual({ style: 'Slow burn' });
        // The same one twice is one.
        expect(styles.change(SCENE, { style: 'Slow burn' }, 0)).toEqual({ modality_hand: ['Slow burn'] });
    });

    it('names the risk to the secrets and can take it away', () => {
        const risk = part('Risk to the secrets') as PlanChoicePart<PlannedScene>;
        expect(risk.read(SCENE)).toBe('Moderate');
        expect(risk.field(SCENE).options!.map(({ label }) => label)).toEqual([
            'Not set',
            'High',
            'Moderate',
            'Low'
        ]);
        expect(risk.change(SCENE, '')).toEqual({ epistemic_friction_level: '' });
    });

    it('names what changed in a plan once each', () => {
        expect(changedPartNames(['objective', 'goal', 'cast_ids', 'title', 'internal_thing'])).toEqual([
            'Goal',
            'Who is there',
            'Title'
        ]);
        expect(changedPartNames(['active_thread_ids', 'thread_storylines'])).toEqual(['Threads']);
    });
});

describe('the people in a scene', () => {
    const story = {
        cast: [
            { id: 'c1', name: 'Mara Vance' },
            { id: 'c2', name: 'Dov Kestrel' }
        ],
        character_states: { 'Mara Vance': { location: 'The pier', holding: 'A lamp' } }
    };

    it('are found however the scene names them, once each', () => {
        const scene = {
            title: 'x',
            characters_present: ['Mara Vance'],
            cast_ids: ['c1'],
            pov_character: 'Mara Vance'
        };
        const people = peopleInScene(story, scene, [
            { character: 'Dov Kestrel', characters_involved: ['c1'] }
        ]);
        expect(people.map(({ name }) => name)).toEqual(['Mara Vance', 'Dov Kestrel']);
        expect(stateEntry(people[0].name, people[0].state).notes).toEqual([
            { label: 'Where they are', text: 'The pier' },
            { label: 'What they carry', text: 'A lamp' }
        ]);
        expect(stateFields(people[0].state)).toHaveLength(7);
    });
});
