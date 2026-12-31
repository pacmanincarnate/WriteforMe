import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_FORM, NARRATIVE_MODES, bankStoryForm } from '@/config';
import { buildScenePlannerContinuityBlock } from '@/domain/continuity';
import { CACHE_POINT, SEQUENCE_SECTION_TIERS, cacheOrderProblems } from '@/domain/prompt/cacheLayout';
import {
    buildSequenceSharedContext,
    planSequenceBatches
} from '@/domain/story';
import { buildScenePlannerAttemptPrompt, buildScenePlannerPromptContext } from '@/pipeline/sceneBlueprintPromptBuilder';
import { PROMPTS } from '@/prompts';
import { requiredTagsOf } from '@/prompts/overrides';

function makeSequenceFixtureStory(overrides: Record<string, unknown> = {}) {
    return {
        id: 'seq-ctx-1',
        title: 'The Salt Ledger',
        concept: 'Smugglers run a tidal lock.',
        heart_of_the_dilemma: 'Loyalty vs. survival under guild law.',
        status_quo: 'Fogbound harbor routines.',
        story_so_far: 'SHOULD_NOT_APPEAR_IN_SEQUENCE_PROMPT',
        target_word_count: 95000,
        book_type: 'full_length',
        author_note: 'Keep the harbor atmosphere brisk.',
        strict_anti_patterns: 'No mastermind chess posturing.',
        content_dial: { levels: { violence: 2, sex: 1, horror: 1, cruelty: 1, drugs: 2 }, veils: ['torture'] },
        style: {
            genre_raw: '<primary_engine>Maritime Mystery</primary_engine><boundaries>No magic</boundaries>',
            tone_raw: '<authorial_triangulation>Sharp and salt-bitten</authorial_triangulation><sensory_directive>SENSORY_PROSE_NOISE_OMIT</sensory_directive>'
        },
        cast: [
            {
                id: 'c1',
                name: 'Mara Vance',
                role: 'Protagonist',
                corner_role: 'MAIN_CHARACTER',
                core_flaw: 'Withholds trust until it costs her',
                core_desire: 'Clear her crew',
                vocal_cadence: 'CADENCE_MUST_NEVER_LEAK',
                details: { deep_profile: 'INTERVIEW_MONOLOGUE_MUST_NEVER_LEAK' }
            },
            {
                id: 'c2',
                name: 'Dov Kestrel',
                role: 'Inspector',
                corner_role: 'THE_CHALLENGER',
                core_flaw: 'Rigid obedience to harbor law',
                core_desire: 'Expose the smuggling ring',
                human_sympathy: 'Raised among dock orphans'
            }
        ],
        relationships: {
            'Mara Vance->Dov Kestrel': {
                current: 'Wary respect',
                hidden_tension: 'Shared shipwreck past',
                trust_level: 3
            }
        },
        core_thematic_argument: 'Trust outweighs solitary control.',
        starting_value_state: 'Isolated control',
        ending_value_state: 'Shared command',
        inciting_incident: 'Beacon vault sealed at low tide.',
        major_surprises_and_twists: 'TWIST_KEEPER_FORGED_MANIFEST. SECRET_GOLD_IN_BUOY_SEVEN was hidden by Dov.',
        character_arcs: [
            {
                char_id: 'c1',
                description: 'Learns to rely on allies.',
                lie_believed: 'Only solo control keeps us alive.',
                truth_needed: 'A crew carries more than one captain.',
                arc_catalyst: 'Locked inside the lantern room.',
                web_pressure: 'Dov forces her to justify her code.'
            }
        ],
        threads: [
            { id: 'T1', name: 'Vault Break', description: 'Crack the tide lock.' },
            { id: 'T2', name: 'Harbor Watch', description: 'Evade Dov’s blockade.' }
        ],
        continuity_ledger: [
            { category: 'fact', key: 'SHOULD_NOT_LEAK_LEDGER', value: 'Ledger noise', status: 'active' }
        ],
        acts: [
            {
                number: 1,
                title: 'Act I: Low Tide',
                act_mandate: 'Establish the harbor.',
                opposition_and_counterpressure: 'Dov seals the outer breakwater.',
                world_building_developments: 'Floodgate Guild curfew.',
                knots: [{ threads_involved: 'T1, T2', collision: 'Manifest theft alerts Dov.', irreversible_cost: 'Safe dock lost.' }],
                setups_and_payoffs: [{ kind: 'plant', target_id: 'sec_1', detail: 'Fresh paint on Buoy Seven.' }],
                relationship_shifts: [{ from: 'Mara Vance', to: 'Dov Kestrel', target_dynamic: 'Open pursuit', catalyst: 'Chain cut' }],
                act_end_handoff: {
                    point_of_no_return: 'Mara cuts the harbor chain.',
                    thread_positions: [{ thread_id: 'T1', state: 'Alarm sounded' }]
                }
            },
            {
                number: 2,
                title: 'Act II: Rising Tide',
                act_mandate: 'Escalate pressure. Dov hides SECRET_GOLD_IN_BUOY_SEVEN.',
                act_end_handoff: { point_of_no_return: 'Buoy Seven opens.' }
            },
            {
                number: 3,
                title: 'Act III: High Water',
                act_mandate: 'Settle the harbor.',
                act_end_handoff: { point_of_no_return: 'New harbor compact.' }
            }
        ],
        secret_vault: [
            {
                id: 'sec_1',
                title: 'The Hollow Buoy',
                truth: 'SECRET_GOLD_IN_BUOY_SEVEN',
                public_cover_story: 'The bullion sank in the outer channel.',
                known_by: ['Dov Kestrel'],
                concealed_from: ['Mara Vance'],
                status: 'hidden',
                reveal_anchor: { act_number: 2, sequence_number: 4 },
                cover_story: {
                    character_masks: {
                        'Dov Kestrel': { apparent_flaw: 'COVER_FLAW_BY_THE_BOOK' }
                    }
                },
                clue_schedule: [
                    { sequence_number: 2, behavioral_directive: 'CLUE_SEQ2_PAINT_SCRAPE', benign_reason: 'Routine buoy maintenance' },
                    { sequence_number: 5, behavioral_directive: 'CLUE_SEQ5_CHAIN_WEIGHT', benign_reason: 'Storm tide drag' }
                ]
            }
        ],
        ...overrides
    };
}

describe('Sequence Agent 5-stage context, blind-until-reveal batching & downstream handoff', () => {
    it('enforces 5-stage cache order, plain-language story_scale (zero %), story_boundaries, and strips noise', () => {
        const story = makeSequenceFixtureStory();
        const prompt = buildSequenceSharedContext({
            story: story as never,
            form: DEFAULT_STORY_FORM,
            batch: { from: 1, to: 2 },
            loreBlocks: '<world_primer>Oakhaven Tidal Gates</world_primer>'
        });

        expect(prompt).toContain(CACHE_POINT);
        expect(cacheOrderProblems(prompt, SEQUENCE_SECTION_TIERS)).toEqual([]);

        // Plain-language scale, zero percentages
        const scaleBlock = /<story_scale>[\s\S]*?<\/story_scale>/.exec(prompt)?.[0] || '';
        expect(scaleBlock).toContain('Full Length book');
        expect(scaleBlock).toContain('Sequence 1');
        expect(scaleBlock).not.toContain('%');

        // Story boundaries & editorial trust
        expect(prompt).toContain('<story_boundaries>');
        expect(prompt).toContain('No mastermind chess posturing.');
        expect(prompt).toContain('<trust_level>Distrustful</trust_level>');
        expect(prompt).not.toMatch(/\b3\/10\b/);

        // Stripped noise
        expect(prompt).not.toContain('<story_so_far>');
        expect(prompt).not.toContain('SHOULD_NOT_APPEAR_IN_SEQUENCE_PROMPT');
        expect(prompt).not.toContain('<continuity_ledger>');
        expect(prompt).not.toContain('SHOULD_NOT_LEAK_LEDGER');
        expect(prompt).not.toContain('SENSORY_PROSE_NOISE_OMIT');
        expect(prompt).not.toContain('CADENCE_MUST_NEVER_LEAK');
        expect(prompt).not.toContain('INTERVIEW_MONOLOGUE_MUST_NEVER_LEAK');
        expect(prompt).not.toContain('[EMOTIONAL TEMPERATURE');
        expect(prompt).not.toContain('<concept_fidelity_mandate>');
        expect(prompt).not.toContain('[MAIN_CHARACTER]');
        expect(prompt).toContain('[Main Character]');
    });

    it('splits batches at mid-act reveal boundaries and keeps pre-reveal batches blind without pink-elephant brackets', () => {
        const story = makeSequenceFixtureStory();
        // Default 8-sequence form (2-4-2) with Midpoint split -> [1..2], [3..4], [5..6], [7..8]
        // Secret reveal at Sequence 4 further isolates pre-reveal Seq 3 from reveal Seq 4!
        const batches = planSequenceBatches(DEFAULT_STORY_FORM, story as never);
        expect(batches).toEqual([
            { from: 1, to: 2, actNumber: 1 },
            { from: 3, to: 3, actNumber: 2, subActIndex: 1, subActCount: 3 },
            { from: 4, to: 4, actNumber: 2, subActIndex: 2, subActCount: 3 },
            { from: 5, to: 6, actNumber: 2, subActIndex: 3, subActCount: 3 },
            { from: 7, to: 8, actNumber: 3 }
        ]);

        // Pre-reveal batch 1..2: NO truth, NO pink-elephant brackets, YES cover + due seed
        const prePrompt = buildSequenceSharedContext({
            story: story as never,
            form: DEFAULT_STORY_FORM,
            batch: batches[0]
        });
        expect(prePrompt).not.toContain('SECRET_GOLD_IN_BUOY_SEVEN');
        expect(prePrompt).not.toContain('[Crucial Turning Point Withheld]');
        expect(prePrompt).not.toContain('[Private Personal Motivation]');
        expect(prePrompt).toContain('<active_cover_realities>');
        expect(prePrompt).toContain('The bullion sank in the outer channel.');
        expect(prePrompt).toContain('CLUE_SEQ2_PAINT_SCRAPE');
        expect(prePrompt).toContain('COVER_FLAW_BY_THE_BOOK');

        // Reveal batch 4..4 (contains reveal at Seq 4): YES truth, YES unmasked flaw, YES seeds already planted from earlier batch
        const revealPrompt = buildSequenceSharedContext({
            story: story as never,
            form: DEFAULT_STORY_FORM,
            batch: batches[2],
            plannedBefore: [
                {
                    number: 2,
                    parent_act: 1,
                    title: 'Seq 2',
                    setups_and_payoffs: [
                        {
                            kind: 'plant',
                            target_id: 'sec_1',
                            detail: 'Scratched green paint on Buoy Seven.',
                            benign_cover: 'Harbor tug scraped it.'
                        }
                    ]
                }
            ]
        });
        expect(revealPrompt).toContain('<reveals_due_now>');
        expect(revealPrompt).toContain('SECRET_GOLD_IN_BUOY_SEVEN');
        expect(revealPrompt).toContain('Rigid obedience to harbor law');
        expect(revealPrompt).toContain('Scratched green paint on Buoy Seven.');
    });

    it('keeps Book 2+ series recap and hides held future-book secrets', () => {
        const seriesStory = makeSequenceFixtureStory({
            series: {
                id: 'series_1',
                title: 'Tide Ledger',
                book_number: 2,
                previous_books: [{ book_number: 1, title: 'Book One', recap: 'BOOK1_RECAP_CANARY' }],
                returning_cast: []
            },
            open_threads: [{ id: 'S1', title: 'Crown Debt', status: 'open', promise: 'Pay the crown' }],
            secret_vault: [
                {
                    id: 's_future',
                    scope: 'series',
                    parent_secret_id: 's_future',
                    title: 'The Sunken Mint',
                    truth: 'FUTURE_BOOK_TRUTH_CANARY',
                    reveal_book: 3,
                    status: 'hidden'
                }
            ]
        });
        const prompt = buildSequenceSharedContext({
            story: seriesStory as never,
            form: DEFAULT_STORY_FORM,
            batch: { from: 1, to: 8 }
        });
        expect(prompt).toContain('<previous_books>');
        expect(prompt).toContain('BOOK1_RECAP_CANARY');
        expect(prompt).toContain('<held_series_mysteries>');
        expect(prompt).not.toContain('FUTURE_BOOK_TRUTH_CANARY');
    });

    it('surfaces prior-book fair-play clues inside <reveals_due_now> for Book 2+ series reveals while keeping pre-reveal batches blind', () => {
        const seriesStory = makeSequenceFixtureStory({
            series: {
                id: 'series_1',
                title: 'Tide Ledger',
                book_number: 2,
                previous_books: [{ book_number: 1, title: 'Book One', recap: 'Harbor ledger stolen.' }],
                returning_cast: [],
                plan: {
                    books: [],
                    secrets: [
                        {
                            id: 's_book2',
                            title: 'The Harbor Forger',
                            seeded_clues: [
                                {
                                    book: 1,
                                    scene: 'sequence 4',
                                    directive: 'BOOK1_WAX_SEAL_CLUE'
                                }
                            ]
                        }
                    ]
                }
            },
            secret_vault: [
                {
                    id: 's_book2_v',
                    scope: 'series',
                    parent_secret_id: 's_book2',
                    title: 'The Harbor Forger',
                    truth: 'DOV_FORGED_THE_CHARTER',
                    public_cover_story: 'The charter burned in the lighthouse fire.',
                    known_by: ['Dov Kestrel'],
                    concealed_from: ['Mara Vance'],
                    reveal_book: 2,
                    reveal_anchor: { act_number: 3, sequence_number: 7 },
                    status: 'hidden'
                }
            ]
        });

        const batches = planSequenceBatches(DEFAULT_STORY_FORM, seriesStory as never);
        expect(batches).toContainEqual({ from: 7, to: 8, actNumber: 3 });

        const preRevealPrompt = buildSequenceSharedContext({
            story: seriesStory as never,
            form: DEFAULT_STORY_FORM,
            batch: { from: 1, to: 2 }
        });
        expect(preRevealPrompt).toContain('<cover_reality>');
        expect(preRevealPrompt).not.toContain('DOV_FORGED_THE_CHARTER');
        expect(preRevealPrompt).not.toContain('<prior_book_clues>');

        const revealPrompt = buildSequenceSharedContext({
            story: seriesStory as never,
            form: DEFAULT_STORY_FORM,
            batch: { from: 7, to: 8 }
        });
        expect(revealPrompt).toContain('<reveals_due_now>');
        expect(revealPrompt).toContain('DOV_FORGED_THE_CHARTER');
        expect(revealPrompt).toContain('<seeds_already_planted>');
        expect(revealPrompt).toContain('<prior_book_clues>Book 1, sequence 4: BOOK1_WAX_SEAL_CLUE</prior_book_clues>');
    });

    it('handles Bookends precedence and keeps PROMPTS.sequenceAgent input tags clean for prompt overrides', () => {
        const story = makeSequenceFixtureStory({
            bookends: {
                destination: {
                    opening: { event: 'Beacon bell rings.', stakes: 'Dock access.', no_return: 'Lock seals.' },
                    midpoint: { event: 'Buoy opens.', stakes: 'Crew.', no_return: 'No shelter.' },
                    closing: { event: 'Harbor opens.', stakes: 'Freedom.', no_return: 'New law.' }
                },
                spine: []
            }
        });
        const prompt = buildSequenceSharedContext({
            story: story as never,
            form: bankStoryForm('eight_sequence')!,
            batch: { from: 1, to: 2 }
        });
        expect(prompt).toContain('<bookends_directive>');
        expect(prompt).toContain('<status_quo_directive>');
        expect(prompt).toContain('takes precedence over any default disruption cue');

        expect(requiredTagsOf(PROMPTS.sequenceAgent)).toEqual([
            'core_mandate',
            'craft_principles',
            'input_schema',
            'output_contract',
            'system_role'
        ]);
        expect(PROMPTS.sequenceAgent).toContain('<secret_briefing>');
        expect(PROMPTS.sequenceAgent).toContain('<sequence_form_guide>');
        expect(PROMPTS.sequenceAgent).toContain('<story_boundaries>');
        expect(PROMPTS.sequenceReview).toContain('<secret_briefing>');
    });

    it('forwards Sequence bridge fields and characters_in_focus into Scene Planner without leaking future secrets', async () => {
        const story = makeSequenceFixtureStory({
            sequences: [
                {
                    number: 1,
                    parent_act: 1,
                    title: 'Low Tide Watch',
                    description: 'Mara checks the outer gate.',
                    canonical_locations: ['Outer Breakwater', 'Lantern Shed'],
                    characters_in_focus: ['Mara Vance'],
                    opposition_move: 'Dov doubles the night patrol.',
                    thread_storylines: [
                        {
                            thread_id: 'T1',
                            storyline_advancement: 'Mara inspects the lock.',
                            weaving_interaction: 'Patrol schedules tighten T2.'
                        }
                    ],
                    setups_and_payoffs: [
                        {
                            kind: 'plant',
                            target_id: 'sec_1',
                            detail: 'Fresh paint on the harbor marker.',
                            benign_cover: 'Routine maintenance.'
                        }
                    ],
                    relationship_shifts: [
                        {
                            from: 'Mara Vance',
                            to: 'Dov Kestrel',
                            target_dynamic: 'Guarded standoff',
                            catalyst: 'Gate inspection'
                        }
                    ]
                }
            ]
        });

        const storyObj = story as Record<string, unknown>;
        const firstSeq = (storyObj.sequences as Record<string, unknown>[])[0];

        const continuity = buildScenePlannerContinuityBlock(
            story as never,
            0,
            firstSeq
        );
        expect(continuity).toContain('<story_state>');

        const ctx = {
            getStory: () => story,
            retrieveContext: async () => []
        } as never;
        const seqCtx = await buildScenePlannerPromptContext({
            ctx,
            storyToUse: story as never,
            seqIdx: 0,
            currentSequence: firstSeq,
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES
        });
        const attemptPrompt = buildScenePlannerAttemptPrompt({
            ctx,
            storyToUse: story as never,
            seqIdx: 0,
            currentSequence: firstSeq,
            currentSeqNum: 1,
            attempts: 1,
            plannedSceneCount: 0,
            context: seqCtx
        });

        expect(attemptPrompt).toContain('Canonical Locations: Outer Breakwater, Lantern Shed');
        expect(attemptPrompt).toContain('Characters in Focus: Mara Vance');
        expect(attemptPrompt).toContain('Opposition & Counter-Pressure: Dov doubles the night patrol.');
        expect(attemptPrompt).toContain('Fresh paint on the harbor marker. [Cover: Routine maintenance.]');
        expect(attemptPrompt).toContain('Mara Vance -> Dov Kestrel: Guarded standoff (Catalyst: Gate inspection)');
        expect(attemptPrompt).not.toContain('SECRET_GOLD_IN_BUOY_SEVEN');
    });
});
