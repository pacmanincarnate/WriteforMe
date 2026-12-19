import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_FORM, NARRATIVE_MODES } from '@/config';
import { CACHE_POINT, SCENE_SECTION_TIERS, cacheOrderProblems, takeCachePoint } from '@/domain/prompt/cacheLayout';
import { computeSequenceLengthPlan } from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import { buildProseContext } from '@/pipeline/proseContext';
import { parseCommitmentsBlock } from '@/pipeline/sceneBlueprintBlockHelpers';
import { scenePlannerFormat } from '@/pipeline/plannerFormats';
import { PROMPTS } from '@/prompts';
import { requiredTagsOf } from '@/prompts/overrides';

function collectTopLevelTags(prompt: string): string[] {
    const tags: string[] = [];
    const stack: string[] = [];
    const rx = /<(\/?)([a-z0-9_]+)(?:\s[^<>]*?)?(\/?)>/gi;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(prompt)) !== null) {
        const isClosing = m[1] === '/';
        const tag = m[2];
        const isSelfClosing = m[3] === '/';
        if (isSelfClosing) {
            if (stack.length === 0) tags.push(tag);
            continue;
        }
        if (isClosing) {
            const idx = stack.lastIndexOf(tag);
            if (idx >= 0) stack.splice(idx);
            continue;
        }
        if (stack.length === 0) tags.push(tag);
        stack.push(tag);
    }
    return tags;
}

function makeRichSceneContextStory(overrides: Record<string, unknown> = {}) {
    const baseForm = DEFAULT_STORY_FORM;
    const pinnedForm = {
        ...baseForm,
        acts: baseForm.acts.map((act) => ({
            ...act,
            sequences: act.sequences.map((seq) =>
                seq.number === 2
                    ? { ...seq, pinned: 'Mara burns the duplicate manifest on the pier.' }
                    : seq
            )
        }))
    };

    return {
        id: 'scene-ctx-1',
        title: 'The Salt Ledger',
        concept: 'A harbor clerk uncovers a customs smuggling ring.',
        heart_of_the_dilemma: 'Loyalty vs. survival under guild law.',
        core_thematic_argument: 'Silence protects the guilty until it costs the innocent.',
        starting_value_state: 'Complicit caution',
        ending_value_state: 'Open reckoning',
        status_quo: 'Fogbound harbor routines.',
        story_so_far: 'Mara inspected Pier Four at dawn.',
        target_word_count: 85000,
        book_type: 'full_length',
        author_note: 'Keep scenes tactile and grounded.',
        strict_anti_patterns: 'No mastermind chess posturing.',
        form: pinnedForm,
        style: {
            pov: 'Third Person, Close',
            tense: 'Past Tense',
            genre: 'Maritime Mystery',
            mood: 'Salt-bitten and tense'
        },
        cast: [
            {
                id: 'c1',
                name: 'Mara Vance',
                role: 'Protagonist',
                core_flaw: 'Withholds trust',
                core_desire: 'Clear her crew',
                why_it_makes_sense: 'She watched her captain vanish after speaking up.',
                what_it_costs_them: 'Her crew thinks she is cold.',
                the_hidden_trap: 'Hoarding ledger copies isolates her allies.',
                the_wake_up_call: 'Dov risks his badge to warn her.',
                human_sympathy: 'Leaves warm tea for the night watch.'
            },
            {
                id: 'c2',
                name: 'Dov Kestrel',
                role: 'Harbor Inspector',
                core_flaw: 'Rigid obedience',
                core_desire: 'Expose the smuggling ring'
            }
        ],
        relationships: {
            'Mara Vance->Dov Kestrel': {
                current: 'Wary alliance',
                trust_level: 4,
                hidden_tension: 'Both suspect the other hides a key.'
            }
        },
        threads: [
            { id: 'T1', name: 'Vault Break', description: 'Crack the tide lock.' },
            { id: 'T2', name: 'Harbor Watch', description: 'Evade Dov’s blockade.' }
        ],
        acts: [
            {
                number: 1,
                title: 'Act I: Low Tide',
                act_mandate: 'Establish the harbor.',
                act_end_handoff: {
                    point_of_no_return: 'ACT_1_PNR_CUT_HARBOR_CHAIN',
                    thread_positions: [{ thread_id: 'T1', state: 'Alarm sounded at the lockhouse' }]
                }
            },
            {
                number: 2,
                title: 'Act II: Rising Tide',
                act_mandate: 'Escalate pressure.'
            },
            {
                number: 3,
                title: 'Act III: High Water',
                act_mandate: 'Settle the harbor.'
            }
        ],
        sequences: [
            {
                number: 1,
                parent_act: 1,
                title: 'Arrivals',
                description: 'Mara checks the outer breakwater.'
            },
            {
                number: 2,
                parent_act: 1,
                title: 'Lock-In',
                description: 'Mara crosses the threshold.',
                ending_hook: 'The chain snaps.',
                next_sequence_boundary_guard: 'Reserve Drydock Vault arrival for Sequence 3.'
            },
            {
                number: 3,
                parent_act: 2,
                title: 'New Ground',
                description: 'Drydock Vault inspection.'
            }
        ],
        scenes: {
            '0': [
                {
                    number: '1.1',
                    title: 'Fog on Pier Four',
                    pov_character: 'Mara Vance',
                    setting: 'Pier Four',
                    scene_events: `${'A'.repeat(240)} TAIL_BEYOND_220_CHARS`,
                    exit_hook: 'Lantern light sweeps the water.'
                }
            ]
        },
        story_memory: {
            scenes: {
                '0-0': {
                    key: '0-0',
                    seqIdx: 0,
                    sceneIdx: 0,
                    sceneNumber: '1.1',
                    title: 'Fog on Pier Four',
                    synopsis: 'ARCHIVIST_SYNOPSIS_MARA_SECURED_THE_BRASS_SEAL',
                    updatedAt: 1
                }
            }
        },
        epistemic_graph: {
            version: 1,
            entities: {},
            propositions: {
                prop_root_lie: {
                    id: 'prop_root_lie',
                    subject_id: 'c1',
                    predicate: 'HOLDS_ROOT_LIE',
                    object_id: '',
                    claim_text: 'ROOT_LIE_SHOULD_NOT_BE_IN_KNOWLEDGE_LIST',
                    benign_behavioral_tell: '',
                    benign_cover_interpretation: '',
                    objective_truth: 'FALSE',
                    world_valid_from_scene: '0.0',
                    world_valid_to_scene: null,
                    activation_context: [],
                    tell_seeded_scenes: []
                },
                prop_floodgate: {
                    id: 'prop_floodgate',
                    subject_id: 'c1',
                    predicate: 'ESTABLISHED_FACT',
                    object_id: '',
                    claim_text: 'The east floodgate seal is cracked',
                    benign_behavioral_tell: '',
                    benign_cover_interpretation: '',
                    objective_truth: 'TRUE',
                    world_valid_from_scene: '1.1',
                    world_valid_to_scene: null,
                    activation_context: [],
                    tell_seeded_scenes: []
                },
                prop_beacon: {
                    id: 'prop_beacon', subject_id: 'c2', predicate: 'ESTABLISHED_FACT', object_id: '',
                    claim_text: 'The breakwater beacon was lit at midnight',
                    benign_behavioral_tell: '', benign_cover_interpretation: '',
                    objective_truth: 'TRUE', world_valid_from_scene: '1.1', world_valid_to_scene: null,
                    activation_context: [], tell_seeded_scenes: []
                }
            },
            holds_belief_edges: [
                {
                    id: 'b1',
                    holder_id: 'c1',
                    proposition_id: 'prop_floodgate',
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.95,
                    source_type: 'DIRECT',
                    acquired_at_scene: '1.1',
                    invalidated_at_scene: null,
                    emotional_charge: 0.3
                },
                {
                    id: 'b2',
                    holder_id: 'c2',
                    proposition_id: 'prop_floodgate',
                    stance: 'SUSPECTS_TRUE',
                    confidence: 0.45,
                    source_type: 'INFERENCE',
                    acquired_at_scene: '1.1',
                    invalidated_at_scene: null,
                    emotional_charge: 0.2
                },
                {
                    id: 'b3', holder_id: 'c1', proposition_id: 'prop_beacon', stance: 'DOUBTS',
                    confidence: 0.25, source_type: 'INFERENCE', acquired_at_scene: '1.1',
                    invalidated_at_scene: null, emotional_charge: 0.1
                }
            ],
            second_order_edges: [],
            cascade_log: []
        },
        ...overrides
    };
}

describe('Scene Prompt Context, Cache Layout & Plain-Craft Alignment', () => {
    it('maintains bidirectional schema sync, zero requiredTagsOf leaks, and valid cache order', () => {
        expect(requiredTagsOf(PROMPTS.scenePlannerAgent)).toEqual([]);
        expect(requiredTagsOf(PROMPTS.sceneReview)).toEqual([]);

        const story = makeRichSceneContextStory();
        const shared = buildSceneSharedContext({
            story: story as never,
            seqIdx: 1,
            currentSequence: story.sequences[1] as never,
            currentSeqNum: 2,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(story as never, 1),
            sequenceLoreBlock: '<relevant_lore>\nGuild law forbids night unloading.\n</relevant_lore>'
        });

        expect(shared.endsWith(CACHE_POINT)).toBe(true);
        const stripped = takeCachePoint(shared + '\n<output_format_description>fmt</output_format_description>');
        expect(stripped.cacheSplitIndex).not.toBeNull();
        expect(cacheOrderProblems(stripped.prompt, SCENE_SECTION_TIERS)).toEqual([]);

        const topTags = Array.from(new Set(collectTopLevelTags(stripped.prompt)));
        for (const tag of topTags) {
            expect(SCENE_SECTION_TIERS[tag]).toBeDefined();
            if (tag !== 'output_format_description') {
                expect(PROMPTS.scenePlannerAgent).toContain(`<${tag}>`);
            }
        }
    });

    it('scrubs technical jargon from prompts, context, and output format', () => {
        const story = makeRichSceneContextStory();
        const shared = buildSceneSharedContext({
            story: story as never,
            seqIdx: 1,
            currentSequence: story.sequences[1] as never,
            currentSeqNum: 2,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(story as never, 1),
            sequenceLoreBlock: ''
        });
        const fmt = scenePlannerFormat({
            seqNumber: 2,
            idealScenes: 4,
            floor: 3,
            rangeMin: 3,
            rangeMax: 5,
            threads: [{ id: 'T1', name: 'Vault Break' }],
            castNames: ['Mara Vance', 'Dov Kestrel']
        });

        for (const blob of [PROMPTS.scenePlannerAgent, PROMPTS.sceneReview, shared, fmt]) {
            expect(blob).not.toContain('target_epistemic_deltas');
            expect(blob).not.toContain('epistemic_friction_level');
            expect(blob).not.toContain('activation_contexts');
            expect(blob).not.toContain('AI Pitfall');
            expect(blob).not.toContain('modality_hand');
        }
    });

    it('prefers Archivist synopsis, scopes act_end_handoff to final sequence of act, includes author_fixed_point, and formats plain holder stances', () => {
        const story = makeRichSceneContextStory();
        // Sequence 2 is final sequence of Act 1 and has a pinned beat
        const seq2Prompt = buildSceneSharedContext({
            story: story as never,
            seqIdx: 1,
            currentSequence: story.sequences[1] as never,
            currentSeqNum: 2,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(story as never, 1),
            sequenceLoreBlock: ''
        });
        expect(seq2Prompt).toContain('<overall_story_information>');
        expect(seq2Prompt).toContain('<concept>A harbor clerk uncovers a customs smuggling ring.</concept>');
        expect(seq2Prompt).toContain('<core_thematic_argument>');
        expect(seq2Prompt).toContain('<value_arc>Complicit caution -> Open reckoning</value_arc>');
        expect(seq2Prompt).toContain('<opening_status_quo>Fogbound harbor routines.</opening_status_quo>');
        expect(seq2Prompt).not.toContain('World Baseline:');
        expect(seq2Prompt).not.toContain('World Bible:');
        expect(seq2Prompt).toContain('<genre_classification>');
        expect(seq2Prompt).toContain('<tone_and_atmosphere>');
        expect(seq2Prompt).toContain('Why it makes sense: She watched her captain vanish');
        expect(seq2Prompt).toContain('Cost: Her crew thinks she is cold.');
        expect(seq2Prompt).toContain('Hidden trap: Hoarding ledger copies');
        expect(seq2Prompt).toContain('Wake-up call: Dov risks his badge');
        expect(seq2Prompt).toContain('Boundary:');
        expect(seq2Prompt.indexOf('<world_primer>')).toBeLessThan(
            seq2Prompt.indexOf('<scene_styles_catalog>')
        );
        expect(seq2Prompt.indexOf('<narrative_threads>')).toBeLessThan(
            seq2Prompt.indexOf('<scene_styles_catalog>')
        );
        expect(seq2Prompt).not.toContain('trust_level');
        expect(seq2Prompt).toContain('<trust>');
        const seqAssignmentSlice = seq2Prompt.slice(seq2Prompt.indexOf('<sequence_assignment'));
        expect(seqAssignmentSlice).not.toContain('Boundary Guard');
        expect(seq2Prompt).toContain('ARCHIVIST_SYNOPSIS_MARA_SECURED_THE_BRASS_SEAL');
        expect(seq2Prompt).toContain('<act_end_handoff act="1">');
        expect(seq2Prompt).toContain('ACT_1_PNR_CUT_HARBOR_CHAIN');
        expect(seq2Prompt).toContain('<author_fixed_point>');
        expect(seq2Prompt).toContain('Mara burns the duplicate manifest on the pier.');
        expect(seq2Prompt).toContain('<what_characters_know_and_suspect>');
        expect(seq2Prompt).toContain('Mara Vance: knows; Dov Kestrel: suspects');
        expect(seq2Prompt).toContain('Mara Vance: doubts');
        expect(seq2Prompt).not.toContain('ROOT_LIE_SHOULD_NOT_BE_IN_KNOWLEDGE_LIST');

        // Sequence 1 is NOT final sequence of Act 1 -> no act_end_handoff
        const seq1Prompt = buildSceneSharedContext({
            story: story as never,
            seqIdx: 0,
            currentSequence: story.sequences[0] as never,
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(story as never, 0),
            sequenceLoreBlock: ''
        });
        expect(seq1Prompt).not.toContain('<act_end_handoff');
    });

    it('aligns Writing Agent <scene_brief>: suppresses Scene Dynamics when non-neutral <scene_style> is active, formats structured commitments, and frames counterpart pressure by POV mode', () => {
        const story = makeRichSceneContextStory();
        const scene = {
            number: '1.1',
            title: 'Harbor Bench',
            pov_character: 'Mara Vance',
            characters_present: ['Mara Vance', 'Dov Kestrel'],
            setting: 'Pier Four',
            objective: 'Inspect the manifest.',
            scene_events: 'Mara checks the manifest while Dov watches the door.',
            other_character_heart: 'Dov keeps his hand near the ledger latch.',
            modality_hand: ['Subtextual Evasion', 'Environmental Friction'],
            active_thread_ids: ['T1'],
            thread_storylines: [{ thread_id: 'T1', scene_storyline: 'Vault lock clue discovered.' }],
            thread_weaving_notes: 'T1 collides with Dov’s curfew.',
            plot_commitments: [
                {
                    description: 'Chipped wax seal',
                    exact_terms: 'Three notches on the harbor crest',
                    consequence: 'Proves the ledger was opened twice'
                }
            ]
        };

        const styledClosePrompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            scene: scene as never,
            activeCast: story.cast as never,
            enableNarrativeLenses: true,
            activeModeId: 'VERBAL_SPARRING',
            narrativeModeObj: NARRATIVE_MODES.VERBAL_SPARRING as never
        });
        expect(styledClosePrompt).toContain('<scene_style name=');
        expect(styledClosePrompt).not.toContain('Scene Dynamics:');
        expect(styledClosePrompt).toContain('Counterpart’s Observable Pressure (render strictly through visible action and speech):');
        expect(styledClosePrompt).toContain('Chipped wax seal: "Three notches on the harbor crest" -> Proves the ledger was opened twice');
        expect(styledClosePrompt).toContain('Thread Collision: T1 collides with Dov’s curfew.');

        const neutralOmniPrompt = buildProseContext({
            storyToUse: { ...story, style: { pov: 'Third Person, Omniscient', tense: 'Past Tense' } } as never,
            seq: 0,
            s: 0,
            scene: scene as never,
            activeCast: story.cast as never,
            enableNarrativeLenses: true,
            activeModeId: 'BASELINE_NEUTRAL',
            narrativeModeObj: NARRATIVE_MODES.BASELINE_NEUTRAL as never
        });
        expect(neutralOmniPrompt).not.toContain('<scene_style');
        expect(neutralOmniPrompt).toContain('Scene Dynamics:');
        expect(neutralOmniPrompt).toContain('Counterpart’s Stance:');
    });

    it('keeps held future-book series secrets hidden and preserves structured commitment attributes', () => {
        const seriesStory = makeRichSceneContextStory({
            series: {
                title: 'Salt & Iron',
                book_number: 1,
                total_books: 2,
                book_question: 'Who runs the breakwater?',
                previous_books: []
            },
            open_threads: [
                {
                    id: 'S1',
                    title: 'Admiralty Debt',
                    kind: 'plot',
                    origin_book: 1,
                    status: 'open',
                    summary: 'The fleet holds an unpaid dockside bond.'
                }
            ],
            secret_vault: [
                {
                    id: 's_sec_1',
                    parent_secret_id: 's_sec_1',
                    reveal_book: 2,
                    scope: 'series',
                    status: 'hidden',
                    title: 'SECRET_BOOK2_CROWN_SMUGGLING_PACT',
                    truth: 'The governor signed the contraband charter in blood.',
                    public_cover_story: 'Routine harbor customs audits.'
                }
            ]
        });

        const shared = buildSceneSharedContext({
            story: seriesStory as never,
            seqIdx: 1,
            currentSequence: seriesStory.sequences[1] as never,
            currentSeqNum: 2,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(seriesStory as never, 1),
            sequenceLoreBlock: ''
        });
        expect(shared).not.toContain('SECRET_BOOK2_CROWN_SMUGGLING_PACT');
        expect(shared).not.toContain('contraband charter in blood');
        expect(shared).not.toContain('<held_mystery');

        const fmt = scenePlannerFormat({
            seqNumber: 2,
            idealScenes: 4,
            floor: 3,
            rangeMin: 3,
            rangeMax: 5,
            threads: [{ id: 'T1', name: 'Vault Break' }],
            castNames: ['Mara Vance', 'Dov Kestrel']
        });
        expect(fmt).toContain('<scene_type>PROACTIVE | REACTIVE</scene_type>');
        expect(fmt).toContain('<commitment kind=');

        const parsed = parseCommitmentsBlock(
            `<commitment kind="plant" target="sec_1" cover="Rust from winter brine">A red stain beneath the lock plate</commitment>`
        );
        expect(parsed).toEqual([
            {
                description: 'A red stain beneath the lock plate',
                exact_terms: 'Rust from winter brine',
                consequence: '',
                kind: 'plant',
                target: 'sec_1',
                cover: 'Rust from winter brine'
            }
        ]);
        expect(PROMPTS.scenePlannerAgent).toContain('Native Currency');
        expect(PROMPTS.scenePlannerAgent).toContain('non-conflict form');
        expect(PROMPTS.scenePlannerAgent).toContain('Sequence Plant');
        expect(PROMPTS.sceneReview).toContain('Therefore / But');
    });
});
