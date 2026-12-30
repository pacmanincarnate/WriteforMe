import { describe, expect, it } from 'vitest';
import {
    beliefChanges,
    beliefSource,
    buildKnownFacts,
    buildSecretReports,
    castChoices,
    latestWrittenScene,
    saveBelief,
    saveProposition,
    saveSecret,
    sceneChoices,
    sourceChoices,
    stanceChoice,
    storedSource,
    storedStance,
    type ContinuityStoryState,
    type KnownFact
} from '@/domain/continuity';

const base = (): ContinuityStoryState =>
    ({
        id: 'story_1',
        cast: [
            { id: 'c1', name: 'Jo' },
            { id: 'c2', name: 'Hubert' }
        ],
        sequences: [{ number: 1 }, { number: 2 }],
        scenes: { '0': [{ title: 'The Pier' }, { title: 'Scene 2' }], '1': [{ title: 'The Letter' }] },
        prose: { '0-0': { final: 'Fog.' }, '0-1': { final: 'Rain.' } }
    }) as unknown as ContinuityStoryState;

function told(): ContinuityStoryState {
    let story = saveProposition(base(), { id: 'forged', claim_text: 'Hubert forged the letter', subject_id: 'Hubert' });
    story = saveProposition(story, {
        id: 'burnt',
        claim_text: 'The letter is burnt',
        objective_truth: 'FALSE',
        world_valid_from_scene: '1.2'
    });
    story = saveBelief(story, { holder_id: 'meta_reader', proposition_id: 'forged', acquired_at_scene: '1.1' });
    return saveBelief(story, {
        holder_id: 'Jo',
        proposition_id: 'forged',
        stance: 'BELIEVES_FALSE',
        source_type: 'TOLD_BY_AGENT',
        source_agent_id: 'Hubert',
        acquired_at_scene: '1.2'
    });
}

const said = ({ holders }: KnownFact) =>
    holders.map(({ people, stance, how }) => [people.map(({ name }) => name).join('+'), stance, how]);

describe('who knows what', () => {
    it('says it in words, newest fact first', () => {
        const [burnt, forged] = buildKnownFacts(told(), { at: '1.2' });
        expect(burnt).toMatchObject({ text: 'The letter is burnt', truth: 'Not true', when: 'From Scene 1.2', holders: [] });
        expect(forged).toMatchObject({ text: 'Hubert forged the letter', truth: '', when: '', fooled: ['Jo'] });
        expect(said(forged)).toEqual([
            ['The reader', 'knows it', 'since Scene 1.1'],
            ['Jo', 'thinks it is false', 'told by Hubert in Scene 1.2']
        ]);
    });

    it('shows only what holds and what is believed at the scene', () => {
        const [only, ...rest] = buildKnownFacts(told(), { at: '1.1' });
        expect(rest).toEqual([]);
        expect(said(only).map(([who]) => who)).toEqual(['The reader']);
        expect(only.fooled).toEqual([]);
    });

    it('narrows to one person and to a word, also of a person the fact is about', () => {
        const story = told();
        const [jo] = castChoices(story);
        expect(buildKnownFacts(story, { at: '1.2', holder: jo.value }).map(({ id }) => id)).toEqual(['forged']);
        expect(buildKnownFacts(story, { at: '1.2', query: 'BURNT' }).map(({ id }) => id)).toEqual(['burnt']);
        expect(buildKnownFacts(story, { at: '1.2', query: 'hubert' }).map(({ id }) => id)).toEqual(['forged']);
    });

    it('leaves out the empty cover story the graph stores for a secret without one', () => {
        const story = saveProposition(base(), { id: 'none', claim_text: 'Standard baseline circumstances.' });
        expect(buildKnownFacts(story, { at: '1.1' })).toEqual([]);
    });

    it('reads a weak belief, an older stance and a code without words', () => {
        expect(stanceChoice({ stance: 'BELIEVES_TRUE', confidence: 0.4 })).toBe('HALF_BELIEVES');
        expect(stanceChoice({ stance: 'SUSPECTS', confidence: 0.4 })).toBe('SUSPECTS_TRUE');
        expect(stanceChoice(storedStance('HALF_BELIEVES') as Parameters<typeof stanceChoice>[0])).toBe('HALF_BELIEVES');
        const story = saveBelief(told(), {
            holder_id: 'Hubert',
            proposition_id: 'forged',
            stance: 'BELIEVES',
            source_type: 'overheard_at_the_door'
        });
        const [, forged] = buildKnownFacts(story, { at: '1.2' });
        expect(said(forged).at(-1)).toEqual(['Hubert', 'knows it', 'overheard at the door in Scene 1.1']);
    });

    it('puts people who came to the same belief the same way on one line', () => {
        const everyone = ['Jo', 'Hubert'].reduce(
            (story, holder_id) =>
                saveBelief(story, { holder_id, proposition_id: 'burnt', source_type: 'TOLD_BY_AGENT', acquired_at_scene: '0.0' }),
            told()
        );
        const [burnt] = buildKnownFacts(everyone, { at: '1.2' });
        expect(said(burnt)).toEqual([['Jo+Hubert', 'believe it', '']]);
    });

    it('keeps how someone knows through the form, with everyone who can have told them', () => {
        const source = beliefSource({ source_type: 'TOLD_BY_AGENT', source_agent_id: 'char_c2' });
        expect(storedSource(source)).toEqual({ source_type: 'TOLD_BY_AGENT', source_agent_id: 'char_c2' });
        const caught = beliefSource({ id: 'hb_cascade_1', source_type: 'INFERRED', source_agent_id: 'char_c2' });
        const labels = sourceChoices(told(), caught).map(({ label }) => label);
        expect(beliefSource({ source_type: 'TOLD_BY_AGENT', source_agent_id: 'entity_world' })).toBe('TOLD_BY_AGENT');
        expect(labels).toEqual([
            'First hand', 'Worked it out', 'Always believed it', 'Told by Jo', 'Told by Hubert', 'Was told', 'Caught Hubert lying'
        ]);
    });

    it('lists the scenes and opens on the last written one', () => {
        expect(sceneChoices(base()).map(({ label }) => label)).toEqual([
            'Before the story',
            'Scene 1.1 · The Pier',
            'Scene 1.2',
            'Scene 2.1 · The Letter'
        ]);
        expect(latestWrittenScene(base())).toBe('1.2');
        expect(latestWrittenScene({ ...base(), prose: {} } as ContinuityStoryState)).toBe('0.0');
    });
});

describe('what changed', () => {
    it('tells lies found out and conclusions in story order', () => {
        const story = {
            ...base(),
            epistemic_graph: {
                propositions: {},
                holds_belief_edges: [],
                second_order_edges: [],
                sleep_cycle_log: [{ scene: '2.1', character: 'c2', claim: 'She knows', operation: 'DEDUCE_PROPOSITION' }],
                cascade_log: [
                    { scene_coord: '1.2', holder_id: 'c1', liar_agent_id: 'c2', downgraded_edges_count: 3 },
                    { scene_coord: '1.1', holder_id: 'c1', exposed_liar_id: 'c2', affected_count: 0 }
                ]
            }
        } as unknown as ContinuityStoryState;
        expect(beliefChanges(story)).toEqual([
            { scene: '1.1', text: 'Jo caught Hubert lying', quote: '' },
            { scene: '1.2', text: 'Jo caught Hubert lying and now doubts 3 things Hubert said', quote: '' },
            { scene: '2.1', text: 'Hubert worked something out', quote: 'She knows' }
        ]);
        expect(beliefChanges(base())).toEqual([]);
    });
});

describe('secrets', () => {
    const withSecrets = (...secret_vault: unknown[]) => ({ ...base(), secret_vault }) as unknown as ContinuityStoryState;
    const stateOf = (secret: unknown) => buildSecretReports(withSecrets(secret))[0].state;

    it('says in one line how long a secret stays hidden', () => {
        expect(stateOf({ status: 'dormant' })).toMatch(/^Hidden until Sequence \d+$/);
        expect(stateOf({ status: 'dormant', category: 'red_herring', reveal_target_sequence: 5 })).toBe(
            'Red herring, hidden until Sequence 5'
        );
        expect(stateOf({ status: 'dormant', reveal_anchor: { sequence_number: 8 } })).toBe('Hidden until Sequence 8');
        expect(stateOf({ status: 'seeded', reveal_target_sequence: 7 })).toBe('Hinted at, comes out in Sequence 7');
        expect(stateOf({ status: 'dormant', reveal_book: 2, reveal_anchor: { sequence_number: 99 } })).toBe('Held for Book 2');
        expect(stateOf({ status: 'revealed', revealed_in_scene: '8.2' })).toBe('Came out in Scene 8.2');
        expect(stateOf({ status: 'revealed' })).toBe('Out in the open');
    });

    it('offers to write in a clue only where the text is written without it', () => {
        const [{ clues }] = buildSecretReports(
            withSecrets({
                id: 's1',
                clue_schedule: [
                    { sequence_number: 1, behavioral_directive: 'She pockets the key' },
                    null,
                    { sequence_number: 1, directive: 'Ash on the sill', seeded_in_prose: true, seeded_in_scene: '1.2' },
                    { sequence_number: 2, directive: 'The clock is wrong' }
                ]
            })
        );
        expect(clues.map(({ index, placed, canWriteIn }) => [index, placed, canWriteIn])).toEqual([
            [0, '', true],
            [2, 'In Scene 1.2', false],
            [3, '', false]
        ]);
    });

    it('reads the masks, and saves the cover story back in the shape it came in', () => {
        const cover_story = {
            public_belief: 'A burglar',
            character_masks: { Jo: { trait_mask: 'Plays the fool' }, Hubert: null }
        };
        const story = withSecrets({ id: 'a', cover_story }, { id: 'b', cover_story: 'An accident' });
        expect(buildSecretReports(story)[0]).toMatchObject({
            title: 'Secret 1',
            cover: 'A burglar',
            masks: [{ name: 'Jo', text: 'Plays the fool' }]
        });
        const draft = { title: 'The key', truth: 'It was Jo', cover: 'A cat' };
        const saved = saveSecret(saveSecret(story, 0, draft), 1, draft).secret_vault;
        expect(saved).toEqual([
            { id: 'a', title: 'The key', truth: 'It was Jo', cover_story: { ...cover_story, public_belief: 'A cat' } },
            { id: 'b', title: 'The key', truth: 'It was Jo', cover_story: 'A cat' }
        ]);
    });
});
