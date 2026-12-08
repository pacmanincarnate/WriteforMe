/**
 * @module services/llm/writingToolDefinitions
 * Writing Agent function-tool schemas (`WRITING_AGENT_TOOLS`) and the local-execution
 * context types shared with the tool runners.
 */

import type { ContinuityStoryState } from '@/domain/continuity';
import type { SlopConfig } from '@/types';
import type { LlmToolDefinition } from './llmTypes';
export interface LocalToolSecretEntry {
    status?: string;
    title?: string;
    truth?: string;
    reveal_anchor?: { sequence_number?: number };
    cover_story?: {
        character_masks?: Record<
            string,
            {
                apparent_flaw?: string;
                trait_mask?: string;
                public_interview_voice?: string;
                history_mask?: string;
            }
        >;
    };
}

export interface LocalToolStoryContext extends ContinuityStoryState {
    character_states?: Record<string, Record<string, unknown> & { location?: string }>;
    status_quo?: string;
    continuity_ledger?: Array<{
        key?: string;
        value?: string;
        category?: string;
        source_scene?: string;
    }>;
}

export interface LocalToolSceneContext {
    number?: string | number;
    title?: string;
    setting?: string;
    environment?: string;
    characters_present?: string[];
    cast_names?: string[];
    exit_hook?: string;
    exit_conditions?: string;
    objective?: string;
    goal?: string;
    pov_character?: string;
}

export interface LocalToolContext {
    story?: LocalToolStoryContext;
    currentScene?: LocalToolSceneContext;
    previousScene?: LocalToolSceneContext | null;
    previousSceneProseText?: string;
    currentSceneProseText?: string;
    currentSceneCritique?: string;
    activeCast?: Array<{ name?: string; id?: string; details?: Record<string, unknown> }>;
    sequenceData?: { number?: number | string };
    sceneNumber?: number;
    currentCoord?: string;
    forceFullRewrite?: boolean;
    writing_mode?: string;
    slopConfig?: (SlopConfig & { enableSlopAudit?: boolean }) | null;
    bannedPhrases?: string[];
}

export const WRITING_AGENT_TOOLS: LlmToolDefinition[] = [
    {
        name: 'inspect_character_state',
        description:
            'Retrieve real-time psychological, physical, emotional, and relational state for a character to maintain continuity and authentic voice.',
        parameters: {
            type: 'object',
            properties: {
                character_id: {
                    type: 'string',
                    description:
                        "The name or ID of the character to inspect (e.g. 'Jane Eyre', 'Mr. Rochester')"
                }
            },
            required: ['character_id']
        }
    },
    {
        name: 'query_story_lore',
        description:
            'Search world-building rules, cultural background, institutional structures, or setting lore to ensure accurate physical and contextual logic.',
        parameters: {
            type: 'object',
            properties: {
                topic: {
                    type: 'string',
                    description: 'The lore topic, faction, rule, or setting to look up'
                }
            },
            required: ['topic']
        }
    },
    {
        name: 'inspect_previous_scene_exit',
        description:
            'Inspect the final emotional tone, physical momentum, and unresolved hook of the previous scene to ensure seamless continuity across scene boundaries.',
        parameters: {
            type: 'object',
            properties: {
                scene_index: {
                    type: 'number',
                    description: 'Optional sequence or scene index to inspect'
                }
            }
        }
    },
    {
        name: 'evaluate_draft',
        description:
            'Self-critique an initial scene draft against genre pacing rules, dialogue anti-patterns, and clinical/neurochemical clichés before finalization. For audio drama scripts, evaluates speaker formatting, absence of SFX tags, and character dialogue propulsion (all non-Narrator character lines are treated as dialogue).',
        parameters: {
            type: 'object',
            properties: {
                draft_text: {
                    type: 'string',
                    description: 'The initial scene draft text to critique'
                },
                focus_areas: {
                    type: 'array',
                    items: { type: 'string' },
                    description:
                        "Specific aspects to scrutinize (e.g. ['dialogue subtext', 'sensory specificity', 'avoiding clinical jargon'])"
                }
            },
            required: ['draft_text']
        }
    },
    {
        name: 'commit_scene_prose',
        description:
            'Terminal action: Commit the finalized scene prose after self-evaluation, along with updated character emotional/physical states and exit hook for next scenes.',
        parameters: {
            type: 'object',
            properties: {
                final_prose: {
                    type: 'string',
                    description: 'The complete, polished prose text of the scene.'
                },
                character_state_updates: {
                    type: 'array',
                    description:
                        'Updated physical, emotional, and relational states for characters present in this scene.',
                    items: {
                        type: 'object',
                        properties: {
                            character_name: { type: 'string' },
                            physical_state: { type: 'string' },
                            emotional_state: { type: 'string' },
                            relational_shift: { type: 'string' },
                            unresolved_tension: { type: 'string' }
                        },
                        required: ['character_name', 'emotional_state']
                    }
                },
                scene_exit_hook: {
                    type: 'string',
                    description:
                        'Sensory or narrative hook lingering at the end of the scene to anchor the opening of the next scene.'
                }
            },
            required: ['final_prose']
        }
    },
    {
        name: 'query_archivist',
        description:
            "Query the Multi-Tiered Memory Engine (Relational Knowledge Graph, Semantic Event Log, and World Lore) mid-draft to verify specific historical events, past conversations, item locations, or character revelations without hallucinations.",
        parameters: {
            type: 'object',
            properties: {
                query: {
                    type: 'string',
                    description:
                        "The historical question or continuity detail to check (e.g. 'Did Sloane mention the silver key in Act 1?', 'Who currently possesses the cipher?')"
                },
                focus_entity: {
                    type: 'string',
                    description:
                        'Optional specific character, item, or location name to narrow the query.'
                }
            },
            required: ['query']
        }
    },
    {
        name: 'roll_narrative_oracle',
        description:
            'Roll an improv-style lateral narrative dice tool to introduce organic micro-frictions, unpredictable behavioral complications, or status shifts that elevate the scene without altering the macro-plot value shift.',
        parameters: {
            type: 'object',
            properties: {
                category: {
                    type: 'string',
                    enum: [
                        'any',
                        'improv_pivot',
                        'status_shift',
                        'subtext_eruption',
                        'sensorial_intrusion',
                        'oblique_strategy'
                    ],
                    description:
                        "The category of lateral friction: 'improv_pivot' (Yes, but / No, and), 'status_shift', 'subtext_eruption', 'sensorial_intrusion', 'oblique_strategy', or 'any'."
                },
                dramatic_context: {
                    type: 'string',
                    description:
                        'Brief phrase describing what is happening right now in the scene to contextually tailor the lateral constraint.'
                }
            }
        }
    },
    {
        name: 'inspect_current_scene_draft',
        description:
            'Inspect the existing draft text and any prior review critique for this scene when performing a revision, second pass, or rewrite.',
        parameters: {
            type: 'object',
            properties: {
                include_full_draft: {
                    type: 'boolean',
                    description:
                        'Whether to return the entire draft text (true) or an excerpt summary (false).'
                }
            }
        }
    }
];
