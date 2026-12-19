/**
 * @module domain/continuity/worldUpdateTypes
 * Archivist world-update delta, payload, lore, relationship, and character-state contracts.
 */

import type { CastTimelineEntry } from '@/types';
import type { VoiceCastMember } from '@/domain/audio';
import type { FactPersistence } from './ledger';

export interface CastUpdateDelta {
    name?: string;
    append_history?: string;
    append_story_events?: string;
    update_goals?: string;
}

export interface NewCharacterDelta extends VoiceCastMember {
    aliases?: string[];
    description?: string;
    details?: {
        history?: string;
        story_events?: string;
        history_entries?: CastTimelineEntry[];
        story_event_entries?: CastTimelineEntry[];
        goals?: string;
        [key: string]: unknown;
    };
}

export interface RelationshipUpdateDelta {
    from?: string;
    to?: string;
    new_feeling?: string;
    trigger?: string;
    trust_level?: number | string;
    hidden_tension?: string | null;
}

export interface ContinuityFactDelta {
    category?: string;
    key?: string;
    subject?: string;
    name?: string;
    detail?: string;
    fact?: string;
    value?: string;
    description?: string;
    character?: string;
    entity_id?: string;
    character_id?: string;
    tracking_tag?: string;
    persistence?: FactPersistence | string;
    is_intentional_change?: boolean;
    source_scene?: string;
    valid_from_act?: number;
    valid_from_sequence?: number;
    valid_from_scene?: number;
}

export interface CharacterStateUpdateDelta {
    name?: string;
    character_name?: string;
    character?: string;
    physical_state?: string;
    emotional_state?: string;
    unresolved_tension?: string;
    location?: string;
}

export interface WorldUpdatesPayload {
    scene_synopsis?: string;
    scene_importance?: number | string;
    cast_updates?: CastUpdateDelta[];
    new_characters?: NewCharacterDelta[];
    relationship_updates?: RelationshipUpdateDelta[];
    continuity_facts?: ContinuityFactDelta[];
    continuity_updates?: ContinuityFactDelta[];
    hard_facts?: ContinuityFactDelta[];
    resolved_facts?: string[];
    character_state_updates?: CharacterStateUpdateDelta[];
}

export interface ProcessedLoreEntry extends Record<string, unknown> {
    topic?: string;
    detail?: string;
    is_merged?: boolean;
    merged_from_topic?: string;
    is_intentional_change?: boolean;
}

export interface RelationshipRecord {
    current: string;
    hidden_tension?: string | null;
    trust_level?: number;
    history: Array<{ chapter: string; change: string }>;
    [key: string]: unknown;
}

interface CharacterStateEntry {
    name: string;
    role?: string;
    physical_state: string;
    emotional_state: string;
    unresolved_tension: string;
    location: string;
    goals?: string;
    last_updated_scene: string;
}

export interface WorldUpdateStoryState extends Record<string, unknown> {
    cast?: NewCharacterDelta[];
    lore?: ProcessedLoreEntry[];
    relationships?: Record<string, RelationshipRecord>;
    continuity_ledger?: Array<Record<string, unknown>>;
    character_states?: Record<string, CharacterStateEntry>;
    user_edited?: Record<string, boolean | undefined>;
}
