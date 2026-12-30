import { describe, expect, it, vi } from 'vitest';
import { bankStoryForm } from '@/config';
import { ARC_SECTION_TIERS, cacheOrderProblems, takeCachePoint } from '@/domain/prompt/cacheLayout';
import {
    buildActSharedContext,
    buildSceneFillPrompt,
    buildSequenceSharedContext,
    computeSequenceLengthPlan,
    parseStoryArcXml,
    parseStructuredStyle
} from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import { NARRATIVE_MODES } from '@/config';
import {
    buildStoryArcGeneratorPrompt,
    buildStoryArcReviewerPrompt,
    initStory,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import { parseConceptFoundation } from '@/pipeline/initStoryConceptCastParser';
import { runTier01ConceptCall } from '@/pipeline/initStoryConceptPrompt';
import { runTier02Interviews } from '@/pipeline/initStoryInterviews';
import { PROMPTS } from '@/prompts';
import { requiredTagsOf } from '@/prompts/overrides';
import { storyStore, logStore } from '@/services/storage';

const TITLE_CANARY = 'UNRELATED_WORKING_TITLE_CANARY_99';

function makeInitCtx(story: PipelineStory, callAI: ReturnType<typeof vi.fn>) {
    let state: PipelineStory = { ...story };
    const ctx = {
        getImportingLore: () => false,
        getStory: () => state,
        setStory: (updater: PipelineStory | ((prev: PipelineStory) => PipelineStory)) => {
            state = typeof updater === 'function' ? updater(state) : updater;
            return state;
        },
        updateStoryById: async (_id: string, updater: (prev: PipelineStory) => PipelineStory) => {
            state = updater(state);
            return state;
        },
        getInitializingStoryIdRef: () => ({ current: null }),
        setInitializingStoryId: () => {},
        setActivePipelineWork: () => {},
        setLoading: () => {},
        setLoadingStep: () => {},
        showToast: () => {},
        getSetupDraft: () => ({}),
        getPendingSetupLoreMap: () => ({}),
        getStorySnapshotsByIdMap: () => ({}),
        getSkipNextIdbHydrationIdRef: () => ({ current: null }),
        getIsInitialMountRef: () => ({ current: false }),
        getHasHydratedStoryRef: () => ({ current: true }),
        getIsLogHydratedRef: () => ({ current: true }),
        setSelectedAct: () => {},
        setSelectedSequence: () => {},
        setSelectedScene: () => {},
        setPromptLog: () => {},
        setWorldPrimer: () => {},
        setActiveStoryId: () => {},
        setView: () => {},
        refreshLibrary: async () => {},
        getSlopConfig: () => ({ enableSlopAudit: false, enableUpstreamNameAudit: false, enableNameBank: false }),
        getEffectiveModelConfig: () => ({ provider: 'gemini' }),
        getApiProvider: () => 'gemini',
        getRagEnabled: () => false,
        setRagStatus: () => {},
        bumpRagIndexRevision: () => {},
        retrieveContext: async () => [],
        getEmbeddingService: () => null,
        getVectorStore: () => null,
        logPipelineValidation: () => {},
        logPipelineError: () => {},
        logPipelineDelay: () => {},
        getEnableReview: () => true,
        getEnableNarrativeLenses: () => true,
        getFeedbackLedger: () => ({}),
        setFeedbackLedger: () => {},
        callAI
    } as unknown as PipelineRuntimeContext;
    return { ctx, getState: () => state };
}

describe('Phase 1 Initial Concept, Auto Form, and Story Arc Prompt Overhaul', () => {
    it('keeps system prompts free of output-schema XML tags and TTS voice-over instructions', () => {
        expect(requiredTagsOf(PROMPTS.conceptualDevelopment)).toEqual([
            'core_mandate',
            'output_contract',
            'system_role'
        ]);
        expect(requiredTagsOf(PROMPTS.characterDevelopment)).toEqual([]);
        expect(requiredTagsOf(PROMPTS.storyArc)).toEqual([]);
        expect(requiredTagsOf(PROMPTS.arcReview)).toEqual([]);
        for (const key of [
            'conceptualDevelopment',
            'conceptDirectionTask',
            'conceptEnsembleTask',
            'conceptWorldAndWebTask',
            'characterDevelopment',
            'storyArc',
            'arcReview'
        ] as const) {
            expect(PROMPTS[key]).not.toMatch(/vocal_cadence|Breeze 2|ad voice-over|news broadcast/i);
        }
    });

    it('Tier 0.1 omits title and TTS specs across all 3 passes, includes scale/author_direction/pillars, and fixes C1->C3 Comforter matrix', async () => {
        const prompts: string[] = [];
        const callAI = vi.fn(async (prompt: string, _sys: string, _j: boolean, logName: string) => {
            prompts.push(prompt);
            if (logName.includes('1/3')) {
                return `<response>
  <synthesized_authorial_persona>Warm maritime novelist.</synthesized_authorial_persona>
  <genre_pacing_and_dialogue_rules>Keep 30% spoken dialogue.</genre_pacing_and_dialogue_rules>
  <strict_anti_patterns>Avoid clinical detachment; show human warmth.</strict_anti_patterns>
  <genre_classification>
    <primary_engine>Coastal Cozy Drama</primary_engine>
    <played_straight>Quiet community solidarity</played_straight>
    <ruthlessly_subverted>No sudden villainous sabotage</ruthlessly_subverted>
    <boundaries>All tides follow real harbor tables.</boundaries>
  </genre_classification>
  <tone_and_atmosphere>
    <authorial_triangulation>Elizabeth Strout and Becky Chambers</authorial_triangulation>
    <sensory_directive>Shift from salt-spray craft in action to quiet tea-kettle pauses in reflection.</sensory_directive>
  </tone_and_atmosphere>
  <writing_style_description>
    <focalizer_bias>Notices chipped paint and unpaid debts.</focalizer_bias>
    <thematic_lexicon>Tide tables, hemp rope, cedar planking.</thematic_lexicon>
    <syntactic_rhythm>Modulates crisp dockside beats with unhurried reflective clauses.</syntactic_rhythm>
    <anti_patterns>Avoid melodramatic doom foreshadowing.</anti_patterns>
  </writing_style_description>
  <premise_pillars>- Nora Hale refuses outside favors to run her late father's boatyard alone.</premise_pillars>
  <heart_of_the_dilemma>Keep the boathouse closed to protect pride, or ask the harbor guild for help?</heart_of_the_dilemma>
</response>`;
            }
            if (logName.includes('2/3')) {
                return `<response>
  <character_briefs>
    <brief><id>C1</id><name>Nora Hale</name><corner_role>MAIN_CHARACTER</corner_role><role>Protagonist</role><summary>Boatwright keeping her yard afloat.</summary><core_flaw>Refuses favors</core_flaw><core_desire>Save the yard</core_desire></brief>
    <brief><id>C2</id><name>Tomas Reed</name><corner_role>THE_CHALLENGER</corner_role><role>Foil</role><summary>Rigger who trades help freely.</summary><core_flaw>Overpromises</core_flaw><core_desire>Build a co-op</core_desire></brief>
  </character_briefs>
</response>`;
            }
            return `<response>
  <status_quo>Oakhaven pier hums at low tide as Nora Hale sands planks while Tomas Reed hauls oakum along Berth 4.</status_quo>
  <relationship_matrix>
    <relationship><source_id>C1</source_id><target_id>C2</target_id><dynamic_summary>Guarded respect</dynamic_summary><hidden_tension>Unspoken need for help</hidden_tension><trust_level>5</trust_level></relationship>
  </relationship_matrix>
</response>`;
        });
        const { ctx } = makeInitCtx(
            { id: 's1', title: TITLE_CANARY, book_type: 'novella', target_word_count: 42000, writing_mode: 'novel' },
            callAI
        );
        const res = await runTier01ConceptCall({
            ctx,
            newStoryId: 's1',
            baselineStory: ctx.getStory(),
            titleToUse: TITLE_CANARY,
            conceptToUse: 'A boatwright faces winter repairs.',
            authorNoteToUse: 'Keep it warm and grounded.',
            loreTextToUse: ''
        });

        expect(prompts).toHaveLength(3);
        for (const p of prompts) {
            expect(p).not.toContain(TITLE_CANARY);
            expect(p).not.toMatch(/vocal_cadence|narrator_vocal_cadence|Breeze 2/i);
            expect(p).toContain('<story_scale>');
            expect(p).toContain('<author_direction>');
        }
        expect(prompts[0]).toContain('<synthesized_authorial_persona>');
        expect(prompts[0]).toContain('<thematic_lexicon>');
        expect(prompts[1]).toContain('<established_story_direction>');
        expect(prompts[2]).toContain('<established_ensemble>');
        expect(prompts[2]).toContain('<trust_level>8</trust_level>');

        const parsed = parseConceptFoundation({
            ctx,
            conceptOutput: res.conceptOutput,
            conceptToUse: 'A boatwright faces winter repairs.',
            seriesReturningCast: []
        });
        expect(parsed.authorialPersona).toBe('Warm maritime novelist.');
        expect(parsed.genreRules).toBe('Keep 30% spoken dialogue.');
        expect(parsed.strictAntiPatterns).toContain('Avoid clinical detachment');
        expect(parsed.narratorCadence.length).toBeGreaterThan(20);
        expect(parsed.startingCast[0].vocal_cadence?.length).toBeGreaterThan(20);

        const styleObj = parseStructuredStyle(parsed.styleDesc);
        expect(styleObj.thematicLexicon).toBe('Tide tables, hemp rope, cedar planking.');
        expect(styleObj.focalizerBias).toContain('chipped paint');
    });

    it('Tier 0.2 omits title/TTS, includes relationships, author_direction, form_note, and saves canonical_facts to details.history', async () => {
        const prompts: string[] = [];
        const callAI = vi.fn(async (prompt: string) => {
            prompts.push(prompt);
            return `<response><character_registry>
  <id>C1</id><name>Nora Hale</name>
  <first_person_interview>"I sand the hull before dawn," Nora says.</first_person_interview>
  <canonical_facts>- Runs Hale Boatyard at Berth 4.\n- Owes Tomas Reed three crates of oakum.</canonical_facts>
  <core_yearning>Keep the yard standing without losing her neighbors.</core_yearning>
</character_registry></response>`;
        });
        const form = bankStoryForm('kishotenketsu')!;
        const { ctx } = makeInitCtx({ id: 's2', title: TITLE_CANARY, form }, callAI);
        const cast = [
            {
                id: 'C1',
                name: 'Nora Hale',
                role: 'Protagonist',
                corner_role: 'MAIN_CHARACTER',
                core_flaw: 'Refuses favors',
                core_desire: 'Save the yard',
                why_they_are_tempting: 'Steady warmth',
                human_sympathy: 'Lost her father at sea'
            }
        ];
        const updated = await runTier02Interviews({
            ctx,
            activeStoryId: 's2',
            initialStoryState: {
                id: 's2',
                title: TITLE_CANARY,
                author_note: 'No melodrama.',
                form,
                relationships: {
                    'Nora Hale->Tomas Reed': { current: 'Guarded respect', hidden_tension: 'Unpaid oakum', trust_level: 6 }
                }
            },
            baselineStory: {},
            startingCast: cast,
            indexedUploadedChunks: [],
            primer: null,
            conceptToUse: 'A boatwright faces winter repairs.',
            heartOfTheDilemma: 'Pride vs. help',
            statusQuo: 'Berth 4 at low tide.',
            genre: '<primary_engine>Cozy Drama</primary_engine>',
            toneAtmosphere: '<authorial_triangulation>Strout</authorial_triangulation>',
            slopConfig: null
        });

        expect(prompts[0]).not.toContain(TITLE_CANARY);
        expect(prompts[0]).not.toContain('vocal_cadence');
        expect(prompts[0]).toContain('<author_direction>');
        expect(prompts[0]).toContain('<story_form_note>');
        expect(prompts[0]).toContain('<character_relationships>');
        expect(prompts[0]).toContain('<canonical_facts>');
        expect(prompts[0]).toContain('<why_they_are_tempting>');
        expect(prompts[0]).toContain('<human_sympathy>');
        const savedCast = updated.cast as Array<{ details?: { history?: string }; vocal_cadence?: string }>;
        expect(savedCast[0].details?.history).toContain('Owes Tomas Reed three crates of oakum');
        expect(savedCast[0].vocal_cadence?.length).toBeGreaterThan(20);
    });

    it('initStory runs Story Form Chooser after Tier 0.1 and before Tier 0.2 and Tier 1.1', async () => {
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(storyStore, 'loadStory').mockResolvedValue(null);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
        const callOrder: string[] = [];
        let arcPromptSeen = '';

        const callAI = vi.fn(async (prompt: string, _sys: string, _json: boolean, logName: string) => {
            callOrder.push(logName);
            if (logName.includes('Conceptual Development')) {
                return `<response>
  <synthesized_authorial_persona>Quiet coastal voice.</synthesized_authorial_persona>
  <genre_pacing_and_dialogue_rules>Unhurried scenes.</genre_pacing_and_dialogue_rules>
  <strict_anti_patterns>No villains.</strict_anti_patterns>
  <genre_classification><primary_engine>Slice of Life</primary_engine></genre_classification>
  <tone_and_atmosphere><authorial_triangulation>Strout</authorial_triangulation></tone_and_atmosphere>
  <writing_style_description><focalizer_bias>Tactile</focalizer_bias></writing_style_description>
  <heart_of_the_dilemma>Pride vs. help</heart_of_the_dilemma>
  <status_quo>Berth 4 at dawn.</status_quo>
  <character_briefs><brief><id>C1</id><name>Nora Hale</name><corner_role>MAIN_CHARACTER</corner_role><role>Protagonist</role><core_flaw>Pride</core_flaw><core_desire>Peace</core_desire></brief><brief><id>C2</id><name>Tomas Reed</name><corner_role>THE_CHALLENGER</corner_role><role>Challenger</role><core_flaw>Impatience</core_flaw><core_desire>Connection</core_desire></brief></character_briefs>
</response>`;
            }
            if (logName.includes('Story Form Chooser')) {
                return '<response><form_id>kishotenketsu</form_id><reason>Quiet contrast fits slice of life.</reason></response>';
            }
            if (logName.includes('Character Developer')) {
                return '<response><character_registry><id>C1</id><name>Nora Hale</name><first_person_interview>"Morning," Nora says.</first_person_interview><canonical_facts>- Works Berth 4.</canonical_facts><core_yearning>Rest.</core_yearning></character_registry></response>';
            }
            if (logName.includes('Reviewer')) {
                return '<response><critique_analysis>Solid.</critique_analysis><status>PASS</status></response>';
            }
            if (logName.includes('Lore Extraction')) {
                return '<extracted_lore>NONE</extracted_lore>';
            }
            if (logName.includes('Story Arc Agent')) {
                arcPromptSeen = prompt;
            }
            return `<response>
  <global_arc>
    <core_thematic_argument>Shared work outlasts solitary pride.</core_thematic_argument>
    <starting_value_state>Guarded</starting_value_state>
    <ending_value_state>Connected</ending_value_state>
    <inciting_incident>A stray skiff drifts into Berth 4.</inciting_incident>
    <counterforce_engine>Seasonal tides and quiet habit.</counterforce_engine>
    <major_surprises_and_twists>1. The skiff belongs to her estranged cousin.</major_surprises_and_twists>
    <foundational_payoffs>The patched skiff sails at the festival.</foundational_payoffs>
  </global_arc>
  <narrative_threads>
    <thread><thread_id>T1</thread_id><name>Skiff</name><description>Repairing the boat.</description><collision_tradeoff>Takes time from winterizing.</collision_tradeoff></thread>
    <thread><thread_id>T2</thread_id><name>Harbor</name><description>Neighbors pitching in.</description><collision_tradeoff>Tests Nora's pride.</collision_tradeoff></thread>
    <thread><thread_id>T3</thread_id><name>Pride</name><description>Letting go.</description><collision_tradeoff>Clashes with self-reliance.</collision_tradeoff></thread>
  </narrative_threads>
  <character_arcs><arc><char_id>Nora Hale</char_id><lie_believed>Alone is safer</lie_believed><truth_needed>Help is mutual</truth_needed><arc_catalyst>The skiff</arc_catalyst><arc_description>Opens the yard.</arc_description></arc></character_arcs>
</response>`;
        });

        const { ctx } = makeInitCtx(
            { id: 'story_init_auto', title: TITLE_CANARY, concept: 'A stray skiff arrives at a quiet harbor.', form_choice: 'auto' },
            callAI
        );
        const result = await initStory(ctx, true, { existingStory: ctx.getStory() });
        expect(callOrder[0]).toBe('Conceptual Development (1/3 - Voice & Premise)');
        expect(callOrder[1]).toBe('Conceptual Development (2/3 - Core Ensemble)');
        expect(callOrder[2]).toBe('Conceptual Development (3/3 - World & Ties)');
        expect(callOrder[3]).toBe('Story Form Chooser');
        const firstInterviewIdx = callOrder.findIndex((c) => c.includes('Character Developer'));
        const arcIdx = callOrder.findIndex((c) => c.includes('Story Arc Agent'));
        expect(firstInterviewIdx).toBeGreaterThan(3);
        expect(arcIdx).toBeGreaterThan(firstInterviewIdx);
        expect(result?.form).toMatchObject({ id: 'kishotenketsu', chosen_by: 'model' });
        expect(arcPromptSeen).toContain('<story_form name="Kishōtenketsu"');
        expect(arcPromptSeen).toContain('<clue sequence="2">');
        expect(arcPromptSeen).toContain('<reveal_target_sequence>3</reveal_target_sequence>');
        expect(arcPromptSeen).not.toContain('sequence="5"');
        expect(arcPromptSeen).not.toContain(TITLE_CANARY);
        expect(result?.counterforce_engine).toBe('Seasonal tides and quiet habit.');
        expect(result?.foundational_payoffs).toBe('The patched skiff sails at the festival.');
    });

    it('Tier 1.1 Arc Generator & Reviewer share identical CACHE_POINT prefix and downstream planners scrub/consume new fields', () => {
        const story: PipelineStory & Record<string, unknown> = {
            id: 's_arc',
            title: TITLE_CANARY,
            concept: 'A harbor clerk uncovers forged customs seals.',
            heart_of_the_dilemma: 'Protect her brother or expose the guild.',
            status_quo: 'Oakhaven Berth 4 at dawn.',
            author_note: 'Keep tides exact.',
            world_primer: 'Oakhaven runs on tide tables.',
            counterforce_engine: 'Harbor Master Vane wants fast clearance and misses SECRET_VANE_DEBT.',
            foundational_payoffs: 'The brass seal from Seq 1 locks the floodgate.',
            starting_value_state: 'Isolated',
            ending_value_state: 'Accountable',
            inciting_incident: 'A crate washes ashore.',
            major_surprises_and_twists: 'Vane owes the smugglers.',
            cast: [
                {
                    id: 'C1',
                    name: 'Ilse Varga',
                    role: 'Protagonist',
                    corner_role: 'MAIN_CHARACTER',
                    core_flaw: 'Withholds trust',
                    core_desire: 'Clear her name',
                    details: { history: '- Audits Berth 4 manifests.' }
                },
                {
                    id: 'C2',
                    name: 'Tomas Hale',
                    role: 'Clerk',
                    corner_role: 'THE_CHALLENGER',
                    core_flaw: 'Avoids conflict',
                    core_desire: 'Protect family'
                }
            ],
            relationships: {
                'Ilse Varga->Tomas Hale': { current: 'Wary', hidden_tension: 'Suspects forgery', trust_level: 4 }
            },
            threads: [
                { id: 'T1', name: 'Customs', description: 'Trace the seals.', collision_tradeoff: 'Exposes Tomas in T2.' },
                { id: 'T2', name: 'Kin', description: 'Protect Tomas.', collision_tradeoff: 'Stalls T1.' },
                { id: 'T3', name: 'Trust', description: 'Share the burden.', collision_tradeoff: 'Risks betrayal.' }
            ],
            character_arcs: [{ char_id: 'Ilse Varga', lie_believed: 'Alone is safe', truth_needed: 'Trust allies', arc_catalyst: 'Crate', arc_description: 'Learns to trust.' }],
            acts: [{ number: 1, title: 'Tide', description: 'Setup' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Berth 4', description: 'Opening' }],
            secret_vault: [
                {
                    id: 'sec1',
                    title: 'Vane Smuggling Debt',
                    truth: 'SECRET_VANE_DEBT',
                    climax_impact: 'Ilse must choose between burning Vane or saving the dike.',
                    reveal_anchor: { act_number: 3, sequence_number: 7 },
                    status: 'dormant',
                    clue_schedule: [{ sequence_number: 1, behavioral_directive: 'Ash on sleeve', benign_reason: 'Stove' }]
                }
            ]
        };

        const gen = buildStoryArcGeneratorPrompt({
            concept: String(story.concept),
            heartOfTheDilemma: String(story.heart_of_the_dilemma),
            arcLoreBlocks: `<world_primer>${story.world_primer}</world_primer>`,
            pillarsBlock: '<synthesized_authorial_persona>Maritime noir</synthesized_authorial_persona>',
            style: { genre_raw: '<primary_engine>Mystery</primary_engine>' },
            statusQuo: String(story.status_quo),
            castList: story.cast as never,
            authorNoteStory: story as never
        });
        const rev = buildStoryArcReviewerPrompt({
            concept: String(story.concept),
            heartOfTheDilemma: String(story.heart_of_the_dilemma),
            arcLoreBlocks: `<world_primer>${story.world_primer}</world_primer>`,
            pillarsBlock: '<synthesized_authorial_persona>Maritime noir</synthesized_authorial_persona>',
            style: { genre_raw: '<primary_engine>Mystery</primary_engine>' },
            statusQuo: String(story.status_quo),
            castList: story.cast as never,
            authorNoteStory: story as never,
            genOutput: '<response/>'
        });

        const genSplit = takeCachePoint(gen);
        const revSplit = takeCachePoint(rev);
        expect(genSplit.cacheSplitIndex).not.toBeNull();
        expect(revSplit.cacheSplitIndex).toBe(genSplit.cacheSplitIndex);
        expect(revSplit.prompt.slice(0, revSplit.cacheSplitIndex!)).toBe(
            genSplit.prompt.slice(0, genSplit.cacheSplitIndex!)
        );
        expect(cacheOrderProblems(genSplit.prompt, ARC_SECTION_TIERS)).toEqual([]);
        expect(gen).not.toContain(TITLE_CANARY);
        expect(gen).toContain('Audits Berth 4 manifests.');
        expect(gen).toContain('<character_relationships>');

        const parsedArc = parseStoryArcXml(`<response>
          <global_arc>
            <core_thematic_argument>Justice</core_thematic_argument>
            <starting_value_state>S</starting_value_state>
            <ending_value_state>E</ending_value_state>
            <inciting_incident>I</inciting_incident>
            <counterforce_engine>CF_ENGINE</counterforce_engine>
            <foundational_payoffs>PAYOFF_PROMISE</foundational_payoffs>
          </global_arc>
          <narrative_threads>
            <thread><thread_id>T1</thread_id><name>A</name><description>D</description><collision_tradeoff>TRADEOFF_1</collision_tradeoff></thread>
          </narrative_threads>
          <secret_vault>
            <secret><title>S1</title><truth>T</truth><climax_impact>CLIMAX_CHOICE</climax_impact></secret>
          </secret_vault>
        </response>`);
        expect(parsedArc.counterforce_engine).toBe('CF_ENGINE');
        expect(parsedArc.foundational_payoffs).toBe('PAYOFF_PROMISE');
        expect(parsedArc.threads[0].collision_tradeoff).toBe('TRADEOFF_1');
        expect(parsedArc.secret_vault[0].climax_impact).toBe('CLIMAX_CHOICE');

        const actCtx = buildActSharedContext({ story: story as never, form: bankStoryForm('eight_sequence')! });
        expect(actCtx).toContain('<counterforce_engine>');
        expect(actCtx).toContain('<foundational_payoffs>');
        expect(actCtx).toContain('<collision_tradeoff>Exposes Tomas in T2.</collision_tradeoff>');
        expect(actCtx).toContain('<climax_impact>');
        expect(actCtx).not.toContain('/10</trust_level>');

        const seqPreReveal = buildSequenceSharedContext({
            story: story as never,
            batch: { from: 1, to: 2 }
        });
        expect(seqPreReveal).not.toContain('SECRET_VANE_DEBT');
        expect(seqPreReveal).toContain('<foundational_payoffs>');

        const seqReveal = buildSequenceSharedContext({
            story: story as never,
            batch: { from: 7, to: 8 }
        });
        expect(seqReveal).toContain('<climax_impact>Ilse must choose between burning Vane or saving the dike.</climax_impact>');

        const sceneCtx = buildSceneSharedContext({
            story: story as never,
            seqIdx: 0,
            currentSequence: { number: 1, parent_act: 1, title: 'Berth 4' },
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(story as never, 0),
            sequenceLoreBlock: ''
        });
        expect(sceneCtx).toContain('Canonical Facts: - Audits Berth 4 manifests.');
        expect(sceneCtx).toContain('tradeoff="Exposes Tomas in T2."');
        expect(sceneCtx).not.toContain('vocal_cadence');

        const fillPrompt = buildSceneFillPrompt(
            {
                ...story,
                style: { genre_raw: '<primary_engine>Mystery</primary_engine>', tone_raw: '<authorial_triangulation>Strout</authorial_triangulation>' },
                strict_anti_patterns: 'No masterminds.',
                scenes: { '0': [{ id: '1.1', number: '1.1', title: 'Dock Check', pov_character: 'Ilse Varga' }] }
            },
            0
        );
        expect(fillPrompt).not.toContain(TITLE_CANARY);
        expect(fillPrompt).toContain('<genre_classification>');
        expect(fillPrompt).toContain('<story_boundaries>');
        expect(fillPrompt).toContain('<world_primer>');
        expect(fillPrompt).toContain('Trade-off: Exposes Tomas in T2.');
    });
});
