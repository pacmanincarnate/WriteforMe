import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { characterKnowledgeAt } from '@/domain/continuity';
import { projectStoryBeforeCoord } from '@/domain/lifecycle/temporalProjection';
import { gatherCharacterLines } from '@/pipeline/characterLinesPipeline';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import { useFeatureOptionsStore } from '@/stores';

/**
 * Two scenes are filed by the real Archivist commit, then the characters are asked for their lines
 * in the third: what each one is told has to be their own, and only what they had learned by then.
 */
const TRUTH = 'Dov forged the harbor ledger to cover the drowned crew.';
const PEOPLE = ['Mara Vance', 'Dov Hale', 'Pell Ames'];

const member = (id: string, name: string, corner: string, desire: string, details: Record<string, string>) => ({
    id,
    name,
    role: 'Harbor',
    corner_role: corner,
    core_desire: desire,
    initial_core_desire: desire,
    core_flaw: `${name} is stubborn.`,
    details: { story_events: 'Identified in conceptual worldbuilding', ...details }
});
const plan = (number: string, extra: Record<string, unknown> = {}) => ({
    number,
    title: `Scene ${number}`,
    setting: 'Harbor office',
    pov_character: 'Mara Vance',
    characters_present: PEOPLE,
    scene_events: 'PLANNED: Dov runs.',
    ...extra
});
const tie = (current: string, hidden_tension: string, trust_level: number) => ({
    current,
    initial_feeling: current,
    hidden_tension,
    initial_hidden_tension: hidden_tension,
    trust_level,
    initial_trust_level: trust_level,
    created_coord: '0.0',
    history: [{ chapter: 'Act 1, Starting', coord: '0.0', feeling: current, trust_level, hidden_tension }]
});

const base = {
    id: 'harbor',
    title: 'Harbor',
    genre: 'Mystery',
    author_note: 'Keep it dry.',
    cast: [
        member('C1', 'Mara Vance', 'MAIN_CHARACTER', 'To keep the harbor open.', {
            history: 'Her father drowned off the point.',
            deep_profile: '"I count the boats twice," she says.'
        }),
        member('C2', 'Dov Hale', 'THE_CHALLENGER', 'To be forgiven.', {
            deep_profile: `"Paper is patient," he says. ${TRUTH}`
        }),
        member('C3', 'Pell Ames', 'SUPPORTING', 'To get paid.', { deep_profile: '"Not my boat," he says.' })
    ],
    sequences: [{ number: 1, title: 'One', parent_act: 1 }],
    scenes: {
        '0': [
            plan('1.1'),
            plan('1.2', { characters_present: ['Mara Vance', 'Pell Ames'] }),
            plan('1.3', {
                entrance_conditions: 'Mara has the ledger open. Dov is at the door with Pell.',
                main_character_heart: 'She wants to be wrong about him.',
                other_character_heart: 'Dov pushes her to close the book for the night.'
            }),
            plan('1.4')
        ]
    },
    relationships: {
        'Mara Vance->Dov Hale': tie('A trusted colleague', 'Wonders why he stays late', 7),
        'Dov Hale->Mara Vance': tie('Fond of her', TRUTH, 6)
    },
    secret_vault: [
        {
            id: 'sec1',
            title: 'The forgery',
            truth: TRUTH,
            status: 'dormant',
            known_by: ['Dov Hale'],
            concealed_from: ['Mara Vance', 'Pell Ames'],
            reveal_anchor: { act_number: 3, sequence_number: 6 },
            cover_story: { public_belief: 'The books are in order.', character_masks: {} }
        }
    ],
    prose: {
        '0-0': { final: 'Mara found a torn page. Dov said the rain got in.' },
        '0-1': { final: 'Pell told Mara he saw Dov burn paper.' }
    },
    lore: [],
    character_states: {}
};

const state = (name: string, emotional_state: string, unresolved_tension: string, physical_state: string) => ({
    name,
    emotional_state,
    unresolved_tension,
    physical_state,
    location: 'Harbor office'
});
const learns = (holder_id: string, new_claim_text: string, stance: string, confidence: number, teller?: string) => ({
    operation: 'ACQUIRE',
    holder_id,
    new_claim_text,
    stance,
    confidence,
    source_type: teller ? 'TOLD_BY_AGENT' : 'INFERRED',
    ...(teller ? { source_agent_id: teller } : {})
});

const REPORTS: Record<number, [Record<string, unknown>, Record<string, unknown>]> = {
    0: [
        {
            scene_synopsis: 'Mara finds a torn ledger page and Dov blames the rain for the damage.',
            cast_updates: [
                { name: 'Mara Vance', append_story_events: 'Found a torn page in the books.' },
                { name: 'Dov Hale', append_story_events: 'Told Mara the rain tore the page.' }
            ],
            character_state_updates: [
                state('Mara Vance', 'Uneasy', 'Why the page is torn', 'Soaked'),
                state('Dov Hale', 'Frightened', 'Whether she believed him', 'Burned left hand')
            ],
            epistemic_transitions: [
                learns('Mara Vance', 'The rain tore the page', 'BELIEVES_TRUE', 0.9, 'Dov Hale'),
                learns('Dov Hale', 'Mara accepted the story about the rain', 'BELIEVES_TRUE', 0.9)
            ]
        },
        {
            continuity_handoff: ['The torn page is in the coat Mara is wearing.'],
            entity_creations: [
                { temp_id: 'new_1', primitive: 'object', subtype: 'key_item', canonical_name: 'Torn Page', attached_to: 'Mara Vance' }
            ],
            pinned_flag_creations: [
                { entity_id: 'Dov Hale', statement: 'Dov promised Mara a full audit by Friday.', flag_kind: 'promise' }
            ]
        }
    ],
    1: [
        {
            scene_synopsis: 'Pell privately tells Mara that he watched Dov burning paper by the slip.',
            cast_updates: [
                {
                    name: 'Mara Vance',
                    append_story_events: 'Heard from Pell that Dov burned paper.',
                    update_goals: 'To learn what Dov burned.'
                }
            ],
            character_state_updates: [state('Mara Vance', 'Coldly angry', 'What he burned', 'Dry again')],
            relationship_updates: [
                {
                    from: 'Mara Vance',
                    to: 'Dov Hale',
                    new_feeling: 'No longer trusts him',
                    trigger: 'Pell talked',
                    trust_level: 2,
                    hidden_tension: 'Plans to catch him out'
                }
            ],
            epistemic_transitions: [
                learns('Mara Vance', 'Dov burned papers by the slip', 'SUSPECTS_TRUE', 0.6, 'Pell Ames'),
                learns('Pell Ames', 'Mara will protect him if he talks', 'BELIEVES_TRUE', 0.9)
            ]
        },
        { continuity_handoff: ['Pell has asked Mara to keep his name out of it.'] }
    ],
    3: [
        {
            scene_synopsis: 'Mara fires Dov on the pier after everything between them falls apart.',
            cast_updates: [
                { name: 'Mara Vance', append_story_events: 'LATER fired Dov.', update_goals: 'LATER goal.' }
            ],
            character_state_updates: [state('Mara Vance', 'LATER mood', 'LATER worry', 'LATER body')],
            relationship_updates: [
                { from: 'Mara Vance', to: 'Dov Hale', new_feeling: 'LATER hates him', trigger: 'x', trust_level: 1, hidden_tension: 'LATER tension' }
            ],
            epistemic_transitions: [learns('Mara Vance', 'LATER belief', 'BELIEVES_TRUE', 0.9)]
        },
        {
            pinned_flag_creations: [{ entity_id: 'Mara Vance', statement: 'LATER promise to the crew.', flag_kind: 'promise' }],
            entity_creations: [
                { temp_id: 'new_2', primitive: 'object', subtype: 'key_item', canonical_name: 'LATER Key', attached_to: 'Mara Vance' }
            ]
        }
    ]
};

const context = (callAI: (prompt: string, label: string) => string) =>
    ({
        getStory: () => null,
        setLoadingStep: vi.fn(),
        showToast: vi.fn(),
        logPipelineValidation: vi.fn(),
        getSlopConfig: () => ({ enableSlopAudit: false, enableUpstreamNameAudit: false }),
        callAI: async (prompt: string, _system: string, _json: boolean, label: string) => callAI(prompt, label)
    }) as unknown as PipelineRuntimeContext;

const file = (story: PipelineStory, s: number): Promise<PipelineStory> =>
    runPostSceneMemoryUpdate(
        context((_prompt, label) => JSON.stringify(REPORTS[s][label.includes('1/2') ? 0 : 1])),
        story,
        0,
        s
    );

async function ask(story: PipelineStory, answer = '<wants>To leave.</wants><line>It is late.</line>') {
    const prompts: Record<string, string> = {};
    const output = await gatherCharacterLines(
        context((prompt, label) => {
            prompts[PEOPLE.find((name) => label.includes(name)) || label] = prompt;
            return answer;
        }),
        {
            story: story as never,
            scene: base.scenes['0'][2],
            seq: 0,
            s: 2,
            scenesInSequence: 4,
            sequenceNumber: 1,
            activeCast: story.cast as never
        }
    );
    return { prompts, output };
}

describe('what each character is told about the story so far', () => {
    let story: PipelineStory;
    let mara = '';
    let dov = '';
    let pell = '';

    beforeAll(async () => {
        useFeatureOptionsStore.getState().setOption('characterLines', 'all' as never);
        story = await file(await file(base as unknown as PipelineStory, 0), 1);
        const { prompts } = await ask(story);
        [mara, dov, pell] = PEOPLE.map((name) => prompts[name]);
    });
    afterAll(() => useFeatureOptionsStore.getState().setOption('characterLines', 'off' as never));

    it('gives them their own events, beliefs, goal, mood, objects and relationships', () => {
        expect(mara).toContain('- Found a torn page in the books.\n- Heard from Pell that Dov burned paper.');
        expect(mara).toContain('You are sure of this: The rain tore the page (Dov Hale told you)');
        expect(mara).toContain('You suspect this: Dov burned papers by the slip (Pell Ames told you)');
        expect(mara).toContain('You are sure of this: The books are in order.');
        expect(mara).toContain('What you want most: To keep the harbor open.\nWhat you are after right now: To learn what Dov burned.');
        expect(mara).toContain('Mood: Coldly angry\nWhat is bothering you: What he burned\nYour body: Dry again');
        expect(mara).toContain('What you have with you:\n- Torn Page');
        expect(mara).toContain('Dov Hale: No longer trusts him. Trust: Distrustful. Unspoken: Plans to catch him out.');
        expect(dov).toContain('What you have promised or owe:\n- Dov promised Mara a full audit by Friday.');
        expect(dov).toContain('Your body: Burned left hand');
        expect(pell).toContain('You are sure of this: Mara will protect him if he talks');
        expect(mara).not.toContain('conceptual worldbuilding');
    });

    it('puts the character first and the scene after', () => {
        const order = ['who_you_are', 'what_you_know', 'how_you_feel', 'how_you_see_them', 'the_moment', 'story_register', 'author_note'];
        const found = order.map((tag) => mara.indexOf(`<${tag}>`));
        expect(found.every((at) => at >= 0)).toBe(true);
        expect([...found].sort((a, b) => a - b)).toEqual(found);
    });

    it('tells nobody what only someone else knows', () => {
        expect(dov).not.toMatch(/burned paper|protect him|name out of it|Torn Page|catch him out/i);
        expect(pell).not.toMatch(/audit|Frightened|catch him out|accepted the story/i);
        expect(mara).not.toMatch(/Frightened|Burned left hand|accepted the story|protect him/);
        for (const brief of [mara, dov, pell]) expect(brief).not.toContain('PLANNED');
        expect(pell).not.toContain('What you are pushing for');
        expect(dov).toContain('What you are pushing for: Dov pushes her');
    });

    it('lets only its keeper know a secret, and who they keep it from', () => {
        expect(dov).toContain(`What you are hiding:\n- ${TRUTH} The story people accept: The books are in order.`);
        expect(dov).toContain('Here, you are keeping it from Mara Vance and Pell Ames.');
        expect(dov).not.toContain('You are sure of this: The books are in order.');
        expect(dov).not.toContain('[Private Personal Motivation]');
        expect(mara).not.toMatch(/forged/i);
        expect(pell).not.toMatch(/forged/i);
    });

    it('drops a line that gives the secret away before the writer sees it', async () => {
        const { output } = await ask(
            story,
            '<wants>To hide that Dov forged the harbor ledger over the drowned crew.</wants>' +
                '<line>I forged the harbor ledger to cover the drowned crew.</line><line>Leave the books, Mara.</line>'
        );
        expect(output).toContain('Leave the books, Mara.');
        expect(output).not.toMatch(/forged/i);
    });

    it('shows a rewrite of an earlier scene nothing from later ones', async () => {
        const later = await file({ ...story, prose: { ...(story.prose as object), '0-3': { final: 'Dov was fired.' } } }, 3);
        expect(JSON.stringify(later)).toContain('LATER goal.');
        const { prompts } = await ask(later);
        expect(prompts['Mara Vance']).not.toContain('LATER');
        expect(prompts['Mara Vance']).toBe(mara);
    });

    it('names the accepted story, not the truth, to someone who only suspects', () => {
        const graph = structuredClone(story.epistemic_graph) as { holds_belief_edges: Array<Record<string, unknown>> };
        graph.holds_belief_edges.push({
            id: 'hb_hunch',
            holder_id: 'char_c1',
            proposition_id: 'prop_sec1_truth',
            stance: 'SUSPECTS_TRUE',
            confidence: 0.45,
            source_type: 'INFERRED',
            acquired_at_scene: '1.2',
            invalidated_at_scene: null,
            emotional_charge: 0.5
        });
        const now = projectStoryBeforeCoord({ ...story, epistemic_graph: graph } as Record<string, unknown>, '1.3');
        const [self, ...others] = now.cast as never[];
        const { knowledge } = characterKnowledgeAt(now, self, others, '1.3');
        expect(knowledge.secrets).toEqual([]);
        expect(knowledge.beliefs).toContain('You suspect this is not the whole story: The books are in order.');
        expect(knowledge.beliefs.join('\n')).not.toMatch(/forged/i);
    });
});
