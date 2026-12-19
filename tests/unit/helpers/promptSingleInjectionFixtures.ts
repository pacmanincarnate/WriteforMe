import { vi } from 'vitest';
import { ensureEpistemicGraph } from '@/domain/continuity';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import type { Story } from '@/types';
import {
    type CallAiFn,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';

function countOccurrences(haystack: string, needle: string): number {
    if (!needle) return 0;
    return haystack.split(needle).length - 1;
}

function makeFixtureStory(): Story & PipelineStory {
    const story: Story & PipelineStory = {
        id: 'story_full_home_dedup',
        title: 'Full Home',
        concept: 'Two estranged siblings sort their late mother’s coastal house before auction.',
        heart_of_the_dilemma: 'Protecting family myths vs. admitting the house was mortgaged to cover old debts.',
        status_quo: 'Rain lashes the cedar porch at Grayling Point.',
        world_primer: 'Grayling Point sits on a tidal spit where winter storms cut the causeway.',
        story_so_far: 'Sequence 1: Nora arrived first and found the kitchen floorboards pried up.',
        style: {
            genre: 'Literary Family Drama',
            mood: 'Salt-damp and restrained'
        },
        cast: [
            {
                id: 'char_nora',
                name: 'Nora Halstead',
                role: 'Protagonist',
                corner_role: 'ANCHOR',
                core_flaw: 'FLAW_NORA_HOARDS_RECEIPTS',
                core_desire: 'DESIRE_NORA_SAVE_HOMESTEAD',
                vocal_cadence: 'CADENCE_NORA_CLIPPED_ACCOUNTANT',
                details: {
                    deep_profile: 'INTERVIEW_NORA_I_COUNT_EVERY_NAIL_TWICE_BEFORE_SLEEP'
                }
            },
            {
                id: 'char_caleb',
                name: 'Caleb Halstead',
                role: 'Co-Lead',
                corner_role: 'CATALYST',
                core_flaw: 'FLAW_CALEB_JOKES_PAST_GRIEF',
                core_desire: 'DESIRE_CALEB_SELL_AND_LEAVE',
                vocal_cadence: 'CADENCE_CALEB_WARM_DEFLECTING_DRAWL',
                details: {
                    deep_profile: 'INTERVIEW_CALEB_IF_YOU_LAUGH_FIRST_NOBODY_ASKS_ABOUT_THE_FIRE'
                }
            },
            {
                id: 'char_mira',
                name: 'Mira Solis',
                role: 'Supporting',
                corner_role: 'MIRROR',
                core_flaw: 'FLAW_MIRA_AVOIDS_CONFLICT',
                core_desire: 'DESIRE_MIRA_RECOVER_LETTERS',
                vocal_cadence: 'CADENCE_MIRA_SOFT_DELIBERATE',
                details: {
                    deep_profile: 'INTERVIEW_MIRA_THE_ATTIC_BOXES_WERE_NEVER_HERS'
                }
            }
        ],
        character_arcs: [
            {
                char_id: 'char_nora',
                corner_role: 'ANCHOR',
                description: 'Nora learns the house cannot be saved by bookkeeping.',
                lie_believed: 'Orderly ledgers prevent loss.',
                truth_needed: 'Grief cannot be balanced like a column.'
            },
            {
                char_id: 'char_caleb',
                corner_role: 'CATALYST',
                description: 'Caleb stops fleeing when Nora finally asks for help.',
                lie_believed: 'Distance keeps everyone safe.',
                truth_needed: 'Staying hurts less than vanishing.'
            }
        ],
        relationships: {
            'Nora Halstead->Caleb Halstead': {
                current: 'REL_DYNAMIC_NORA_CALEB_GUARDED_TRUCE',
                hidden_tension: 'HIDDEN_TENSION_NORA_CALEB_UNPAID_BOND',
                trust_level: 4
            }
        },
        secret_vault: [
            {
                id: 'sec_arson_bond',
                title: 'The Boatyard Lien',
                truth: 'SECRET_SENTINEL_CALEB_SIGNED_THE_FORGED_LIEN_IN_OCTOBER',
                public_cover_story: 'The bank lost the October paperwork.',
                status: 'hidden',
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                cover_story: {
                    character_masks: {
                        'Caleb Halstead': {
                            public_interview_voice:
                                'PUBLIC_MASK_CALEB_JUST_A_CARPENTER_PASSING_THROUGH'
                        }
                    }
                }
            }
        ],
        acts: [
            {
                number: 1,
                title: 'Low Tide',
                act_mandate: 'Siblings inventory the house before the storm cuts the road.'
            }
        ],
        sequences: [
            {
                number: 1,
                parent_act: 1,
                title: 'The Kitchen Floor',
                description: 'Nora and Caleb clear the wet pantry.',
                sequence_objective: 'Nora and Caleb clear the wet pantry.',
                ending_hook: 'Saltwater seeps under the cellar door.'
            },
            {
                number: 2,
                parent_act: 1,
                title: 'The Cellar Lock',
                description: 'They pry open the rusted cellar latch together.',
                sequence_objective: 'They pry open the rusted cellar latch together.',
                starting_state: 'Both stand in the pantry listening to the tide.',
                ending_hook: 'The tin box inside holds two keys.'
            }
        ],
        scenes: {
            '0': [
                {
                    number: '1.1',
                    title: 'Pantry Threshold',
                    pov_character: 'Nora Halstead',
                    setting: 'Flooded Pantry',
                    characters_present: ['Nora Halstead', 'Caleb Halstead'],
                    scene_events: 'Nora measures the water line while Caleb jokes about the kettle.',
                    exit_conditions: 'EXIT_STATE_CELLAR_DOOR_UNLATCHED',
                    exit_hook: 'EXIT_STATE_CELLAR_DOOR_UNLATCHED'
                }
            ],
            '1': [
                {
                    number: '2.1',
                    title: 'Down the Steps',
                    pov_character: 'Nora Halstead',
                    setting: 'Cedar Cellar',
                    characters_present: ['Nora Halstead', 'Caleb Halstead'],
                    objective: 'Inspect the rusted tin box on the high shelf.',
                    scene_events: 'Nora holds the lantern while Caleb reaches the beam.',
                    entrance_conditions: 'Standing at the cellar threshold.'
                }
            ]
        },
        prose: {
            '0-0': {
                final: 'Nora knelt by the baseboard with a brass tape while Caleb leaned in the doorway.'
            }
        },
        story_memory: {
            acts: {},
            sequences: {},
            scenes: {
                '0-0': {
                    key: '0-0',
                    sceneNumber: '1.1',
                    seqIdx: 1,
                    sceneIdx: 1,
                    title: 'Pantry Threshold',
                    synopsis:
                        'Nora Halstead and Caleb Halstead argued over the pantry floorboards as saltwater rose.',
                    updatedAt: 1700000000000
                }
            }
        },
        continuity_ledger: [
            {
                id: 'cl_lantern',
                category: 'item',
                key: 'Brass Storm Lantern',
                value: 'Carried by Nora Halstead in the pantry.',
                source_scene: '1.1',
                valid_from_sequence: 1,
                status: 'active',
                related_entities: ['Nora Halstead']
            },
            {
                id: 'cl_future_seq',
                category: 'fact',
                key: 'Future Auction Deed',
                value: 'FUTURE_LEDGER_ENTRY_SEQ_5',
                source_scene: '5.1',
                valid_from_sequence: 5,
                status: 'active',
                related_entities: ['Nora Halstead']
            }
        ],
        character_states: {
            'Nora Halstead': {
                name: 'Nora Halstead',
                location: 'Cedar Cellar stairs',
                physical_state: 'Cold wet cuffs',
                emotional_state: 'Guarded focus',
                unresolved_tension: 'Wants the deed before Caleb leaves'
            },
            'Caleb Halstead': {
                name: 'Caleb Halstead',
                location: 'Cedar Cellar doorway',
                physical_state: 'Dry coat, muddy boots',
                emotional_state: 'Restless humor',
                unresolved_tension: 'Hiding the October bond'
            }
        }
    };

    const epGraph = ensureEpistemicGraph(story);
    epGraph.propositions.prop_public_tide = {
        id: 'prop_public_tide',
        subject_id: 'char_nora',
        predicate: 'OBSERVED',
        object_id: 'causeway_tide',
        claim_text: 'PUBLIC_PROP_CAUSEWAY_FLOODED_AT_NOON',
        benign_behavioral_tell: 'Checks watch',
        benign_cover_interpretation: 'Tide schedule',
        objective_truth: 'TRUE',
        world_valid_from_scene: '1.1',
        world_valid_to_scene: null,
        activation_context: [],
        tell_seeded_scenes: []
    };
    epGraph.propositions.prop_secret_lien = {
        id: 'prop_secret_lien',
        secret_id: 'sec_arson_bond',
        subject_id: 'char_caleb',
        predicate: 'SIGNED',
        object_id: 'boatyard_lien',
        claim_text: 'SECRET_PROP_CALEB_FORGED_THE_BOATYARD_LIEN',
        benign_behavioral_tell: 'Avoids desk drawer',
        benign_cover_interpretation: 'Dust allergy',
        objective_truth: 'TRUE',
        world_valid_from_scene: '1.1',
        world_valid_to_scene: null,
        activation_context: [],
        tell_seeded_scenes: []
    };

    return story;
}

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
        getActiveStoryId: () => String(storyState.id || 'story_full_home_dedup'),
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

export { countOccurrences, makeFixtureStory, makeRuntimeContext };
