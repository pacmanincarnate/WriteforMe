/**
 * @module domain/lifecycle/rollbackStageConfig
 * Story reset stage configuration, rollback interfaces, and stage metadata.
 */

import type { Act, CastMember, LoreItem, Relationship, SecretEntry, Sequence, UnifiedStoryMemory } from '@/types';
import type { ContinuityStoryState } from '@/domain/continuity';

export type StoryResetStageKey = 'tts' | 'prose' | 'scenes' | 'sequences' | 'acts';

export interface StoryResetStageConfig {
    /** What is deleted, in the author's words: "Delete the text?" */
    what: string;
    message: string;
    doneMessage: string;
}

export interface RollbackCharacterArc {
    char_id?: string;
    id?: string;
    character_name?: string;
    [key: string]: unknown;
}

export interface RollbackRelationshipHistoryEntry {
    chapter?: string;
    change?: string;
    [key: string]: unknown;
}

export interface RollbackRelationshipEntry extends Relationship {
    initial_feeling?: string;
    initial_hidden_tension?: string | null;
    initial_trust_level?: number | string;
    current?: string;
    history?: RollbackRelationshipHistoryEntry[];
}

export interface RollbackStoryState
    extends Omit<
        ContinuityStoryState,
        'relationships' | 'secret_vault' | 'scenes' | 'sequences' | 'acts' | 'cast' | 'lore' | 'user_edited'
    > {
    status_quo?: string;
    memory?: UnifiedStoryMemory;
    cast?: RollbackCastMember[];
    lore?: RollbackLoreItem[];
    character_arcs?: RollbackCharacterArc[];
    user_edited?: Record<string, unknown>;
    relationships?: Record<string, RollbackRelationshipEntry>;
    secret_vault?: SecretEntry[];
    scenes?: Record<string, Array<Record<string, unknown>>>;
    sequences?: Sequence[];
    acts?: Act[];
    thread_statuses?: unknown[];
    length_control?: { sequences?: Record<string, unknown>; [key: string]: unknown };
    generation_ranges?: Record<string, unknown>;
    target_word_count?: number;
    editorial_harness?: Record<string, unknown> | null;
    performance_sheets?: Record<string, unknown>;
    cast_board?: Record<string, unknown>;
    bookends?: Record<string, unknown>;
    series?: Record<string, unknown>;
    serial?: Record<string, unknown>;
    open_threads?: Array<Record<string, unknown>>;
}

export interface RollbackCastMember extends CastMember {
    is_initial_cast?: boolean;
    spawned_dynamically?: boolean;
    created_coord?: string;
    initial_core_desire?: string;
    initial_aliases?: string[];
    corner_role?: string;
    user_edited_goals?: boolean;
    details?: {
        story_events?: string;
        history?: string;
        deep_profile?: string;
        goals?: string;
        [key: string]: unknown;
    };
}

export interface RollbackLoreItem extends Partial<LoreItem> {
    merged_from_topic?: string;
    text?: string;
    is_merged?: boolean;
    title?: string;
    docTitle?: string;
    sectionTitle?: string;
    valid_from_act?: number;
    valid_from_scene?: number;
}

export interface RollbackFlags {
    clearTtsOnly?: boolean;
    clearProse: boolean;
    clearScenes: boolean;
    clearSequences: boolean;
    clearActs: boolean;
}

export interface RollbackResult<TStory extends RollbackStoryState = RollbackStoryState> {
    nextStory: TStory;
    removedCharIds: string[];
    removedCharNames: string[];
    flags: RollbackFlags;
}

/** What came up while the scenes were written goes with their text, at every stage below the audio. */
const WRITTEN = 'the people and world notes that came up while writing';

export const STORY_RESET_STAGES: Record<StoryResetStageKey, StoryResetStageConfig> = {
    tts: {
        what: 'audio',
        message: 'The audio of every scene and sequence is deleted. This cannot be undone.',
        doneMessage: 'The audio is deleted'
    },
    prose: {
        what: 'text',
        message: `The text of every scene is deleted, with its pictures and audio, and ${WRITTEN}. The outline stays. History keeps the text.`,
        doneMessage: 'The text is deleted, the outline is still there'
    },
    scenes: {
        what: 'scenes',
        message: `Every scene is deleted, with its text, pictures and audio, and ${WRITTEN}. Acts and sequences stay. History keeps the plans and the text.`,
        doneMessage: 'The scenes are deleted, acts and sequences are still there'
    },
    sequences: {
        what: 'sequences',
        message: `Every sequence is deleted, with its scenes, their text, pictures and audio, and ${WRITTEN}. The acts stay. History keeps the plans and the text.`,
        doneMessage: 'The sequences are deleted, the acts are still there'
    },
    acts: {
        what: 'acts',
        message: `Every act is deleted, with its sequences and scenes, their text, pictures and audio, and ${WRITTEN}. The cast, the world and the story arc stay as they were at the start. History keeps the plans and the text.`,
        doneMessage: 'The acts are deleted, the story is back to its arc'
    }
};
