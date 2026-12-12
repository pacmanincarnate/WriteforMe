import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createStoryEntityFromSetup,
    generateActsAndSequences,
    generateScenes,
    generateSequences,
    generateStoryArc,
    type CallAiFn,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import { bankStoryForm } from '@/config';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import {
    editableStoryForm,
    lockFormSequence,
    pinFormBeat,
    storySequenceCount
} from '@/domain/story';
import { storyStore, logStore } from '@/services/storage';

function makeStructureTestContext(
    initialStory: PipelineStory,
    callAiImpl: CallAiFn
): {
    ctx: PipelineRuntimeContext;
    getStorySnapshot: () => PipelineStory;
    toasts: Array<{ message: string; variant?: string }>;
} {
    let storyState: PipelineStory = { ...initialStory };
    let ragStatus = 'idle';
    let isRebuildingRag = false;
    let ragRev = 0;
    let feedbackLedger: Record<string, string[]> = {};
    const pendingSetupLore: Record<string, string> = {};
    const snapshotsById: Record<string, PipelineStory> = {};
    const skipRef = { current: null as string | null };
    const initMountRef = { current: true };
    const logHydratedRef = { current: false };
    const hydratedRef = { current: false };
    const toasts: Array<{ message: string; variant?: string }> = [];

    const ctx: PipelineRuntimeContext = {
        getStory: () => storyState,
        setStory: (updaterOrValue) => {
            storyState =
                typeof updaterOrValue === 'function'
                    ? updaterOrValue(storyState)
                    : updaterOrValue;
            return storyState;
        },
        getActiveStoryId: () => String(storyState.id || 'story_struct_test'),
        updateStoryById: async (_id, updaterOrPatch) => {
            storyState =
                typeof updaterOrPatch === 'function'
                    ? updaterOrPatch(storyState)
                    : { ...storyState, ...updaterOrPatch };
            return storyState;
        },
        refreshLibrary: vi.fn(async () => {}),
        getModelSettings: () => ({ apiProvider: 'gemini' }),
        getEffectiveModelConfig: () => ({
            provider: 'gemini',
            model: 'gemini-2.0-flash',
            isFallback: false
        }),
        getApiProvider: () => 'gemini',
        getEnableReview: () => true,
        getEnableNarrativeLenses: () => true,
        getSlopConfig: () => ({ ...DEFAULT_SLOP_CONFIG, enableSlopAudit: false }),
        getBannedPhrases: () => [],
        getFeedbackLedger: () => feedbackLedger,
        setFeedbackLedger: (updater) => {
            feedbackLedger =
                typeof updater === 'function' ? updater(feedbackLedger) : updater;
        },
        setFailedReviewCritiques: vi.fn(),
        setInterventionState: vi.fn(),
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        setActivePipelineWork: vi.fn(),
        setWorldPrimer: (primer) => {
            storyState = { ...storyState, world_primer: primer };
        },
        setRagStatus: (s) => {
            ragStatus = s;
        },
        getRagStatus: () => ragStatus,
        setIsRebuildingRag: (b) => {
            isRebuildingRag = b;
        },
        getIsRebuildingRag: () => isRebuildingRag,
        setView: vi.fn(),
        setSelectedAct: vi.fn(),
        setSelectedSequence: vi.fn(),
        setSelectedScene: vi.fn(),
        setActiveActTab: vi.fn(),
        setActiveStoryId: vi.fn(),
        setPromptLog: vi.fn(),
        getSelectedSequence: () => 0,
        getPendingSetupLoreMap: () => pendingSetupLore,
        getStorySnapshotsByIdMap: () => snapshotsById,
        getSkipNextIdbHydrationIdRef: () => skipRef,
        getIsInitialMountRef: () => initMountRef,
        getIsLogHydratedRef: () => logHydratedRef,
        getHasHydratedStoryRef: () => hydratedRef,
        getSetupDraft: () => ({
            inputConcept: 'A cartographer maps a sinking coastal prison.',
            inputTitle: 'Salt & Compass',
            inputWritingMode: 'novel',
            inputBookType: 'popular'
        }),
        clearSetupDraft: vi.fn(),
        isAutopilotProtectedView: () => false,
        showToast: (message, variant) => {
            toasts.push({ message, variant });
        },
        logPipelineValidation: vi.fn(),
        logPipelineError: vi.fn(),
        getVectorStore: () => null,
        getGraphManager: () => null,
        getEmbeddingService: () => null,
        getRagIndexRevision: () => ragRev,
        bumpRagIndexRevision: () => {
            ragRev += 1;
            return ragRev;
        },
        getLoreImportVersion: () => 0,
        retrieveContext: async () => [],
        callAI: callAiImpl
    };

    return {
        ctx,
        getStorySnapshot: () => storyState,
        toasts
    };
}

const VALID_ARC_XML = `<response>
  <global_arc>
    <core_thematic_argument>Precision cannot substitute for mercy when institutions break.</core_thematic_argument>
    <starting_value_state>Measures every human risk as geometry.</starting_value_state>
    <ending_value_state>Surrenders his clean ledger to save the floodgate crew.</ending_value_state>
    <inciting_incident>The sea wall fractures beneath Tier Three cellblocks.</inciting_incident>
    <major_surprises_and_twists>1. The warden funded the sabotage. 2. The escape tunnel leads upward into the lighthouse.</major_surprises_and_twists>
  </global_arc>
  <narrative_threads>
    <thread><thread_id>T1</thread_id><name>Wall Collapse</name><description>Race to evacuate before spring tide.</description></thread>
    <thread><thread_id>T2</thread_id><name>Sisterhood Bond</name><description>Repairing estrangement with Nadia.</description></thread>
    <thread><thread_id>T3</thread_id><name>Ledger vs Mercy</name><description>Internal shift from detachment to sacrifice.</description></thread>
  </narrative_threads>
  <character_arcs>
    <arc><char_id>Hannah Mercer</char_id><corner_role>MAIN_CHARACTER</corner_role><lie_believed>Emotion clouds judgment.</lie_believed><truth_needed>Solidarity survives chaos.</truth_needed><arc_catalyst>Sealing Gate Four.</arc_catalyst><arc_description>Moves from clinical distance to shared risk.</arc_description></arc>
  </character_arcs>
</response>`;

function makeActMandate(num: number): string {
    return `- **THEMATIC & STRUCTURAL FUNCTION:** Act ${num} establishes clear structural confrontation and explores core thematic tension with sustained momentum.
- **DRAMATIC ARC & PACING CURVES:** Act ${num} escalates rising conflict cleanly across its assigned narrative sequences.
- **THREAD PROGRESSION & CONVERGENCE:** Threads T1, T2, and T3 interweave directly through irreversible physical choices.
- **CHARACTER & PSYCHOLOGICAL JOURNEY:** Hannah Mercer tests her core lie against real relational cost.
- **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Preserve spatial continuity and tight causal stakes.`;
}

function makeRichActXml(num: number): string {
    return `<act>
      <number>${num}</number>
      <title>Act ${num}</title>
      <act_mandate>${makeActMandate(num)}</act_mandate>
      <opposition_and_counterpressure>Warden seals the lower sluice gates off-screen.</opposition_and_counterpressure>
      <world_building_developments>Tier Three floodgates and harbor chain rules.</world_building_developments>
      <knots>
        <knot><threads_involved>T1, T2</threads_involved><collision>Wall breach forces evacuation through Nadia's wing.</collision><irreversible_cost>Floodgate key lost.</irreversible_cost></knot>
        <knot><threads_involved>T2, T3</threads_involved><collision>Nadia confronts Hannah's ledger.</collision><irreversible_cost>Official cover collapses.</irreversible_cost></knot>
      </knots>
      <setups_and_payoffs>
        <plant><target_id>T1</target_id><detail>Cracked pressure gauge on Gate Four.</detail></plant>
      </setups_and_payoffs>
      <relationship_shifts>
        <shift><source_id>Hannah Mercer</source_id><target_id>Nadia Mercer</target_id><target_dynamic>Guarded allies in Act ${num}</target_dynamic><catalyst>Gate Four seal</catalyst></shift>
      </relationship_shifts>
      <act_end_handoff>
        <point_of_no_return>Hannah opens the sea wall.</point_of_no_return>
        <thread_positions>
          <thread_position><thread_id>T1</thread_id><state>Escalating</state></thread_position>
          <thread_position><thread_id>T2</thread_id><state>Tested</state></thread_position>
          <thread_position><thread_id>T3</thread_id><state>Shifting</state></thread_position>
        </thread_positions>
      </act_end_handoff>
    </act>`;
}

const VALID_ACTS_XML = `<response>
  <acts>
    ${makeRichActXml(1)}
    ${makeRichActXml(2)}
    ${makeRichActXml(3)}
  </acts>
</response>`;

const EIGHT_SEQUENCES_XML = `<response><sequences>${Array.from({ length: 8 }, (_, idx) => {
    const n = idx + 1;
    const act = n <= 2 ? 1 : n <= 6 ? 2 : 3;
    return `<sequence>
      <number>${n}</number>
      <parent_act>${act}</parent_act>
      <title>Sequence ${n}</title>
      <sequence_function>Function ${n}</sequence_function>
      <dramatic_question>Can Hannah hold Section ${n}?</dramatic_question>
      <starting_state>Hannah enters Lock ${n}.</starting_state>
      <canonical_locations><location>Tier Three Lock ${n}</location></canonical_locations>
      <description>Sequence ${n} sharpens the wager under rising water as T1, T2, and T3 collide at the floodgate valve, forcing Hannah to risk her spotless record.</description>
      <sequence_objective>Secure bulkhead ${n}.</sequence_objective>
      <thread_storylines>
        <thread_storyline>
          <thread_id>T1</thread_id>
          <storyline_advancement>Bulkhead ${n} strains under rising water.</storyline_advancement>
          <weaving_interaction>Pressures T2 as Nadia demands the truth.</weaving_interaction>
        </thread_storyline>
      </thread_storylines>
      <opposition_move>Warden tightens the lower sluice gates off-stage.</opposition_move>
      <characters_in_focus><character>Hannah Mercer</character></characters_in_focus>
      <sequence_climax>Valve ${n} jams halfway down.</sequence_climax>
      <ending_hook>Water spills toward Lock ${n + 1}.</ending_hook>
      <next_sequence_boundary_guard>Reserve Lock ${n + 1} confrontation for the next sequence.</next_sequence_boundary_guard>
    </sequence>`;
}).join('\n')}</sequences></response>`;

describe('pipeline story structure orchestrators (Phase 6B)', () => {
    beforeEach(() => {
        vi.spyOn(storyStore, 'loadStory').mockResolvedValue(null);
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(storyStore, 'deleteStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
    });

    it('createStoryEntityFromSetup creates and persists a structured story template', async () => {
        const callAI = vi.fn(async () => '');
        const { ctx, getStorySnapshot } = makeStructureTestContext({ id: 'story_default' }, callAI);

        const res = await createStoryEntityFromSetup(ctx);
        expect(res).not.toBeNull();
        expect(res?.story.title).toBe('Salt & Compass');
        expect(res?.story.concept).toContain('sinking coastal prison');
        expect(getStorySnapshot().id).toBe(res?.storyId);
        expect(storyStore.saveStory).toHaveBeenCalled();
    });

    it('createStoryEntityFromSetup makes a serial a series with a serial layer, and leaves other stories without one', async () => {
        const plain = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        const solo = await createStoryEntityFromSetup(plain.ctx);
        expect(solo?.story.series).toBeUndefined();
        expect(solo?.story.serial).toBeUndefined();

        const { ctx } = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        const draft = ctx.getSetupDraft?.() || {};
        ctx.getSetupDraft = () => ({ ...draft, inputSerial: true, inputSerialRotation: 'ensemble' });
        const res = await createStoryEntityFromSetup(ctx);
        expect(res?.story.series).toMatchObject({ book_number: 1 });
        expect(res?.story.open_threads).toEqual([]);
        expect(res?.story.serial).toMatchObject({ arc_first_episode: 1, policy: { cast: { rotation: 'ensemble' }, episodesPerSequence: 2 } });
    });

    it('createStoryEntityFromSetup gives the story its own copy of the picked form, and none for the default', async () => {
        const plain = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        expect((await createStoryEntityFromSetup(plain.ctx))?.story.form).toBeUndefined();

        const { ctx } = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        const draft = ctx.getSetupDraft?.() || {};
        ctx.getSetupDraft = () => ({ ...draft, inputStoryForm: 'heros_journey' });
        const res = await createStoryEntityFromSetup(ctx);
        expect(storySequenceCount(res?.story)).toBe(12);
        expect(res?.story.form).toEqual(bankStoryForm('heros_journey'));
        expect(res?.story.form).not.toBe(bankStoryForm('heros_journey'));

        ctx.getSetupDraft = () => ({ ...draft, inputStoryForm: 'eight_sequence' });
        expect((await createStoryEntityFromSetup(ctx))?.story.form).toBeUndefined();
    });

    it('generateStoryArc updates active story arc fields when review passes', async () => {
        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Solid.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) {
                return '<extracted_lore>NONE</extracted_lore>';
            }
            return VALID_ARC_XML;
        });
        const { ctx, getStorySnapshot } = makeStructureTestContext(
            {
                id: 'story_arc_1',
                concept: 'A cartographer maps a sinking prison.',
                status_quo: 'High tides threaten Tier Three.',
                cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
                lore: []
            },
            callAI
        );

        await generateStoryArc(ctx, null, true);
        const snap = getStorySnapshot();
        expect(snap.core_thematic_argument).toContain('Precision cannot substitute for mercy');
        expect((snap.threads as Array<{ id: string }>).length).toBe(3);
    });

    it('generateActsAndSequences & generateSequences weave 3 acts and 8 sequences', async () => {
        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Passes all checks.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) {
                return '<extracted_lore>NONE</extracted_lore>';
            }
            if (String(logName).includes('Act Agent')) {
                return VALID_ACTS_XML;
            }
            return EIGHT_SEQUENCES_XML;
        });

        const initial: PipelineStory = {
            id: 'story_seq_1',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [
                { id: 'T1', name: 'A-Story', description: 'Wall' },
                { id: 'T2', name: 'B-Story', description: 'Bond' },
                { id: 'T3', name: 'C-Story', description: 'Mercy' }
            ],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);

        await generateActsAndSequences(ctx, initial, true);
        expect((getStorySnapshot().acts as unknown[]).length).toBe(3);
        expect((getStorySnapshot().sequences as unknown[]).length).toBe(8);

        await generateSequences(ctx, getStorySnapshot(), true);
        expect((getStorySnapshot().sequences as unknown[]).length).toBe(8);
    });

    it('shares identical Stages 1-4 context between Act Agent and Act Reviewer while keeping live story.relationships untouched', async () => {
        let actGenPrompt = '';
        let actRevPrompt = '';
        const callAI = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).startsWith('Act Agent (Attempt')) {
                actGenPrompt = prompt;
                return VALID_ACTS_XML;
            }
            if (String(logName).startsWith('Act Agent Reviewer')) {
                actRevPrompt = prompt;
                return '<response><critique_analysis>Passes.</critique_analysis><status>PASS</status></response>';
            }
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Passes.</critique_analysis><status>PASS</status></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            return EIGHT_SEQUENCES_XML;
        });

        const initial: PipelineStory = {
            id: 'story_rel_preserve',
            concept: 'Sinking coastal prison.',
            heart_of_the_dilemma: 'Order vs. Mercy.',
            status_quo: 'Baseline.',
            author_note: 'Keep the tide timetable exact.',
            world_primer: 'Grayling Reef Prison.',
            target_word_count: 80000,
            cast: [
                { id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' },
                { id: 'C2', name: 'Nadia Mercer', role: 'Sister' }
            ],
            relationships: {
                'Hannah Mercer->Nadia Mercer': {
                    current: 'OPENING_ESTRANGED_SILENCE',
                    hidden_tension: 'Unspoken dockyard fire',
                    trust_level: 2,
                    history: []
                }
            },
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'Sabotage Fund',
                    truth: 'Warden signed the demolition order.',
                    status: 'hidden',
                    reveal_anchor: { act_number: 3, sequence_number: 7 }
                }
            ],
            threads: [
                { id: 'T1', name: 'A-Story', description: 'Wall' },
                { id: 'T2', name: 'B-Story', description: 'Bond' },
                { id: 'T3', name: 'C-Story', description: 'Mercy' }
            ],
            lore: [{ topic: 'Status Quo Setting', detail: 'Baseline.' }]
        };

        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);
        await generateActsAndSequences(ctx, initial, true);

        const genPrefix = actGenPrompt.split('<output_format_description>')[0];
        const revPrefix = actRevPrompt.split('<output_format_description>')[0];
        expect(genPrefix).toBe(revPrefix);
        expect(actGenPrompt).toContain('<secret_vault>');
        expect(actGenPrompt).toContain('<character_relationships>');
        expect(actGenPrompt).toContain('<heart_of_the_dilemma>');
        expect(actGenPrompt).toContain('<author_direction>');
        expect(actGenPrompt.indexOf('<author_direction>')).toBeLessThan(
            actGenPrompt.indexOf('<output_format_description>')
        );

        const snap = getStorySnapshot();
        const rel = (snap.relationships as Record<string, { current: string; history: unknown[] }>)[
            'Hannah Mercer->Nadia Mercer'
        ];
        expect(rel.current).toBe('OPENING_ESTRANGED_SILENCE');
        expect(rel.history).toEqual([]);
        const acts = snap.acts as Array<{ relationship_shifts?: Array<{ target_dynamic: string }> }>;
        expect(acts[0].relationship_shifts?.[0]?.target_dynamic).toBe('Guarded allies in Act 1');
    });

    it('generateActsAndSequences picks a form first for a story that left it to the outline', async () => {
        const order: string[] = [];
        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            order.push(String(logName));
            if (String(logName).includes('Story Form Chooser')) {
                return '<response><form_id>three_act</form_id><reason>A plain rise and fall.</reason></response>';
            }
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Passes.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            if (String(logName).includes('Act Agent')) return VALID_ACTS_XML;
            return EIGHT_SEQUENCES_XML.replace(/<number>3<\/number>\s*<parent_act>2<\/parent_act>/, '<number>3</number>\n      <parent_act>1</parent_act>');
        });
        const initial: PipelineStory = {
            id: 'story_auto_form',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            form_choice: 'auto',
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'A-Story', description: 'Wall' }],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);
        await generateActsAndSequences(ctx, initial, true);

        expect(order[0]).toBe('Story Form Chooser');
        const snap = getStorySnapshot();
        expect(snap.form).toMatchObject({ id: 'three_act', chosen_by: 'model', reason: 'A plain rise and fall.' });
        // The planners were given the picked form, not the default one.
        const actPrompt = String(callAI.mock.calls.find((call) => String(call[3]).includes('Act Agent'))?.[0]);
        expect(actPrompt).toContain('<story_form name="Three-Act Structure"');
        expect((snap.sequences as unknown[]).length).toBe(8);
    });

    it('generateSequences plans a long form one act per call, each call shown what came before', async () => {
        // Three acts of four sequences: more than one reply is asked to hold.
        const form = {
            id: 'custom',
            name: 'Twelve',
            version: 1 as const,
            chosen_by: 'writer' as const,
            acts: [1, 2, 3].map((act) => ({
                number: act,
                title: `Part ${act}`,
                function: `Part ${act} function`,
                sequences: [1, 2, 3, 4].map((n) => ({
                    number: (act - 1) * 4 + n,
                    title: `Beat ${(act - 1) * 4 + n}`,
                    function: `Beat ${(act - 1) * 4 + n}`,
                    weight: 1 / 12
                }))
            }))
        };
        const sequenceXml = (n: number) => `<sequence><number>${n}</number><parent_act>${Math.ceil(n / 4)}</parent_act><title>Woven ${n}</title><sequence_function>Beat ${n}</sequence_function><dramatic_question>Question ${n}?</dramatic_question><starting_state>Start ${n}.</starting_state><canonical_locations><location>Sector ${n}</location></canonical_locations><description>Sequence ${n} advances the coastal prison confrontation under rising tides and tests Hannah's resolve across active threads.</description><sequence_objective>Objective ${n}.</sequence_objective><thread_storylines><thread_storyline><thread_id>T1</thread_id><storyline_advancement>Thread ${n} advances.</storyline_advancement><weaving_interaction>Tightens pressure on adjacent stakes.</weaving_interaction></thread_storyline></thread_storylines><opposition_move>Warden adapts patrol routes off-stage.</opposition_move><characters_in_focus><character>Hannah Mercer</character></characters_in_focus><sequence_climax>Climax ${n}.</sequence_climax><ending_hook>Hook out of ${n}.</ending_hook><next_sequence_boundary_guard>Guard ${n}.</next_sequence_boundary_guard></sequence>`;
        const plannerPrompts: string[] = [];
        const reviewerPrompts: string[] = [];
        const callAI = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                reviewerPrompts.push(String(prompt));
                return '<response><critique_analysis>Fine.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            plannerPrompts.push(String(prompt));
            const first = plannerPrompts.length * 4 - 3;
            return `<response><sequences>${[0, 1, 2, 3].map((i) => sequenceXml(first + i)).join('')}</sequences></response>`;
        });
        const initial: PipelineStory = {
            id: 'story_seq_long',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            form,
            acts: [1, 2, 3].map((n) => ({ number: n, title: `Act ${n}`, act_mandate: 'Mandate.' })),
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'A-Story', description: 'Wall' }],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);

        await generateSequences(ctx, initial, true);

        const sequences = getStorySnapshot().sequences as Array<{ number: number; title: string }>;
        expect(sequences.map((seq) => seq.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
        expect(sequences.map((seq) => seq.title)).toEqual(
            sequences.map((seq) => `Woven ${seq.number}`)
        );
        expect(plannerPrompts.length).toBe(3);
        expect(plannerPrompts[0]).toContain('This reply holds Sequences 1 to 4 ONLY');
        expect(plannerPrompts[0]).not.toContain('<sequences_already_planned>');
        expect(plannerPrompts[1]).toContain('This reply holds Sequences 5 to 8 ONLY');
        expect(plannerPrompts[1]).toContain('<ending_hook>Hook out of 4.</ending_hook>');
        expect(plannerPrompts[2]).toContain('<ending_hook>Hook out of 8.</ending_hook>');
        expect(plannerPrompts[2]).toContain('<number>9</number>');
        // The critic is told the rest of the story is absent on purpose.
        expect(reviewerPrompts[1]).toContain('Only Sequences 5 to 8 are under review here');
        expect(reviewerPrompts[1]).not.toContain('Auto-synthesized');
    });

    it('generateSequences keeps a locked sequence as planned and tells the planner to work around it', async () => {
        const prompts: string[] = [];
        const callAI = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Fine.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            prompts.push(String(prompt));
            return EIGHT_SEQUENCES_XML;
        });
        const form = pinFormBeat(lockFormSequence(editableStoryForm({}), 3, true), 6, 'Hannah opens the floodgate herself.');
        const initial: PipelineStory = {
            id: 'story_locked',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            form,
            acts: [1, 2, 3].map((n) => ({ number: n, title: `Act ${n}`, act_mandate: 'Mandate.' })),
            sequences: [
                { number: 3, parent_act: 2, title: 'The Kept One', description: 'The plan the author locked.', ending_hook: 'Kept hook.' },
                { number: 4, parent_act: 2, title: 'Old Four', description: 'Not locked.' }
            ],
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'A-Story', description: 'Wall' }],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);
        await generateSequences(ctx, initial, true);

        const sequences = getStorySnapshot().sequences as Array<Record<string, unknown>>;
        expect(sequences.length).toBe(8);
        expect(sequences[2]).toMatchObject({ number: 3, title: 'The Kept One', description: 'The plan the author locked.' });
        expect(sequences[3].title).not.toBe('Old Four');
        expect(prompts[0]).toContain('<sequences_locked_by_author>');
        expect(prompts[0]).toContain('The plan the author locked.');
        expect(prompts[0]).toContain('<fixed_by_author>Hannah opens the floodgate herself.</fixed_by_author>');
        expect(prompts[0]).toContain('<author_fixed_points>Sequence 6 carries <fixed_by_author>');
    });

    it('generateScenes parses scene blueprints and persists length plan', async () => {
        const scenesXml = `<response><scenes>\n${Array.from({ length: 4 }, (_, i) => `<scene>
  <scene_id>1.${i + 1}</scene_id>
  <title>Floodgate Inspection ${i + 1}</title>
  <scene_style>DRAMATIC_DIALOGUE</scene_style>
  <pov_character>Hannah Mercer</pov_character>
  <setting>Lower Lockhouse</setting>
  <characters_present>Hannah Mercer</characters_present>
  <staging_and_atmosphere>Damp limestone walls and rusting sluice gears in the lower lockhouse.</staging_and_atmosphere>
  <goal>Measure seepage rate</goal>
  <scene_events>Hannah inspects the warped rivets in section ${i + 1}, marks the water line in chalk, and records the rising pressure before the tide turns.</scene_events>
  <turning_point>A rivet shears loose under her wrench.</turning_point>
  <stakes_shift>Confidence -> Alarm</stakes_shift>
  <exit_hook>Alarm bell rings below deck.</exit_hook>
</scene>`).join('\n')}\n</scenes></response>`;

        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            return scenesXml;
        });

        const { ctx, getStorySnapshot } = makeStructureTestContext(
            {
                id: 'story_scenes_1',
                concept: 'Sinking coastal prison.',
                target_word_count: 60000,
                cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
                sequences: [
                    { number: 1, parent_act: 1, title: 'Inspection', description: 'Check walls' },
                    { number: 2, parent_act: 1, title: 'Breach', description: 'Wall cracks' }
                ],
                scenes: {},
                lore: []
            },
            callAI
        );

        await generateScenes(ctx, 0, null, true, false);
        const scenesMap = getStorySnapshot().scenes as Record<string, unknown[]>;
        expect(scenesMap['0'].length).toBeGreaterThanOrEqual(4);
    });
});
