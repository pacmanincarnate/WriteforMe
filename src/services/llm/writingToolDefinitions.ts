/**
 * @module services/llm/writingToolDefinitions
 * Author's-Desk function-tool schemas (`WRITING_AGENT_TOOLS`) and local-execution
 * context types shared with the tool runners. All tool arguments are short scalars/enums
 * (zero prose serialized inside JSON).
 */

import type { ContinuityStoryState } from '@/domain/continuity';
import type { SceneDialogueProfile } from '@/pipeline/proseDialoguePacing';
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

export type LocalToolStoryContext = ContinuityStoryState;

export interface LocalToolSceneContext {
    number?: string | number;
    title?: string;
    setting?: string;
    environment?: string;
    characters_present?: string[];
    cast_names?: string[];
    exit_hook?: string;
    exit_conditions?: string;
    entrance_conditions?: string;
    transition_jump?: string;
    objective?: string;
    goal?: string;
    scene_events?: string;
    pov_character?: string;
}

export interface SemanticLoreHit {
    title: string;
    content: string;
    category?: string;
    score?: number;
}

export interface LocalToolContext {
    story?: LocalToolStoryContext;
    currentScene?: LocalToolSceneContext;
    nextScene?: LocalToolSceneContext | null;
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
    povMode?: 'first' | 'close_third' | 'omniscient';
    povName?: string;
    recentSceneTexts?: string[];
    targetWordCount?: number;
    dialogueProfile?: SceneDialogueProfile;
    slopConfig?: (SlopConfig & { enableSlopAudit?: boolean }) | null;
    bannedPhrases?: string[];
    customBannedPhrases?: string[];
    ignoreWords?: string[];
    verifyViaToolHints?: string[];
    semanticLoreSearch?: (query: string, topK?: number) => Promise<SemanticLoreHit[]>;
}

export const WRITING_AGENT_TOOLS: LlmToolDefinition[] = [
    {
        name: 'lookup_world_bible',
        description:
            'Look up opening status quo details (house layouts, schedules, recurring routines), world-bible entries, factions, geography, magic/tech rules, or cultural details relevant to this scene.',
        parameters: {
            type: 'object',
            properties: {
                query: {
                    type: 'string',
                    description: 'Topic, faction, place, item, or rule to search for.'
                },
                max_results: {
                    type: 'number',
                    description: 'Maximum entries to return (1-6, default 3).'
                }
            },
            required: ['query']
        }
    },
    {
        name: 'read_earlier_scene',
        description:
            'Read actual drafted prose from an earlier scene in this story (by coordinate like "1.2" or keyword query) to verify exact wording, props, or continuity.',
        parameters: {
            type: 'object',
            properties: {
                scene_coord: {
                    type: 'string',
                    description: 'Optional scene coordinate such as "1.2" or "2.1".'
                },
                query: {
                    type: 'string',
                    description: 'Optional keyword or detail to locate in earlier drafted scenes.'
                },
                excerpt_focus: {
                    type: 'string',
                    enum: ['opening', 'ending', 'full', 'matching_passage'],
                    description: 'Which portion of the earlier scene prose to return.'
                }
            }
        }
    },
    {
        name: 'lookup_character_dossier',
        description:
            'Inspect a character dossier (including off-screen cast): background, physical state, location, relationships, and recent events.',
        parameters: {
            type: 'object',
            properties: {
                character_name: {
                    type: 'string',
                    description: 'Name or ID of the character to look up.'
                },
                focus: {
                    type: 'string',
                    enum: ['overview', 'relationships', 'recent_events', 'all'],
                    description: 'Which facet of the character dossier to emphasize.'
                }
            },
            required: ['character_name']
        }
    },
    {
        name: 'search_story_record',
        description:
            'Search recorded story memory (prior scene events, continuity facts, and character knowledge) up to the current scene.',
        parameters: {
            type: 'object',
            properties: {
                query: {
                    type: 'string',
                    description: 'Continuity question, prop, event, or clue to check.'
                },
                entity: {
                    type: 'string',
                    description: 'Optional character, place, or item name to filter results.'
                }
            },
            required: ['query']
        }
    },
    {
        name: 'check_upcoming_scene',
        description:
            'Check the safe handoff boundary for the immediately following scene so you know where to stop without writing ahead into it.',
        parameters: {
            type: 'object',
            properties: {
                aspect: {
                    type: 'string',
                    enum: ['boundary', 'handoff', 'both'],
                    description: 'Whether to check where to stop, the handoff state, or both.'
                }
            }
        }
    },
    {
        name: 'draw_scene_complication',
        description:
            'Draw an optional grounded dramatic micro-complication (interruption, slip of the tongue, status flip, awkward cost, or unexpected grace) to sharpen a flat beat.',
        parameters: {
            type: 'object',
            properties: {
                kind: {
                    type: 'string',
                    enum: [
                        'interruption',
                        'slip_of_tongue',
                        'status_flip',
                        'awkward_cost',
                        'unexpected_grace'
                    ],
                    description: 'Optional type of dramatic complication to draw.'
                },
                context_hint: {
                    type: 'string',
                    description: 'Brief note on the current beat or character dynamic.'
                }
            }
        }
    }
];
