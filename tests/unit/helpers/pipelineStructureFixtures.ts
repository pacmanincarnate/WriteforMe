import { vi } from 'vitest';
import {
    type CallAiFn,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';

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

export {
    makeStructureTestContext,
    makeActMandate,
    makeRichActXml,
    VALID_ARC_XML,
    VALID_ACTS_XML,
    EIGHT_SEQUENCES_XML
};
