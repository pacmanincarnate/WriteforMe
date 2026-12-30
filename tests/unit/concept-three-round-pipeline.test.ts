import { afterEach, describe, expect, it, vi } from 'vitest';
import { bankStoryForm, mapLogNameToStepId } from '@/config';
import {
    CONCEPT_SECTION_TIERS,
    cacheOrderProblems,
    takeCachePoint
} from '@/domain/prompt/cacheLayout';
import { commonPrefixLength } from '@/domain/prompt/sharedPrefix';
import { logCallName, stepNameOf } from '@/domain/story';
import { readFirstFacts } from '@/pipeline/completeCreation';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { parseConceptRelationships } from '@/pipeline/initStoryConceptAudit';
import {
    buildConceptFrozenPrefix,
    buildConceptPass1Prompt,
    buildConceptPass2Prompt,
    buildConceptPass3Prompt,
    extractEstablishedDirectionBlock,
    extractEstablishedEnsembleBlock,
    mergeConceptPassOutputs
} from '@/pipeline/initStoryConceptBuilders';
import { parseConceptFoundation } from '@/pipeline/initStoryConceptCastParser';
import { runTier01ConceptCall } from '@/pipeline/initStoryConceptPrompt';
import { PROMPTS } from '@/prompts';
import {
    applyPromptOverrides,
    listEditablePrompts,
    promptProblems,
    requiredTagsOf,
    savePromptOverride
} from '@/prompts/overrides';

const TITLE_CANARY = 'SECRET_WORKING_TITLE_DO_NOT_LEAK_42';

const SAMPLE_PASS_1 = `<response>
  <synthesized_authorial_persona>Crisp maritime novelist blending tactile harbor labor with quiet emotional warmth.</synthesized_authorial_persona>
  <genre_pacing_and_dialogue_rules>Balance brisk dockside banter with unhurried reflection; keep dialogue concrete and active.</genre_pacing_and_dialogue_rules>
  <strict_anti_patterns>Avoid clinical emotion labels; show tension through deliberate handwork and glances.</strict_anti_patterns>
  <genre_classification>
    <primary_engine>Coastal Cozy Mystery</primary_engine>
    <played_straight>Tight-knit harbor guild solidarity</played_straight>
    <ruthlessly_subverted>No mustache-twirling syndicate mastermind</ruthlessly_subverted>
    <boundaries>All boat movements obey real harbor tides and radio logs.</boundaries>
  </genre_classification>
  <tone_and_atmosphere>
    <authorial_triangulation>Elizabeth Strout and Louise Penny</authorial_triangulation>
    <sensory_directive>Track salt wind, wet cedar, and ledger ink in close third past tense.</sensory_directive>
  </tone_and_atmosphere>
  <writing_style_description>
    <focalizer_bias>Notices chipped caulking and missed ledger entries before personal slights.</focalizer_bias>
    <thematic_lexicon>Tide tables, oakum, brass calipers, ferry schedules.</thematic_lexicon>
    <syntactic_rhythm>Short dockside clauses balanced by measured reflective sentences.</syntactic_rhythm>
    <anti_patterns>Avoid repeating fog metaphors; ground weather in physical traction and sound.</anti_patterns>
  </writing_style_description>
  <premise_pillars>- Nora Hale runs her late father's boatyard alone.\n- The harbor customs ledger contains altered tonnage stamps.</premise_pillars>
  <heart_of_the_dilemma>Protect fierce independence at Berth 4, or trust neighbors enough to share the yard's debts and risks?</heart_of_the_dilemma>
</response>`;

const SAMPLE_PASS_2 = `<response><character_briefs>
  <brief><id>C1</id><name>Nora Hale</name><corner_role>MAIN_CHARACTER</corner_role><role>Protagonist</role><summary>Boatwright keeping Hale Yard afloat through winter refits.</summary><core_flaw>Refuses favors to avoid feeling indebted.</core_flaw><why_it_makes_sense>Her father lost half the slipway to bad loans.</why_it_makes_sense><what_it_costs_them>Leaves her isolated when storm repairs pile up.</what_it_costs_them><core_desire>Keep the yard standing on honest terms.</core_desire></brief>
  <brief><id>C2</id><name>Tomas Reed</name><corner_role>THE_CHALLENGER</corner_role><role>Love Interest</role><summary>Harbor rigger who swaps labor freely across every pier.</summary><way_of_living>Treats shared favors as the harbor's real currency.</way_of_living><why_it_is_appealing>His easy warmth turns drudgery into camaraderie.</why_it_is_appealing><core_flaw>Overpromises his time and misses quiet warnings.</core_flaw><core_desire>Build a co-op slipway with Nora.</core_desire></brief>
  <brief><id>C3</id><name>Maren Solberg</name><corner_role>THE_COMFORTER</corner_role><role>Confidant</role><summary>Retired bookkeeper who keeps tea hot in the chandlery back room.</summary><shared_outlook>Believes keeping accounts private prevents gossip.</shared_outlook><why_they_are_tempting>Offers steady loyalty without intrusive questions.</why_they_are_tempting><the_hidden_trap>Her caution encourages Nora to seal off problems too long.</the_hidden_trap><core_flaw>Prefers quiet routines over hard confrontations.</core_flaw><core_desire>Keep the old waterfront steady.</core_desire></brief>
  <brief><id>C4</id><name>Garrett Vane</name><corner_role>THE_WARNING</corner_role><role>Rival</role><summary>Freight broker who treats every slipway as leverage.</summary><how_they_ended_up>Built a fleet alone and trusts nobody with his books.</how_they_ended_up><human_sympathy>Kept his family solvent through two harsh recessions.</human_sympathy><the_wake_up_call>Shows Nora how bleak total self-reliance becomes.</the_wake_up_call><core_flaw>Reads generosity as weakness.</core_flaw><core_desire>Consolidate the north pier berths.</core_desire></brief>
  <brief><id>C5</id><name>June Kowalski</name><corner_role>SUPPORTING</corner_role><role>Supporting</role><summary>Morning ferry cashier who trades harbor news over black coffee.</summary><core_flaw>Repeats rumors half a beat too fast.</core_flaw><core_desire>Keep the early commuter run on schedule.</core_desire></brief>
  <brief><id>C6</id><name>Otis Bell</name><corner_role>SUPPORTING</corner_role><role>Supporting</role><summary>Salvage crane operator at Berth 6 who rents out chain hoists.</summary><core_flaw>Stubborn about cash upfront.</core_flaw><core_desire>Pay off his diesel generator before spring.</core_desire></brief>
</character_briefs></response>`;

const SAMPLE_PASS_3 = `<response>
  <status_quo>At dawn along Oakhaven Harbor, Nora Hale planes wet cedar inside Hale Yard at Berth 4 while June Kowalski opens the Ferry Ticket Booth across the quay and Otis Bell warms his salvage crane beside Berth 6. Maren Solberg balances tea tins behind the Brass Chandlery counter, watching Tomas Reed haul coiled rope along the North Slipway. Beneath the steady rhythm of morning caulking, two unpaid timber invoices sit under Nora's blotter while Garrett Vane quietly surveys the north slips from his launch.</status_quo>
  <relationship_matrix>
    <relationship><source_id>C1</source_id><target_id>C2</target_id><dynamic_summary>Warm banter edged with stubborn pride.</dynamic_summary><hidden_tension>Nora wants Tomas's help without admitting she needs it.</hidden_tension><trust_level>6</trust_level></relationship>
    <relationship><source_id>C1</source_id><target_id>C3</target_id><dynamic_summary>Steady surrogate-aunt solidarity over morning tea.</dynamic_summary><hidden_tension>Maren's protectiveness keeps Nora from asking the guild for aid.</hidden_tension><trust_level>8</trust_level></relationship>
    <relationship><source_id>C1</source_id><target_id>C4</target_id><dynamic_summary>Tense commercial rivalry across the north berths.</dynamic_summary><hidden_tension>Nora dislikes recognizing her own guardedness in Vane.</hidden_tension><trust_level>3</trust_level></relationship>
    <relationship><source_id>C2</source_id><target_id>C1</target_id><dynamic_summary>Affectionate curiosity mixed with exasperation at her walls.</dynamic_summary><hidden_tension>Tomas thinks she doubts his reliability.</hidden_tension><trust_level>7</trust_level></relationship>
    <relationship><source_id>C1</source_id><target_id>C5</target_id><dynamic_summary>Brisk morning coffee trade and harbor updates.</dynamic_summary><hidden_tension>Nora hides her overdue timber bills from June's sharp ears.</hidden_tension><trust_level>6</trust_level></relationship>
    <relationship><source_id>C1</source_id><target_id>C6</target_id><dynamic_summary>No-nonsense equipment rental terms.</dynamic_summary><hidden_tension>Otis expects cash by Friday for the chain hoist.</hidden_tension><trust_level>5</trust_level></relationship>
  </relationship_matrix>
  <tracking_slots>weather, cash_reserve</tracking_slots>
  <initial_season>autumn</initial_season>
  <initial_places>Hale Yard at Berth 4; Ferry Ticket Booth; Brass Chandlery; North Slipway</initial_places>
</response>`;

function makeCtx(
    story: PipelineStory,
    callAI: ReturnType<typeof vi.fn>
): { ctx: PipelineRuntimeContext; loadingSteps: string[]; validations: string[] } {
    const loadingSteps: string[] = [];
    const validations: string[] = [];
    const ctx = {
        getStory: () => story,
        updateStoryById: async (_id: string, updater: (prev: PipelineStory) => PipelineStory) =>
            updater(story),
        setActivePipelineWork: () => {},
        setLoadingStep: (step: string) => loadingSteps.push(step),
        showToast: () => {},
        getSlopConfig: () => ({ enableNameBank: false }),
        getEmbeddingService: () => null,
        getVectorStore: () => null,
        logPipelineValidation: (stage: string) => validations.push(stage),
        logPipelineError: () => {},
        callAI
    } as unknown as PipelineRuntimeContext;
    return { ctx, loadingSteps, validations };
}

afterEach(() => {
    applyPromptOverrides({});
});

describe('3-round Tier 0.1 Conceptual Development pipeline', () => {
    it('shares byte-identical system prompt and CACHE_POINT prefix across all 3 passes and monotonic Pass 2 -> Pass 3 prefix', () => {
        const longPrimer = 'Oakhaven harbor operates on strict guild charters and tidal gates. '.repeat(30);
        const { frozenPrefix, isAudioDrama, lockedAuthors } = buildConceptFrozenPrefix({
            baselineStory: {
                id: 'story_cache_1',
                title: TITLE_CANARY,
                book_type: 'full_length',
                target_word_count: 85000,
                writing_mode: 'novel',
                form: bankStoryForm('eight_sequence'),
                style: {
                    pov: 'Third Person, Close',
                    tense: 'Past Tense',
                    authorial_triangulation: 'Elizabeth Strout and Louise Penny'
                }
            },
            conceptToUse: 'A boatwright uncovers altered customs stamps at her harbor yard.',
            authorNoteToUse: 'Keep it warm, tactile, and grounded in working-class harbor life.',
            loreTextToUse: '',
            primer: longPrimer,
            relevantLoreTexts: ['Guild Charter 4: Every slipway transfer requires two witnesses.']
        });

        expect(isAudioDrama).toBe(false);
        expect(frozenPrefix).not.toContain(TITLE_CANARY);

        const directionBlock = extractEstablishedDirectionBlock(SAMPLE_PASS_1, lockedAuthors);
        const ensembleBlock = extractEstablishedEnsembleBlock(SAMPLE_PASS_2);

        const p1 = buildConceptPass1Prompt(frozenPrefix, { isAudioDrama: false });
        const p2 = buildConceptPass2Prompt(frozenPrefix, directionBlock, {
            nameBankBlock: '<name_bank>\nCandidate names: Clara Hayes, Michael Bryant\n</name_bank>'
        });
        const p3 = buildConceptPass3Prompt(frozenPrefix, directionBlock, ensembleBlock, {
            slotCatalog: 'weather: clear | rain | storm'
        });

        expect(cacheOrderProblems(p1, CONCEPT_SECTION_TIERS)).toEqual([]);
        expect(cacheOrderProblems(p2, CONCEPT_SECTION_TIERS)).toEqual([]);
        expect(cacheOrderProblems(p3, CONCEPT_SECTION_TIERS)).toEqual([]);

        const s1 = takeCachePoint(p1);
        const s2 = takeCachePoint(p2);
        const s3 = takeCachePoint(p3);
        expect(s1.cacheSplitIndex).not.toBeNull();
        expect(s2.cacheSplitIndex).toBe(s1.cacheSplitIndex);
        expect(s3.cacheSplitIndex).toBe(s1.cacheSplitIndex);
        const splitAt = s1.cacheSplitIndex as number;
        expect(s2.prompt.slice(0, splitAt)).toBe(s1.prompt.slice(0, splitAt));
        expect(s3.prompt.slice(0, splitAt)).toBe(s1.prompt.slice(0, splitAt));

        const sharedP2P3 = commonPrefixLength(s2.prompt, s3.prompt);
        expect(sharedP2P3).toBeGreaterThanOrEqual(`${frozenPrefix}\n\n${directionBlock}\n\n`.length);

        expect(s1.prompt).not.toContain('<name_bank>');
        expect(s1.prompt).not.toContain('<available_tracking_slots>');
        expect(s2.prompt).toContain('<name_bank>');
        expect(s2.prompt).not.toContain('<available_tracking_slots>');
        expect(s2.prompt).not.toContain('<synthesized_authorial_persona>');
        expect(s3.prompt).not.toContain('<name_bank>');
        expect(s3.prompt).toContain('<available_tracking_slots>');
        expect(s3.prompt).toContain('<established_ensemble>');
    });

    it('keeps cacheOrderProblems clean even on minimal standalone stories with no optional blocks', () => {
        const { frozenPrefix } = buildConceptFrozenPrefix({
            baselineStory: { id: 'min_1', concept: 'Two bakers compete.' },
            conceptToUse: 'Two bakers compete.',
            authorNoteToUse: '',
            loreTextToUse: '',
            primer: null
        });
        const directionBlock = extractEstablishedDirectionBlock(SAMPLE_PASS_1);
        const ensembleBlock = extractEstablishedEnsembleBlock(SAMPLE_PASS_2);
        expect(cacheOrderProblems(buildConceptPass1Prompt(frozenPrefix), CONCEPT_SECTION_TIERS)).toEqual([]);
        expect(
            cacheOrderProblems(buildConceptPass2Prompt(frozenPrefix, directionBlock), CONCEPT_SECTION_TIERS)
        ).toEqual([]);
        expect(
            cacheOrderProblems(
                buildConceptPass3Prompt(frozenPrefix, directionBlock, ensembleBlock),
                CONCEPT_SECTION_TIERS
            )
        ).toEqual([]);
    });

    it('enforces lockedAuthors inside <established_story_direction> when Pass 1 drifts', () => {
        const drifted = `<response>
          <genre_classification><primary_engine>Noir</primary_engine></genre_classification>
          <tone_and_atmosphere><authorial_triangulation>Wrong Author</authorial_triangulation><sensory_directive>Sharp rain.</sensory_directive></tone_and_atmosphere>
          <heart_of_the_dilemma>Loyalty vs honesty.</heart_of_the_dilemma>
        </response>`;
        const block = extractEstablishedDirectionBlock(drifted, 'Raymond Chandler and Tana French');
        expect(block).toContain('<authorial_triangulation>Raymond Chandler and Tana French</authorial_triangulation>');
        expect(block).not.toContain('Wrong Author');
        expect(block).toContain('<sensory_directive>Sharp rain.</sensory_directive>');
    });

    it('runs 3 sequential passes, updates loading steps, merges losslessly, and feeds downstream parsers', async () => {
        const calls: Array<{ prompt: string; system: string; logName: string; role: string }> = [];
        const callAI = vi.fn(
            async (prompt: string, system: string, _isJson: boolean, logName: string, role: string) => {
                calls.push({ prompt, system, logName, role });
                if (logName.includes('1/3')) return SAMPLE_PASS_1;
                if (logName.includes('2/3')) return SAMPLE_PASS_2;
                return SAMPLE_PASS_3;
            }
        );
        const story: PipelineStory = {
            id: 'story_3r_1',
            title: TITLE_CANARY,
            book_type: 'full_length',
            target_word_count: 80000,
            writing_mode: 'novel'
        };
        const { ctx, loadingSteps } = makeCtx(story, callAI);

        const res = await runTier01ConceptCall({
            ctx,
            newStoryId: 'story_3r_1',
            baselineStory: story,
            titleToUse: TITLE_CANARY,
            conceptToUse: 'A boatwright uncovers altered customs stamps at her harbor yard.',
            authorNoteToUse: 'Warm working-class mystery.',
            loreTextToUse: ''
        });

        expect(calls.map((c) => c.logName)).toEqual([
            'Conceptual Development (1/3 - Voice & Premise)',
            'Conceptual Development (2/3 - Core Ensemble)',
            'Conceptual Development (3/3 - World & Ties)'
        ]);
        expect(calls.every((c) => c.system === PROMPTS.conceptualDevelopment)).toBe(true);
        expect(calls.every((c) => c.role === 'dev')).toBe(true);
        expect(loadingSteps).toEqual([
            'Setting the voice and premise',
            'Creating the cast',
            'Grounding the world and ties'
        ]);

        for (const c of calls) {
            expect(mapLogNameToStepId(c.logName)).toBe(1);
            expect(stepNameOf(c.logName)).toBe('Conceptual Development');
            expect(logCallName(c.logName)).toContain('of 3');
        }

        const parsed = parseConceptFoundation({
            ctx,
            conceptOutput: res.conceptOutput,
            conceptToUse: 'A boatwright uncovers altered customs stamps at her harbor yard.',
            seriesReturningCast: []
        });
        expect(parsed.authorialPersona).toContain('Crisp maritime novelist');
        expect(parsed.premisePillars).toContain('altered tonnage stamps');
        expect(parsed.heartOfTheDilemma).toContain('fierce independence');
        expect(parsed.statusQuo).toContain('Hale Yard at Berth 4');
        expect(parsed.startingCast.map((c) => c.name)).toEqual([
            'Nora Hale',
            'Tomas Reed',
            'Maren Solberg',
            'Garrett Vane',
            'June Kowalski',
            'Otis Bell'
        ]);

        const rels = parseConceptRelationships(res.conceptOutput, parsed.startingCast);
        expect(rels['Nora Hale->Maren Solberg']?.trust_level).toBe(8);
        expect(rels['Tomas Reed->Nora Hale']?.trust_level).toBe(7);

        const facts = readFirstFacts(res.conceptOutput);
        expect(facts.season).toBe('autumn');
        expect(facts.places).toEqual([
            'Hale Yard at Berth 4',
            'Ferry Ticket Booth',
            'Brass Chandlery',
            'North Slipway'
        ]);
        expect(facts.tracking_slots).toEqual(['weather', 'cash_reserve']);
    });

    it('prevents cross-pass tag clobbering during mergeConceptPassOutputs', () => {
        const noisyPass2 = `<response>
          <heart_of_the_dilemma>WRONG OVERWRITE FROM PASS 2</heart_of_the_dilemma>
          <status_quo>WRONG STATUS QUO FROM PASS 2</status_quo>
          <character_briefs><brief><id>C1</id><name>Nora Hale</name><role>Protagonist</role></brief></character_briefs>
        </response>`;
        const noisyPass3 = `<response>
          <character_briefs><brief><id>C1</id><name>WRONG CAST</name></brief></character_briefs>
          <status_quo>True status quo at Berth 4.</status_quo>
          <initial_season>winter</initial_season>
        </response>`;
        const merged = mergeConceptPassOutputs({
            direction: SAMPLE_PASS_1,
            ensemble: noisyPass2,
            worldAndWeb: noisyPass3
        });
        expect(merged).toContain('Protect fierce independence');
        expect(merged).not.toContain('WRONG OVERWRITE FROM PASS 2');
        expect(merged).not.toContain('WRONG STATUS QUO FROM PASS 2');
        expect(merged).toContain('Nora Hale');
        expect(merged).not.toContain('WRONG CAST');
        expect(merged).toContain('True status quo at Berth 4.');
        expect(merged).toContain('<initial_season>winter</initial_season>');
    });

    it('retries ONLY Pass 2 on sequel Series Lead mismatch without re-running Pass 1 or Pass 3', async () => {
        const logNames: string[] = [];
        let pass2Attempts = 0;
        const callAI = vi.fn(async (_prompt: string, _sys: string, _j: boolean, logName: string) => {
            logNames.push(logName);
            if (logName.includes('1/3')) return SAMPLE_PASS_1;
            if (logName.includes('2/3')) {
                pass2Attempts++;
                if (pass2Attempts === 1) {
                    return `<response><character_briefs>
                      <brief><id>C1</id><name>Stranger Person</name><corner_role>MAIN_CHARACTER</corner_role><role>Protagonist</role></brief>
                      <brief><id>C2</id><name>Tomas Reed</name><corner_role>THE_CHALLENGER</corner_role><role>Foil</role></brief>
                    </character_briefs></response>`;
                }
                return SAMPLE_PASS_2;
            }
            return SAMPLE_PASS_3;
        });

        const sequelStory: PipelineStory = {
            id: 'story_seq_2',
            title: 'Book Two',
            series: {
                id: 'series_harbor',
                title: 'Harbor Cycle',
                book_number: 2,
                previous_books: [{ book_number: 1, title: 'Book One', recap: 'Nora saved Berth 4.' }],
                returning_cast: [{ name: 'Nora Hale' }, { name: 'Tomas Reed' }]
            }
        };
        const { ctx, validations } = makeCtx(sequelStory, callAI);

        const res = await runTier01ConceptCall({
            ctx,
            newStoryId: 'story_seq_2',
            baselineStory: sequelStory,
            titleToUse: 'Book Two',
            conceptToUse: 'A winter storm tests the harbor co-op.',
            authorNoteToUse: '',
            loreTextToUse: ''
        });

        expect(logNames).toEqual([
            'Conceptual Development (1/3 - Voice & Premise)',
            'Conceptual Development (2/3 - Core Ensemble)',
            'Conceptual Development (2/3 - Series Lead Retry)',
            'Conceptual Development (3/3 - World & Ties)'
        ]);
        expect(validations).toContain('Series Lead Check');
        expect(stepNameOf('Conceptual Development (2/3 - Series Lead Retry)')).toBe('Conceptual Development');
        expect(res.conceptOutput).toContain('Nora Hale');
        expect(res.conceptOutput).not.toContain('Stranger Person');
    });

    it('recovers empty Pass 1, missing Pass 2 cast BEFORE Pass 3, and empty Pass 3 independently', async () => {
        const logNames: string[] = [];
        let p3PromptSeen = '';
        let p1Tries = 0;
        let p2Tries = 0;
        let p3Tries = 0;
        const callAI = vi.fn(async (prompt: string, _sys: string, _j: boolean, logName: string) => {
            logNames.push(logName);
            if (logName.includes('1/3')) {
                p1Tries++;
                return p1Tries === 1 ? 'Sure! Let me think about that.' : SAMPLE_PASS_1;
            }
            if (logName.includes('2/3')) {
                p2Tries++;
                return p2Tries === 1 ? '<response><character_briefs></character_briefs></response>' : SAMPLE_PASS_2;
            }
            p3Tries++;
            p3PromptSeen = prompt;
            return p3Tries === 1 ? '<response></response>' : SAMPLE_PASS_3;
        });

        const story: PipelineStory = { id: 'story_retry_1', title: 'Retry Test' };
        const { ctx } = makeCtx(story, callAI);

        const res = await runTier01ConceptCall({
            ctx,
            newStoryId: 'story_retry_1',
            baselineStory: story,
            titleToUse: 'Retry Test',
            conceptToUse: 'A boatwright faces winter repairs.',
            authorNoteToUse: '',
            loreTextToUse: ''
        });

        expect(logNames).toEqual([
            'Conceptual Development (1/3 - Voice & Premise)',
            'Conceptual Development (1/3 - Direction Retry)',
            'Conceptual Development (2/3 - Core Ensemble)',
            'Conceptual Development (2/3 - Cast Recovery)',
            'Conceptual Development (3/3 - World & Ties)',
            'Conceptual Development (3/3 - World Retry)'
        ]);
        expect(p3PromptSeen).toContain('<established_ensemble>');
        expect(p3PromptSeen).toContain('Nora Hale');
        expect(p3PromptSeen).toContain('June Kowalski');
        expect(res.conceptOutput).toContain('Hale Yard at Berth 4');
    });

    it('registers all 4 concept prompts as editable with safe tag validation and legacy override fallback', () => {
        const keys = listEditablePrompts({}).map((e) => e.key);
        expect(keys).toEqual(
            expect.arrayContaining([
                'conceptualDevelopment',
                'conceptDirectionTask',
                'conceptEnsembleTask',
                'conceptWorldAndWebTask'
            ])
        );
        expect(requiredTagsOf(PROMPTS.conceptualDevelopment)).toEqual([
            'core_mandate',
            'output_contract',
            'system_role'
        ]);
        expect(promptProblems(PROMPTS.conceptualDevelopment, 'You are a master novelist. ## Pillar 1')).toMatch(
            /Missing:/
        );

        expect(savePromptOverride({}, 'conceptDirectionTask', 'Just write genre.').ok).toBe(false);
        expect(savePromptOverride({}, 'conceptEnsembleTask', 'Just write characters.').ok).toBe(false);
        expect(savePromptOverride({}, 'conceptWorldAndWebTask', 'Just write world.').ok).toBe(false);

        const customDir = `${PROMPTS.conceptDirectionTask}\nKeep prose crisp.`;
        const saved = savePromptOverride({}, 'conceptDirectionTask', customDir);
        expect(saved.ok).toBe(true);
        if (saved.ok) {
            applyPromptOverrides(saved.overrides);
            expect(PROMPTS.conceptDirectionTask).toBe(customDir);
        }
    });
});
