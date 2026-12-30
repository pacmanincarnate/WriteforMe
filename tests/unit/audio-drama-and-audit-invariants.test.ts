import { describe, expect, it, vi } from 'vitest';
import { NARRATIVE_MODES, bankStoryForm } from '@/config';
import {
    buildActSharedContext,
    buildSceneFillPrompt,
    buildSequenceSharedContext,
    computeSequenceLengthPlan,
    formatAudioDramaPlanningBlock,
    formatBookTypeLabel,
    formatWritingModeLabel
} from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import {
    buildStoryArcGeneratorPrompt,
    buildStoryArcReviewerPrompt,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import { buildBookendsStoryContext } from '@/pipeline/bookendPipeline';
import { chooseStoryForm } from '@/pipeline/storyFormChoice';
import { runTier01ConceptCall } from '@/pipeline/initStoryConceptPrompt';
import { runTier02Interviews } from '@/pipeline/initStoryInterviews';
import { buildActiveCharacterProfilesBlock } from '@/pipeline/proseCastBlocks';
import { sanitizeActiveCast, unrevealedSecretsAt } from '@/pipeline/proseCastSanitization';
import { buildStoryVoiceBlocks } from '@/pipeline/proseVoiceBlocks';
import { PROMPTS, STORY_FORM_PROMPTS } from '@/prompts';
import { buildWritingSystemPrompt } from '@/prompts/systemPrompt';
import { normalizeCastBoard } from '@/domain/cast';
import type { CastMember, SlopConfig } from '@/types';

function makeBaseStory(writingMode: 'novel' | 'audio_drama' = 'novel'): PipelineStory {
    const form = bankStoryForm('eight_sequence')!;
    return {
        id: 'audit-story-1',
        title: 'Ignored Working Title',
        concept: 'A harbor cartographer discovers the tide tables have been forged to hide a sunken vault.',
        heart_of_the_dilemma: 'Is it safer to keep quiet and protect your post, or risk everything to expose the truth?',
        status_quo: 'Harbor Master office at Pier Four keeps strict ledger hours under the Port Guild.',
        book_type: 'full_length',
        target_word_count: 100000,
        writing_mode: writingMode,
        form,
        synthesized_authorial_persona: 'Taut maritime mystery voice.',
        genre_pacing_and_dialogue_rules: 'Keep scenes active through speech and physical pressure.',
        strict_anti_patterns: 'Avoid clinical diagnosis; ground motives in personal stakes.',
        style: {
            pov: 'Third Person, Close',
            tense: 'Past Tense',
            genre_raw: '<primary_engine>Maritime Mystery</primary_engine><boundaries>No supernatural rescue.</boundaries>',
            tone_raw: '<authorial_triangulation>Tana French meets Patrick O’Brian</authorial_triangulation><sensory_directive>Salt, wet hemp, ink.</sensory_directive>',
            style_raw: '<focalizer_bias>Notices ledger ink and tide marks first.</focalizer_bias><thematic_lexicon>soundings, sextant, tide-table, ballast</thematic_lexicon><syntactic_rhythm>Crisp beats opening into measured observation.</syntactic_rhythm><anti_patterns>Avoid breathless fragments; vary clause length.</anti_patterns>'
        },
        cast: [
            {
                id: 'C1',
                name: 'Mara Vance',
                role: 'Protagonist',
                corner_role: 'MAIN_CHARACTER',
                core_flaw: 'Never trusts anyone else with her instruments.',
                core_desire: 'Prove her father’s chart was accurate.',
                details: {
                    history: 'Apprenticed at Pier Four; keeps her father’s brass calipers; owes Captain Okafor three months dockage.'
                }
            },
            {
                id: 'C2',
                name: 'Tomas Reyes',
                role: 'Foil',
                corner_role: 'THE_CHALLENGER',
                core_flaw: 'Pushes too fast before checking the exit.',
                core_desire: 'Reopen the closed channel.'
            }
        ],
        relationships: {
            'Mara Vance->Tomas Reyes': {
                current: 'Wary partners',
                initial_feeling: 'Wary partners',
                hidden_tension: 'He blames her guild for the blockade.',
                trust_level: 5,
                history: []
            }
        },
        core_thematic_argument: 'Truth kept silent rots the harbor.',
        starting_value_state: 'Guarded isolation',
        ending_value_state: 'Shared accountability',
        inciting_incident: 'A red-ink tide table washes ashore.',
        counterforce_engine: 'Harbor Warden Corso wants the channel closed to protect smuggling tolls, unaware Mara holds the original copperplate.',
        major_surprises_and_twists: '1. The forged table was signed by Mara’s own mentor.',
        foundational_payoffs: 'The brass calipers reveal the altered sounding mark at the climax.',
        threads: [
            {
                id: 'T1',
                name: 'Vault Ledger',
                description: 'Trace the forged tide tables.',
                collision_tradeoff: 'Pressing the ledger exposes Tomas to Guild arrest.'
            },
            {
                id: 'T2',
                name: 'Dockside Alliance',
                description: 'Mara and Tomas test fragile trust.',
                collision_tradeoff: 'Trusting Tomas risks her Guild license.'
            },
            {
                id: 'T3',
                name: 'Self-Reliance',
                description: 'Mara lets go of solitary control.',
                collision_tradeoff: 'Sharing the calipers leaves her vulnerable.'
            }
        ],
        character_arcs: [
            {
                char_id: 'Mara Vance',
                corner_role: 'MAIN_CHARACTER',
                lie_believed: 'Only solitary vigilance keeps you safe.',
                truth_needed: 'Real allies share the weight.',
                arc_catalyst: 'Tomas takes the fall at Pier Four.',
                description: 'Learns to share the chart.',
                web_pressure: 'Clashes with Tomas’s haste.'
            }
        ],
        secret_vault: [
            {
                id: 'sec_1',
                title: 'Forged Copperplate',
                category: 'plot_mystery',
                truth: 'Harbor Warden Corso melted the original copperplate in the foundry furnace.',
                public_cover_story: 'The old plate was lost in the winter gale.',
                known_by: 'Corso',
                concealed_from: 'Mara Vance',
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                climax_impact: 'Mara must choose between burning the foundry ledger or saving Tomas from the tide gate.',
                clue_schedule: []
            }
        ],
        acts: [
            { number: 1, title: 'Act I', act_mandate: 'Establish Pier Four.' }
        ],
        sequences: [
            {
                number: 1,
                parent_act: 1,
                title: 'The Red Ledger',
                description: 'Mara spots the discrepancy at Pier Four.',
                dramatic_question: 'Will Mara report the discrepancy?',
                sequence_climax: 'She pockets the page instead.',
                ending_hook: 'Tomas waits by the pilings.'
            }
        ],
        scenes: {
            '0': [
                {
                    id: '1.1',
                    number: '1.1',
                    title: 'Morning Soundings',
                    pov_character: 'Mara Vance',
                    active_thread_ids: ['T1']
                }
            ]
        }
    };
}

function makeMockCtx(story: PipelineStory) {
    const captured: Array<{ prompt: string; system: string; name: string }> = [];
    let state = { ...story };
    const ctx = {
        getStory: () => state,
        setStory: (updater: PipelineStory | ((prev: PipelineStory) => PipelineStory)) => {
            state = typeof updater === 'function' ? updater(state) : updater;
            return state;
        },
        updateStoryById: async (_id: string, updater: (prev: PipelineStory) => PipelineStory) => {
            state = updater(state);
            return state;
        },
        setLoadingStep: () => {},
        setActivePipelineWork: () => {},
        showToast: () => {},
        retrieveContext: async () => [],
        getEffectiveModelConfig: () => ({ provider: 'gemini' }),
        getSlopConfig: () => ({ enableSlopAudit: false, enableNameBank: false }),
        logPipelineValidation: () => {},
        logPipelineDelay: () => {},
        callAI: vi.fn(async (prompt: string, system: string, _j: boolean, name: string) => {
            captured.push({ prompt, system, name });
            if (name.includes('Conceptual Development (1/3')) {
                return '<response><genre_classification><primary_engine>Mystery</primary_engine></genre_classification><heart_of_the_dilemma>Loyalty vs truth.</heart_of_the_dilemma></response>';
            }
            if (name.includes('Conceptual Development (2/3')) {
                return '<response><character_briefs><brief><id>C1</id><name>Mara Vance</name><role>Protagonist</role></brief><brief><id>C2</id><name>Tomas Hale</name><role>Foil</role></brief></character_briefs></response>';
            }
            if (name.includes('Conceptual Development (3/3')) {
                return '<response><status_quo>Pier Four opens at dawn with brass calipers on the inspection bench.</status_quo></response>';
            }
            if (name.includes('Form Chooser')) {
                return '<response><form_id>eight_sequence</form_id><reason>Fits an escalating mystery.</reason></response>';
            }
            if (name.includes('Character Developer')) {
                return '<response><character_registry><first_person_interview>Mara tapped the brass calipers. "Keep your hands off the table."</first_person_interview><canonical_facts>Works Pier Four; keeps brass calipers.</canonical_facts><core_yearning>She wants the truth on record.</core_yearning></character_registry></response>';
            }
            return '<response><status>PASS</status></response>';
        })
    } as unknown as PipelineRuntimeContext;
    return { ctx, captured };
}

describe('Audit invariants: jargon, audio drama isolation, schema & downstream wiring', () => {
    it('keeps standard novel prompts free of audio drama, TTS, raw enum, and internal tier jargon', async () => {
        const novelStory = makeBaseStory('novel');
        const form = bankStoryForm('eight_sequence')!;
        const { ctx, captured } = makeMockCtx(novelStory);

        await runTier01ConceptCall({
            ctx,
            newStoryId: 'audit-story-1',
            baselineStory: novelStory,
            titleToUse: novelStory.title as string,
            conceptToUse: novelStory.concept as string,
            authorNoteToUse: '',
            loreTextToUse: ''
        });
        await chooseStoryForm(ctx, { story: { ...novelStory, form: undefined, form_choice: 'auto' } });
        await runTier02Interviews({
            ctx,
            activeStoryId: 'audit-story-1',
            initialStoryState: novelStory,
            baselineStory: novelStory,
            startingCast: novelStory.cast as never,
            indexedUploadedChunks: [],
            primer: null,
            conceptToUse: novelStory.concept as string,
            heartOfTheDilemma: novelStory.heart_of_the_dilemma as string,
            statusQuo: novelStory.status_quo as string,
            genre: 'Mystery',
            toneAtmosphere: 'Taut',
            slopConfig: { enableSlopAudit: false } as SlopConfig
        });

        const arcPrompt = buildStoryArcGeneratorPrompt({
            concept: novelStory.concept as string,
            heartOfTheDilemma: novelStory.heart_of_the_dilemma as string,
            style: novelStory.style as Record<string, unknown>,
            statusQuo: novelStory.status_quo as string,
            castList: novelStory.cast as never,
            authorNoteStory: novelStory as never
        });
        const arcReviewPrompt = buildStoryArcReviewerPrompt({
            concept: novelStory.concept as string,
            heartOfTheDilemma: novelStory.heart_of_the_dilemma as string,
            style: novelStory.style as Record<string, unknown>,
            statusQuo: novelStory.status_quo as string,
            castList: novelStory.cast as never,
            authorNoteStory: novelStory as never,
            genOutput: '<response/>'
        });
        const actCtx = buildActSharedContext({ story: novelStory as never, form });
        const seqCtx = buildSequenceSharedContext({ story: novelStory as never, form });
        const seq0 = (novelStory.sequences as Array<Record<string, unknown>>)[0];
        const sceneCtx = buildSceneSharedContext({
            story: novelStory as never,
            seqIdx: 0,
            currentSequence: seq0,
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(novelStory as never, 0),
            sequenceLoreBlock: ''
        });
        const fillPrompt = buildSceneFillPrompt(novelStory, 0);
        const bookendsCtx = buildBookendsStoryContext(novelStory);

        const standardNovelTexts = [
            PROMPTS.conceptualDevelopment,
            PROMPTS.conceptDirectionTask,
            PROMPTS.conceptEnsembleTask,
            PROMPTS.conceptWorldAndWebTask,
            PROMPTS.characterDevelopment,
            PROMPTS.storyArc,
            PROMPTS.arcReview,
            STORY_FORM_PROMPTS.storyFormChooser,
            buildWritingSystemPrompt({ isAudioDrama: false }),
            ...captured.map((c) => c.prompt),
            arcPrompt,
            arcReviewPrompt,
            actCtx,
            seqCtx,
            sceneCtx,
            fillPrompt,
            bookendsCtx
        ];

        for (const txt of standardNovelTexts) {
            const withoutFormBank = txt.replace(/<story_form_bank>[\s\S]*?<\/story_form_bank>/g, '');
            expect(withoutFormBank).not.toMatch(/audio_drama|<audio_drama_format>|Audio Drama|Fish Audio|Drama-3|Single-Narrator/i);
            expect(withoutFormBank).not.toMatch(/Tier 0\.2|for macro act planning|full_length|short_story/);
        }

        // Leaf schema lines in Tier 1.1 must not embed raw nested XML tags.
        const leafSchemaSection = arcPrompt.split('Output Schema:')[1] || '';
        expect(leafSchemaSection).not.toContain('disrupts <status_quo>');
        expect(leafSchemaSection).not.toContain('from <boundaries>');
        expect(leafSchemaSection).not.toContain('in <cast_list>');
    });

    it('injects stage-specific <audio_drama_format> across all planning stages when writing_mode is audio_drama', async () => {
        const dramaStory = makeBaseStory('audio_drama');
        const form = bankStoryForm('eight_sequence')!;
        const { ctx, captured } = makeMockCtx(dramaStory);

        await runTier01ConceptCall({
            ctx,
            newStoryId: 'audit-story-1',
            baselineStory: dramaStory,
            titleToUse: dramaStory.title as string,
            conceptToUse: dramaStory.concept as string,
            authorNoteToUse: '',
            loreTextToUse: ''
        });
        await chooseStoryForm(ctx, { story: { ...dramaStory, form: undefined, form_choice: 'auto' } });
        await runTier02Interviews({
            ctx,
            activeStoryId: 'audit-story-1',
            initialStoryState: dramaStory,
            baselineStory: dramaStory,
            startingCast: dramaStory.cast as never,
            indexedUploadedChunks: [],
            primer: null,
            conceptToUse: dramaStory.concept as string,
            heartOfTheDilemma: dramaStory.heart_of_the_dilemma as string,
            statusQuo: dramaStory.status_quo as string,
            genre: 'Mystery',
            toneAtmosphere: 'Taut',
            slopConfig: { enableSlopAudit: false } as SlopConfig
        });

        const arcPrompt = buildStoryArcGeneratorPrompt({
            concept: dramaStory.concept as string,
            style: dramaStory.style as Record<string, unknown>,
            statusQuo: dramaStory.status_quo as string,
            castList: dramaStory.cast as never,
            authorNoteStory: dramaStory as never
        });
        const actCtx = buildActSharedContext({ story: dramaStory as never, form });
        const seqCtx = buildSequenceSharedContext({ story: dramaStory as never, form });
        const seq0 = (dramaStory.sequences as Array<Record<string, unknown>>)[0];
        const sceneCtx = buildSceneSharedContext({
            story: dramaStory as never,
            seqIdx: 0,
            currentSequence: seq0,
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(dramaStory as never, 0),
            sequenceLoreBlock: ''
        });
        const fillPrompt = buildSceneFillPrompt(dramaStory, 0);
        const bookendsCtx = buildBookendsStoryContext(dramaStory);

        for (const promptText of [
            ...captured.map((c) => c.prompt),
            arcPrompt,
            actCtx,
            seqCtx,
            sceneCtx,
            fillPrompt,
            bookendsCtx
        ]) {
            expect(promptText).toContain('<audio_drama_format>');
            expect(promptText).not.toMatch(/Fish Audio|Drama-3/);
        }

        expect(formatAudioDramaPlanningBlock({ writing_mode: 'novel' }, 'concept')).toBe('');
        expect(formatBookTypeLabel('full_length')).toBe('Full Length');
        expect(formatWritingModeLabel('novel')).toBe('Novel');
        expect(formatWritingModeLabel('audio_drama')).toBe('Audio Drama script');
    });

    it('wires thematic_lexicon, scrubbed details.history, and bookends arc/thread/secret fields downstream', () => {
        const story = makeBaseStory('novel');
        const voiceBlocks = buildStoryVoiceBlocks(story as never);
        expect(voiceBlocks.authorVoiceXml).toContain('Vocabulary & Imagery: soundings, sextant, tide-table, ballast');

        const castList = story.cast as Array<CastMember & Record<string, unknown>>;
        const castWithSecretInHistory = [
            {
                ...castList[0],
                details: {
                    history: 'Apprenticed at Pier Four. Harbor Warden Corso melted the original copperplate in the foundry furnace.'
                }
            }
        ];
        const unrevealed = unrevealedSecretsAt(story as never, 1);
        const sanitized = sanitizeActiveCast(castWithSecretInHistory as never, unrevealed);
        expect(sanitized[0].details?.history).not.toContain('melted the original copperplate');

        // Verify details.history is NOT proactively injected into Writing Agent <scene_cast> (epistemic gating),
        // while still scrubbed in sanitized cast and available to Act/Sequence/Scene planners.
        const sceneCastXml = buildActiveCharacterProfilesBlock(
            sanitized,
            story as never,
            normalizeCastBoard(undefined),
            { povName: 'Mara Vance', povMode: 'close_third' }
        );
        expect(sceneCastXml).not.toContain('Apprenticed at Pier Four');
        const actCtx = buildActSharedContext({ story: story as never, form: bankStoryForm('eight_sequence')! });
        expect(actCtx).toContain('Canonical Facts: Apprenticed at Pier Four');

        const bookendsCtx = buildBookendsStoryContext(story);
        expect(bookendsCtx).toContain('<counterforce_engine>');
        expect(bookendsCtx).toContain('<foundational_payoffs>');
        expect(bookendsCtx).toContain('(Trade-off: Pressing the ledger exposes Tomas to Guild arrest.)');
        expect(bookendsCtx).toContain('Climax impact: Mara must choose between burning the foundry ledger');
    });
});
