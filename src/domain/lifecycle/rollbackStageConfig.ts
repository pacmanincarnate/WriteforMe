/**
 * @module domain/lifecycle/rollbackStageConfig
 * Story reset stage configuration, rollback interfaces, and stage metadata.
 */

import type { Act, CastMember, LoreItem, Relationship, SecretEntry, Sequence, UnifiedStoryMemory } from '@/types';
import type { ContinuityStoryState } from '@/domain/continuity';

export type StoryResetStageKey = 'tts' | 'prose' | 'scenes' | 'sequences' | 'acts';

export interface StoryResetStageConfig {
    stage: StoryResetStageKey;
    ttsOnly?: boolean;
    label: string;
    title: string;
    message: string;
    confirmLabel: string;
    toastMessage: string;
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

export const STORY_RESET_STAGES: Record<StoryResetStageKey, StoryResetStageConfig> = {
    tts: {
        stage: 'tts',
        ttsOnly: true,
        label: 'Delete All Scene TTS',
        title: 'Reset Story: Delete All Scene TTS Audio?',
        message:
            'This will permanently delete all generated and stored scene and sequence TTS audio files, along with cached TTS segment renders for this story.\n\nPreserved: All written prose, beats, scenes, sequences, acts, cast, voice profiles, lore, and uploaded documents.',
        confirmLabel: 'Delete All Scene TTS',
        toastMessage:
            'All generated and stored scene TTS audio deleted. Story prose and structure preserved.'
    },
    prose: {
        stage: 'prose',
        label: 'Delete All Prose',
        title: 'Reset Story: Delete All Prose?',
        message:
            'This will delete all drafted and final scene prose, beats, bridge scenes, scene audio/images, writing-generated characters, extracted story lore, and continuity tracking.\n\nPreserved: Initial concept, starting cast, story arc, uploaded document lore, Acts, Sequences, and planned Scenes.',
        confirmLabel: 'Delete All Prose',
        toastMessage: 'All prose and writing-time data deleted. Planned scenes preserved.'
    },
    scenes: {
        stage: 'scenes',
        label: 'Delete All Scenes',
        title: 'Reset Story: Delete All Scenes & Prose?',
        message:
            'This will delete all planned scenes, beats, prose, scene audio/images, writing-generated characters, extracted story lore, and continuity tracking.\n\nPreserved: Initial concept, starting cast, story arc, uploaded document lore, Acts, and Sequences.',
        confirmLabel: 'Delete All Scenes',
        toastMessage: 'All scenes, prose, and downstream data deleted. Acts & Sequences preserved.'
    },
    sequences: {
        stage: 'sequences',
        label: 'Delete All Sequences',
        title: 'Reset Story: Delete All Sequences, Scenes & Prose?',
        message:
            'This will delete all sequences, scenes, beats, prose, scene audio/images, writing-generated characters, extracted story lore, and continuity tracking.\n\nPreserved: Initial concept, starting cast, story arc, uploaded document lore, and Acts.',
        confirmLabel: 'Delete All Sequences',
        toastMessage:
            'All sequences, scenes, and prose deleted. Acts & initial structure preserved.'
    },
    acts: {
        stage: 'acts',
        label: 'Delete All Acts',
        title: 'Reset Story to Initial Structure (Delete All Acts)?',
        message:
            'This will roll the story back to immediately prior to Act Creation — deleting all acts, sequences, scenes, beats, prose, scene audio/images, characters generated during writing, and lore saved during story generation.\n\nPreserved: Initial concept, starting cast, story arc, and processed document upload data.',
        confirmLabel: 'Delete All Acts & Reset',
        toastMessage:
            'Story reset to initial structure prior to Act creation. Initial concept, starting cast & uploaded docs preserved.'
    }
};
