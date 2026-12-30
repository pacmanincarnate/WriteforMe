import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import {
    mapPremisePov,
    mapPremiseTense,
    normalizeSceneBlueprint,
    parseDestination,
    parseSpineEntries,
    scenePlannerBookendsBlock,
    stripMetaSequenceRefs,
    styleSeedFromPremise,
    type StoryBookends
} from '@/domain/story';
import { initStory } from '@/pipeline/initStory';
import { buildStoryVoiceBlocks } from '@/pipeline/proseVoiceBlocks';
import { createStoryEntityFromSetup } from '@/pipeline/storySetupBuilder';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { STORY_FORM_PROMPTS } from '@/prompts';

vi.mock('@/services/storage', async () => {
    const actual = await vi.importActual<typeof import('@/services/storage')>('@/services/storage');
    return {
        ...actual,
        storyStore: {
            saveStory: vi.fn(async () => undefined),
            loadStory: vi.fn(async () => null),
            deleteStory: vi.fn(async () => undefined)
        },
        logStore: { saveLogs: vi.fn(async () => undefined) }
    };
});

describe('bookends closing-scene withholding and exit_hook meta-ref stripping', () => {
    const destination = parseDestination(
        `<response>
          <closing_scene><event>FINAL_INK_LEDGER_ENDING</event><stakes>High</stakes><no_return>Done</no_return></closing_scene>
          <first_turn><event>Red error pulses on audit screen</event><stakes>Order broken</stakes><no_return>Breached</no_return></first_turn>
          <midpoint><event>MIDPOINT_BULKHEAD_DISCOVERY</event><stakes>Conspiracy</stakes><no_return>Complicit</no_return></midpoint>
        </response>`
    )!;
    const bookends: StoryBookends = {
        destination,
        spine: parseSpineEntries(
            `<response>
              <sequence_anchor><number>2</number><opens>O2</opens><closes>C2</closes><stakes>S2</stakes></sequence_anchor>
              <sequence_anchor><number>6</number><opens>O6</opens><closes>C6</closes><stakes>S6</stakes></sequence_anchor>
              <sequence_anchor><number>8</number><opens>O8</opens><closes>FINAL_INK_LEDGER_ENDING</closes><stakes>S8</stakes></sequence_anchor>
            </response>`,
            [2, 6, 8]
        )
    };

    it('withholds closing_scene_of_the_book from pre-midpoint sequences and avoids duplicating it later', () => {
        const early = scenePlannerBookendsBlock({ form: DEFAULT_STORY_FORM, bookends }, 2);
        expect(early).not.toContain('<closing_scene_of_the_book>');
        expect(early).not.toContain('FINAL_INK_LEDGER_ENDING');
        expect(early).toContain('MIDPOINT_BULKHEAD_DISCOVERY');
        expect(early).toContain("do not copy its wording into any scene's <exit_hook>");

        const late = scenePlannerBookendsBlock({ form: DEFAULT_STORY_FORM, bookends }, 6);
        expect(late).not.toContain('<closing_scene_of_the_book>');
        expect(late).toContain('name="the closing scene"');
        expect(late.match(/FINAL_INK_LEDGER_ENDING/g)).toHaveLength(1);
    });

    it('strips planner meta-references to numbered or adjacent sequences without hurting in-world prose', () => {
        expect(
            stripMetaSequenceRefs(
                'Clemency stares at the terminal, her fingers trembling—the exact opening of Sequence 2.'
            )
        ).toBe('Clemency stares at the terminal, her fingers trembling.');
        expect(
            stripMetaSequenceRefs('She seals the ledger (leading directly into Sequence 4).')
        ).toBe('She seals the ledger.');
        expect(stripMetaSequenceRefs('The door clicks shut, setting up the next sequence.')).toBe(
            'The door clicks shut.'
        );
        expect(stripMetaSequenceRefs('She finishes typing the override sequence.')).toBe(
            'She finishes typing the override sequence.'
        );

        const bp = normalizeSceneBlueprint({
            title: 'Unyielding',
            exit_hook: 'The red light pulses again—the exact opening of Sequence 2.',
            exit_conditions: 'Left alone in the dark, bridging cleanly into Sequence 2.'
        });
        expect(bp.exit_hook).toBe('The red light pulses again.');
        expect(bp.exit_conditions).toBe('Left alone in the dark.');
    });

    it('guides storyFormChooser to favor status-quo forms for slice-of-life/reflective premises', () => {
        expect(STORY_FORM_PROMPTS.storyFormChooser).toContain('slice-of-life');
        expect(STORY_FORM_PROMPTS.storyFormChooser).toContain('opening status-quo sequence');
        expect(STORY_FORM_PROMPTS.storyFormChooser).toContain('Every novel-length form opens with a grounded status-quo sequence');
    });
});

describe('RNG Story Idea style & narration transfer into Tone and Prose style', () => {
    beforeEach(() => vi.clearAllMocks());

    it('maps every premise POV and tense onto Narration options while preserving multi-POV guidance', () => {
        expect(mapPremisePov('First person')).toEqual({ pov: 'First Person' });
        expect(mapPremisePov('Third-person limited')).toEqual({ pov: 'Third Person, Close' });
        expect(mapPremisePov('Third-person omniscient')).toEqual({ pov: 'Third Person, Omniscient' });
        expect(mapPremisePov('Multiple first-person narrators')).toMatchObject({
            pov: 'First Person',
            pov_note: expect.stringContaining('Multiple first-person narrators')
        });
        expect(mapPremisePov('Multiple third-person limited')).toMatchObject({
            pov: 'Third Person, Close',
            pov_note: expect.stringContaining('Multiple third-person limited narrators')
        });
        expect(mapPremiseTense('Past')).toBe('Past Tense');
        expect(mapPremiseTense('Present')).toBe('Present Tense');

        expect(
            styleSeedFromPremise({
                pov: 'Multiple first-person narrators',
                tense: 'Past',
                voiceSummary: 'Terry Pratchett meets Madeline Miller'
            })
        ).toEqual({
            pov: 'First Person',
            pov_note: expect.stringContaining('Multiple first-person narrators'),
            tense: 'Past Tense',
            authorial_triangulation: 'Terry Pratchett meets Madeline Miller',
            mood: 'Terry Pratchett meets Madeline Miller'
        });
    });

    it('seeds createdStory.style from setupDraft.inputStyleSeed (skipping prose POV/tense for audio_drama)', async () => {
        let saved: PipelineStory = { id: 'default' };
        const ctx = {
            setStory: (next: PipelineStory | ((p: PipelineStory) => PipelineStory)) => {
                saved = typeof next === 'function' ? next(saved) : next;
                return saved;
            },
            getStory: () => saved,
            setWorldPrimer: () => {},
            getSetupDraft: () => ({
                inputTitle: 'Brass Ledger',
                inputConcept: 'A reflective retro-futurist slice of life.',
                inputAuthorNote: 'Keep the footnotes wry.',
                inputWritingMode: 'novel',
                inputStyleSeed: {
                    pov: 'First Person',
                    pov_note: 'Multiple first-person narrators: rotate "I" viewpoint across scenes.',
                    tense: 'Past Tense',
                    authorial_triangulation: 'Terry Pratchett meets Madeline Miller',
                    mood: 'Terry Pratchett meets Madeline Miller'
                }
            })
        } as unknown as PipelineRuntimeContext;

        const created = await createStoryEntityFromSetup(ctx, { navigateToOverview: false });
        expect(created?.story.style).toMatchObject({
            pov: 'First Person',
            tense: 'Past Tense',
            authorial_triangulation: 'Terry Pratchett meets Madeline Miller',
            mood: 'Terry Pratchett meets Madeline Miller',
            pov_note: expect.stringContaining('Multiple first-person narrators')
        });

        const audioCtx = {
            ...ctx,
            getSetupDraft: () => ({
                inputTitle: 'Brass Ledger Audio',
                inputConcept: 'Audio script.',
                inputWritingMode: 'audio_drama',
                inputStyleSeed: {
                    pov: 'First Person',
                    tense: 'Past Tense',
                    authorial_triangulation: 'Terry Pratchett meets Madeline Miller',
                    mood: 'Terry Pratchett meets Madeline Miller'
                }
            })
        } as unknown as PipelineRuntimeContext;
        const audioCreated = await createStoryEntityFromSetup(audioCtx, { navigateToOverview: false });
        const audioStyle = audioCreated?.story.style as Record<string, unknown>;
        expect(audioStyle.pov).toBeUndefined();
        expect(audioStyle.tense).toBeUndefined();
        expect(audioStyle.authorial_triangulation).toBe('Terry Pratchett meets Madeline Miller');
    });

    it('locks narration and authorial triangulation through Tier 0.1 into final style and prose voice blocks', async () => {
        const promptsSeen: string[] = [];
        let story: PipelineStory = {
            id: 'story_rng_1',
            title: 'Brass Ledger',
            concept: 'A reflective retro-futurist slice of life.',
            author_note: 'Keep the wit humane.',
            writing_mode: 'novel',
            book_type: 'novella',
            target_word_count: 40000,
            style: {
                pov: 'First Person',
                tense: 'Past Tense',
                pov_note: 'Multiple first-person narrators: rotate "I" viewpoint across scenes.',
                authorial_triangulation: 'Terry Pratchett meets Madeline Miller',
                mood: 'Terry Pratchett meets Madeline Miller'
            }
        };
        const ctx = {
            getStory: () => story,
            setStory: (next: PipelineStory | ((p: PipelineStory) => PipelineStory)) => {
                story = typeof next === 'function' ? next(story) : next;
                return story;
            },
            updateStoryById: async (_id: string, updater: (p: PipelineStory) => PipelineStory) => {
                story = updater(story);
                return story;
            },
            setLoading: () => {},
            setLoadingStep: () => {},
            setActivePipelineWork: () => {},
            setView: () => {},
            setWorldPrimer: () => {},
            setSelectedAct: () => {},
            setSelectedSequence: () => {},
            setSelectedScene: () => {},
            setActiveStoryId: () => {},
            refreshLibrary: async () => {},
            showToast: () => {},
            getSlopConfig: () => ({ enableNameBank: false }),
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            logPipelineValidation: () => {},
            logPipelineError: () => {},
            logPipelineDelay: () => {},
            getEnableReview: () => false,
            getEnableNarrativeLenses: () => true,
            getFeedbackLedger: () => ({}),
            setFeedbackLedger: () => {},
            callAI: vi.fn(async (prompt: string, _sys: string, _j: boolean, logName: string) => {
                promptsSeen.push(prompt);
                if (logName.includes('Conceptual Development')) {
                    return `<response>
  <synthesized_authorial_persona>Warm satirical mythic voice.</synthesized_authorial_persona>
  <genre_pacing_and_dialogue_rules>Balance wit with quiet empathy.</genre_pacing_and_dialogue_rules>
  <strict_anti_patterns>Avoid grim cynicism.</strict_anti_patterns>
  <genre_classification><primary_engine>Retro-Futurist Satire</primary_engine></genre_classification>
  <tone_and_atmosphere>
    <authorial_triangulation>WRONG MODEL OVERRIDE</authorial_triangulation>
    <sensory_directive>Warm brass and quiet tea.</sensory_directive>
  </tone_and_atmosphere>
  <writing_style_description><focalizer_bias>Notices small ironies.</focalizer_bias><thematic_lexicon>Brass, ink, tea.</thematic_lexicon></writing_style_description>
  <heart_of_the_dilemma>Comfort vs. honest witness.</heart_of_the_dilemma>
  <status_quo>Aurelia-9 Archives hum quietly.</status_quo>
  <character_briefs>
    <brief><id>C1</id><name>Clemency Hayward</name><corner_role>MAIN_CHARACTER</corner_role><role>Protagonist</role><summary>Archivist.</summary><core_flaw>Order</core_flaw><core_desire>Truth</core_desire></brief>
    <brief><id>C2</id><name>Abel Chandler</name><corner_role>THE_CHALLENGER</corner_role><role>Foil</role><summary>Engineer.</summary><core_flaw>Reckless</core_flaw><core_desire>Connection</core_desire></brief>
  </character_briefs>
</response>`;
                }
                if (prompt.includes('BEGIN DEVELOPING CHARACTER PROFILES')) {
                    return `<response><character_registry><first_person_interview>I checked the ledger.</first_person_interview><canonical_facts>Archivist.</canonical_facts><core_yearning>Truth.</core_yearning></character_registry></response>`;
                }
                return `<response><core_thematic_argument>Truth matters.</core_thematic_argument><inciting_incident>Anomaly appears.</inciting_incident><starting_value_state>Order</starting_value_state><ending_value_state>Witness</ending_value_state><narrative_threads><thread><id>T1</id><name>Audit</name><description>Audit</description><collision_tradeoff>Cost</collision_tradeoff></thread></narrative_threads></response>`;
            })
        } as unknown as PipelineRuntimeContext;

        await initStory(ctx, false, { existingStory: story });

        expect(promptsSeen[0]).toContain('POV: First Person | Tense: Past Tense | Multiple first-person narrators');
        expect(promptsSeen[0]).toContain('<tone_lock>Authorial influences: Terry Pratchett meets Madeline Miller.');

        const finalStyle = story.style as Record<string, unknown>;
        expect(finalStyle.pov).toBe('First Person');
        expect(finalStyle.tense).toBe('Past Tense');
        expect(finalStyle.authorial_triangulation).toBe('Terry Pratchett meets Madeline Miller');
        expect(finalStyle.mood).toBe('Terry Pratchett meets Madeline Miller');
        expect(finalStyle.tone_raw).toContain('<authorial_triangulation>Terry Pratchett meets Madeline Miller</authorial_triangulation>');
        expect(finalStyle.tone_raw).not.toContain('WRONG MODEL OVERRIDE');

        const voice = buildStoryVoiceBlocks(story as never);
        expect(voice.povMode).toBe('first');
        expect(voice.tenseLabel).toBe('Past Tense');
        expect(voice.authorVoiceXml).toContain('Multiple first-person narrators');
        expect(voice.genreAndPacingXml).toContain('Terry Pratchett meets Madeline Miller');
    });
});
