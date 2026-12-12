import { vi } from 'vitest';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import {
    type CallAiFn,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import type { Story } from '@/types';

function makeRuntimeContext(
    initialStory: PipelineStory,
    callAiImpl: CallAiFn
): PipelineRuntimeContext {
    let storyState: PipelineStory = { ...initialStory };
    let ragStatus = 'idle';
    let isRebuildingRag = false;
    let ragRev = 0;
    let feedbackLedger: Record<string, string[]> = {};

    return {
        getStory: () => storyState,
        setStory: (updaterOrValue) => {
            storyState =
                typeof updaterOrValue === 'function'
                    ? updaterOrValue(storyState)
                    : updaterOrValue;
            return storyState;
        },
        getActiveStoryId: () => String(storyState.id || 'story_field_util'),
        updateStoryById: async (_id, updaterOrPatch) => {
            storyState =
                typeof updaterOrPatch === 'function'
                    ? updaterOrPatch(storyState)
                    : { ...storyState, ...updaterOrPatch };
            return storyState;
        },
        getModelSettings: () => ({ apiProvider: 'gemini' }),
        getEffectiveModelConfig: () => ({
            provider: 'gemini',
            model: 'gemini-2.0-flash',
            isFallback: false
        }),
        getApiProvider: () => 'gemini',
        getEnableReview: () => false,
        getEnableNarrativeLenses: () => false,
        getSlopConfig: () => DEFAULT_SLOP_CONFIG,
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
        showToast: vi.fn(),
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
}

function makeTestStory(): Story & PipelineStory {
    const story: Story & PipelineStory = {
        id: 'story_field_util',
        title: 'Harbor Ledger',
        concept: 'A harbor clerk uncovers a rigged salvage auction.',
        heart_of_the_dilemma: 'Loyalty to a mentor vs. exposing the rigged ledger.',
        status_quo: 'Fog settles over Pier Four.',
        world_primer: 'Pier Four is governed by the Tidewater Guild.',
        style: {
            genre: 'Literary Mystery',
            mood: 'Salt-damp and taut'
        },
        cast: [
            {
                id: 'c_mara',
                name: 'Mara Vance',
                role: 'Protagonist',
                corner_role: 'ANCHOR',
                core_flaw: 'Hoards every receipt before trusting anyone',
                core_desire: 'Keep the family chandlery solvent',
                vocal_cadence: 'Measured and clipped',
                why_it_makes_sense: 'Growing up broke taught her paper is safer than promises',
                what_it_costs_them: 'She pushes away anyone who offers help',
                way_of_living: 'Checks every manifest twice before dawn',
                why_it_is_appealing: 'Being self-reliant means nobody can pull the rug out',
                shared_outlook: 'Everyone on the pier is protecting a margin',
                why_they_are_tempting: 'Joining the guild pool promises effortless stability',
                the_hidden_trap: 'Isolation turns into complicity when silence buys peace',
                how_they_ended_up: 'Alone in a cold office with a stack of unpaid invoices',
                human_sympathy: 'She still leaves warm tea on the dock bench for the night watchman',
                the_wake_up_call: 'Watching an innocent deckhand take the fall for her silence',
                details: {
                    history: 'SENTINEL_HISTORY_MARA_SWORE_AT_FATHERS_GRAVE',
                    deep_profile: 'Prefers numbers to apologies.'
                }
            },
            {
                id: 'c_tobias',
                name: 'Tobias Wren',
                role: 'Deuteragonist',
                corner_role: 'CHALLENGER',
                core_flaw: 'Deflects guilt with charm',
                core_desire: 'Buy his way clear of the guild debt',
                vocal_cadence: 'Warm and unhurried',
                human_sympathy: 'Quietly pays his sister’s clinic bills out of his own cut'
            }
        ],
        character_arcs: [
            {
                char_id: 'c_mara',
                description: 'Learns that keeping quiet protects the wrong people.',
                lie_believed: 'If the books balance, nobody gets hurt.',
                truth_needed: 'TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS',
                arc_catalyst: 'Finding the forged salvage stamp on her father’s old crate.',
                web_pressure: 'Tobias tempts her to sign off on the clean manifest.'
            },
            {
                char_id: 'c_tobias',
                description: 'Stops hiding behind charm when the debt comes due.',
                lie_believed: 'A smooth joke can delay any reckoning.',
                truth_needed: 'TRUTH_NEEDED_TOBIAS_OWN_THE_DEBT',
                arc_catalyst: 'The guild inspector impounds his sister’s ferry pass.',
                web_pressure: 'Forces Mara to choose between loyalty and proof.'
            }
        ],
        acts: [
            { number: 1, title: 'Act I', act_mandate: 'Establish Pier Four.' },
            { number: 2, title: 'Act II', act_mandate: 'Escalate the audit.' },
            { number: 3, title: 'Act III', act_mandate: 'Reckoning at the guild hall.' }
        ],
        sequences: Array.from({ length: 8 }, (_, idx) => ({
            number: idx + 1,
            parent_act: idx < 2 ? 1 : idx < 6 ? 2 : 3,
            title: `Sequence ${idx + 1}`,
            description: `Events of sequence ${idx + 1}.`,
            cast_names: ['Mara Vance', 'Tobias Wren']
        })),
        scenes: {
            '0': [
                {
                    scene_id: '1.1',
                    title: 'Morning Manifest',
                    pov_character: 'Mara Vance',
                    setting: 'Pier Four Office',
                    characters_present: ['Mara Vance', 'Tobias Wren'],
                    scene_events: 'Mara checks the morning manifest.',
                    goal: 'Verify cargo weights',
                    value_shift: 'Order -> Unease'
                }
            ]
        },
        relationships: {
            'Mara Vance->Tobias Wren': {
                current: 'Wary partnership',
                hidden_tension: 'Unpaid harbor bond'
            }
        },
        secret_vault: [
            {
                id: 'sec_rigged_auction',
                title: 'Rigged Salvage',
                truth: 'Tobias altered the harbor ballast ledger to sink the rival barge.',
                status: 'active',
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                cover_story: {
                    character_masks: {}
                }
            }
        ]
    };
    return story;
}

export { makeRuntimeContext, makeTestStory };
