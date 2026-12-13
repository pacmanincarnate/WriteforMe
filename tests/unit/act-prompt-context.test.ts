import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_FORM, bankStoryForm } from '@/config';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import {
    buildActSharedContext,
    filterActLoreItems,
    formatActFunctionGuideXml
} from '@/domain/story';
import { formatSeriesPlanningBlock } from '@/domain/series';
import { PROMPTS } from '@/prompts';

describe('buildActSharedContext & macro trimmers', () => {
    const fixtureStory: Record<string, unknown> = {
        id: 's1',
        concept: 'CONCEPT_ANCHOR_LIGHTHOUSE_HEIST',
        heart_of_the_dilemma: 'DILEMMA_LOYALTY_VS_SURVIVAL',
        status_quo: 'STATUS_QUO_FOGBOUND_PORT',
        author_note: 'AUTHOR_NOTE_KEEP_BRISK_CAPER',
        target_word_count: 95000,
        book_type: 'epic',
        strict_anti_patterns: 'ANTI_PATTERN_NO_MASTERMIND_CHESS',
        content_dial: { levels: { violence: 2, sex: 1, horror: 1, cruelty: 1, drugs: 2 }, veils: ['torture'] },
        style: {
            genre_raw: '<primary_engine>Maritime Caper</primary_engine><boundaries>No magic</boundaries>',
            tone_raw: '<authorial_triangulation>Sharp and buoyant</authorial_triangulation><sensory_directive>SENSORY_PROSE_NOISE_OMIT</sensory_directive>'
        },
        cast: [
            {
                id: 'c1',
                name: 'Mara Vance',
                role: 'Protagonist',
                corner_role: 'MAIN_CHARACTER',
                core_flaw: 'FLAW_SOLO_CONTROL',
                core_desire: 'YEARNING_FREE_HER_CREW',
                the_hidden_trap: 'TRAP_BURNS_ALLIES',
                vocal_cadence: 'CADENCE_MUST_NEVER_LEAK',
                details: { deep_profile: 'INTERVIEW_MONOLOGUE_MUST_NEVER_LEAK' }
            },
            {
                id: 'c2',
                name: 'Dov Kestrel',
                role: 'Rival Inspector',
                corner_role: 'THE_CHALLENGER',
                core_flaw: 'FLAW_RIGID_OATH',
                core_desire: 'YEARNING_RESTORE_HARBOR_LAW',
                human_sympathy: 'SYMPATHY_RAISED_ORPHAN_DOCKHANDS'
            }
        ],
        relationships: {
            'Mara Vance->Dov Kestrel': {
                current: 'REL_WARY_RESPECT',
                hidden_tension: 'TENSION_SHARED_SHIPWRECK_PAST',
                trust_level: 3
            }
        },
        core_thematic_argument: 'THEME_TRUST_OUTWEIGHS_CERTAINTY',
        starting_value_state: 'Isolated control',
        ending_value_state: 'Shared command',
        inciting_incident: 'INCITING_BEACON_VAULT_SEALED',
        major_surprises_and_twists: 'TWIST_KEEPER_FORGED_MANIFEST',
        character_arcs: [
            {
                char_id: 'c1',
                corner_role: 'MAIN_CHARACTER',
                description: 'Learns to delegate the helm.',
                lie_believed: 'Anyone else will sink us.',
                truth_needed: 'A crew carries more than one captain.',
                arc_catalyst: 'Locked inside the lantern room.',
                web_pressure: 'Dov forces her to justify her code.'
            }
        ],
        threads: [{ id: 'T1', name: 'Vault Break', description: 'Crack the tide lock.' }],
        secret_vault: [
            {
                id: 'sec_1',
                title: 'The Hollow Ballast',
                category: 'plot_mystery',
                truth: 'SECRET_TRUTH_GOLD_IS_IN_BUOY_SEVEN',
                public_cover_story: 'COVER_GOLD_SANK_OFFSHORE',
                known_by: ['Dov Kestrel'],
                concealed_from: ['Mara Vance'],
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                clue_schedule: [
                    { sequence_number: 2, behavioral_directive: 'CLUE_SEQ2_PAINT_SCRAPE', benign_reason: 'Routine buoy maintenance' },
                    { sequence_number: 5, behavioral_directive: 'CLUE_SEQ5_CHAIN_WEIGHT', benign_reason: 'Storm tide drag' }
                ]
            }
        ]
    };

    it('orders the 5 stages from mission/guardrails -> cast/relationships/arc -> world -> secrets/form + CACHE_POINT', () => {
        const ctx = buildActSharedContext({
            story: fixtureStory,
            form: DEFAULT_STORY_FORM,
            actLoreBlocks: '<world_primer>WORLD_PRIMER_TIDAL_GATES</world_primer>'
        });

        expect(ctx).toContain(CACHE_POINT);
        const idxConcept = ctx.indexOf('<overall_story_information>');
        const idxAuthor = ctx.indexOf('<author_direction>');
        const idxGenre = ctx.indexOf('<genre_classification>');
        const idxCast = ctx.indexOf('<active_character_profiles>');
        const idxRels = ctx.indexOf('<character_relationships>');
        const idxArc = ctx.indexOf('<story_arc>');
        const idxLore = ctx.indexOf('<world_primer>');
        const idxSecrets = ctx.indexOf('<secret_vault>');
        const idxForm = ctx.indexOf('<story_form ');
        const idxGuide = ctx.indexOf('<act_function_craft_guide>');

        expect(idxConcept).toBeGreaterThanOrEqual(0);
        expect(idxConcept).toBeLessThan(idxAuthor);
        expect(idxAuthor).toBeLessThan(idxGenre);
        expect(idxGenre).toBeLessThan(idxCast);
        expect(idxCast).toBeLessThan(idxRels);
        expect(idxRels).toBeLessThan(idxArc);
        expect(idxArc).toBeLessThan(idxLore);
        expect(idxLore).toBeLessThan(idxSecrets);
        expect(idxSecrets).toBeLessThan(idxForm);
        expect(idxForm).toBeLessThan(idxGuide);
    });

    it('includes missing structural signals while stripping prose noise, vocal_cadence, deep_profile, and duplicate corner_role', () => {
        const ctx = buildActSharedContext({
            story: fixtureStory,
            form: DEFAULT_STORY_FORM,
            actLoreBlocks: ''
        });

        expect(ctx).toContain('DILEMMA_LOYALTY_VS_SURVIVAL');
        expect(ctx).toContain('95000 words');
        expect(ctx).toContain('ANTI_PATTERN_NO_MASTERMIND_CHESS');
        expect(ctx).toContain('TRAP_BURNS_ALLIES');
        expect(ctx).toContain('SYMPATHY_RAISED_ORPHAN_DOCKHANDS');
        expect(ctx).toContain('REL_WARY_RESPECT');
        expect(ctx).toContain('TENSION_SHARED_SHIPWRECK_PAST');
        expect(ctx).toContain('SECRET_TRUTH_GOLD_IS_IN_BUOY_SEVEN');
        expect(ctx).toContain('CLUE_SEQ2_PAINT_SCRAPE');

        expect(ctx).not.toContain('SENSORY_PROSE_NOISE_OMIT');
        expect(ctx).not.toContain('CADENCE_MUST_NEVER_LEAK');
        expect(ctx).not.toContain('INTERVIEW_MONOLOGUE_MUST_NEVER_LEAK');
        expect(ctx).not.toContain('Ground this scene in the gravity of Act 1');
        expect(ctx.split('[MAIN_CHARACTER]').length - 1).toBe(1);
    });

    it('omits act_function_craft_guide for plain craft forms like Kishōtenketsu', () => {
        const kishotenketsu = bankStoryForm('kishotenketsu')!;
        expect(formatActFunctionGuideXml(kishotenketsu, { macroOnly: true })).toBe('');
        const ctx = buildActSharedContext({ story: fixtureStory, form: kishotenketsu, actLoreBlocks: '' });
        expect(ctx).not.toContain('<act_function_craft_guide>');
    });

    it('filters Status Quo Setting out of lore candidates and tailors series planning for Act Agent', () => {
        const filtered = filterActLoreItems([
            { topic: 'Status Quo Setting', detail: 'Duplicate status quo' },
            { topic: 'World Bible Setting', detail: 'Legacy duplicate' },
            { topic: 'Harbor Guilds', detail: 'Canonical tariff law' }
        ]);
        expect(filtered).toHaveLength(1);
        expect(filtered[0].topic).toBe('Harbor Guilds');

        const seriesStory = {
            ...fixtureStory,
            series: { title: 'Tide Ledger', book_number: 2, previous_books: [], returning_cast: [] },
            open_threads: [{ id: 'S1', title: 'Crown Debt', status: 'open', promise: 'Pay the crown' }]
        };
        const actSeries = formatSeriesPlanningBlock(seriesStory as never, 'act');
        expect(actSeries).not.toContain('Do not restate series secrets inside <secret_vault>');
        expect(actSeries).not.toContain('say so in that thread\'s description by naming the series thread id');
    });
});

describe('PROMPTS.actAgent, PROMPTS.actReview, and PROMPTS.surgicalEditorStructural contract', () => {
    it('documents enriched Act inputs, author-centered craft, and drops dead <thread_statuses_at_end>', () => {
        expect(PROMPTS.actAgent).toContain('<secret_vault>');
        expect(PROMPTS.actAgent).toContain('<character_relationships>');
        expect(PROMPTS.actAgent).toContain('<author_direction>');
        expect(PROMPTS.actAgent).toContain('<story_form>');
        expect(PROMPTS.actAgent).toContain('<act_function_craft_guide>');
        expect(PROMPTS.actAgent).toContain('<opposition_and_counterpressure>');
        expect(PROMPTS.actAgent).toContain('<setups_and_payoffs>');
        expect(PROMPTS.actAgent).toContain('<act_end_handoff>');
        expect(PROMPTS.actAgent).not.toContain('<thread_statuses_at_end>');

        expect(PROMPTS.actReview).toContain('<secret_vault>');
        expect(PROMPTS.actReview).toContain('<character_relationships>');
        expect(PROMPTS.actReview).toContain('<world_primer>');
        expect(PROMPTS.actReview).toContain('<relevant_lore>');
        expect(PROMPTS.actReview).toContain('<story_form>');
        expect(PROMPTS.actReview).toContain('<act_function_craft_guide>');
        expect(PROMPTS.actReview).not.toContain('<thread_statuses_at_end>');

        expect(PROMPTS.surgicalEditorStructural).toContain('story context blocks');
        expect(PROMPTS.surgicalEditorStructural).toContain('<output_format_description>');
        expect(PROMPTS.sequenceAgent).toContain('Thread Knots');
        expect(PROMPTS.sequenceAgent).toContain('<point_of_no_return>');
    });
});
