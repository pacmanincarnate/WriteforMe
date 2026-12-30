/**
 * @module types/memory
 * Pure TypeScript interfaces for the Unified Memory, State & Canon subsystem.
 */

export type EntityPrimitive =
    | 'world'
    | 'place'
    | 'connector'
    | 'object'
    | 'group'
    | 'character_ref';

export type CanonAuthority = 'user_canon' | 'prose_derived';

export type CanonScope = 'global' | 'regional' | 'local' | 'entity';

export type CanonCategory =
    | 'world_rule'
    | 'geography'
    | 'faction'
    | 'history'
    | 'culture'
    | 'system'
    | 'entity_trait'
    | 'imported_doc'
    | 'general';

export type TimelineMode = 'linear' | 'flashback' | 'parallel';

export type TimeOfDay =
    | 'dawn'
    | 'morning'
    | 'midday'
    | 'afternoon'
    | 'evening'
    | 'night'
    | 'midnight';

export type PinnedFlagKind = 'obligation' | 'deadline' | 'hazard' | 'promise';

export type CanonFacet =
    | 'layout'
    | 'routine'
    | 'rule'
    | 'history'
    | 'custom'
    | 'origin'
    | 'commute'
    | 'schedule'
    | 'item_trait';

export interface TrackedEntity {
    id: string;
    primitive: EntityPrimitive;
    subtype: string;
    canonical_name: string;
    aliases: string[];
    parent_place_id?: string | null;
    connects_place_ids?: string[] | null;
    attached_to?: string | null;
    /** Canonical entity ID of the owner (character/group), distinct from current holder `attached_to`. */
    owner_id?: string | null;
    /** Non-identifying origin, state, quantity, or fixture qualifiers separated from `canonical_name`. */
    qualifiers?: string;
    created_coord: string;
    /** Most recent scene coordinate where this entity was created, transferred, or updated. */
    last_touched_coord?: string;
    merged_into_id?: string | null;
}

export interface TemporalSlotRecord {
    id: string;
    entity_id: string;
    slot_key: string;
    value: string;
    detail_note?: string;
    quote_evidence?: string;
    created_coord: string;
    valid_from_coord: string;
    valid_until_coord: string | null;
    valid_from_day: number;
    expires_at_day: number | null;
    expires_on_break: boolean;
    hidden_from_context: boolean;
    superseded_by_id?: string | null;
}

export interface PinnedFlagRecord {
    id: string;
    entity_id: string;
    /** Structured `${entity_id}::${slug}` key for exact supersession across paraphrased updates. */
    flag_key?: string;
    statement: string;
    flag_kind?: PinnedFlagKind;
    due_day?: number | null;
    quote_evidence?: string;
    created_coord: string;
    resolved_at_coord: string | null;
}

export interface CustodyTransferRecord {
    id: string;
    object_id: string;
    from_holder_id: string | null;
    to_holder_id: string;
    created_coord: string;
    valid_from_coord: string;
    valid_until_coord: string | null;
    quote_evidence?: string;
}

export interface AliasRecord {
    id: string;
    entity_id: string;
    alias: string;
    created_coord: string;
}

export interface CanonChronology {
    era?: string;
    /** Negative for past events relative to story start (e.g. -40 = "40 years ago"). */
    year_offset?: number;
    date_label?: string;
    order_hint?: number;
}

export interface CanonEntry {
    id: string;
    topic?: string;
    statement: string;
    entity_ids: string[];
    /** Primary subject entity ID for structured facet indexing (`world_main` if global). */
    primary_entity_id?: string;
    /** Closed semantic facet paired with `primary_entity_id`. */
    facet?: CanonFacet;
    /** Deterministic `${primary_entity_id}::${facet}` key for dedup, conflict detection, and retrieval. */
    canon_key?: string;
    category: string;
    scope: CanonScope;
    authority: CanonAuthority;
    salience: number;
    created_coord: string;
    valid_from_coord?: string;
    parent_canon_id?: string | null;
    status: 'active' | 'superseded';
    doc_title?: string;
    section_title?: string;
    /** The writer changed its words by hand. */
    user_edited?: boolean;
    chronology?: CanonChronology;
    /** Usage attribution counters updated deterministically after scene archival. */
    times_injected?: number;
    times_referenced?: number;
    last_used_coord?: string;
}

export interface SceneHandoffRecord {
    coord: string;
    story_day: number;
    weekday?: number | null;
    time_of_day?: TimeOfDay | null;
    bullets: string[];
}

export interface FactRequest {
    query: string;
    entities?: string[];
}

export interface WorldClockState {
    story_day: number;
    last_coord: string;
    weekday?: number | null;
    time_of_day?: TimeOfDay | null;
}

export interface UnifiedStoryMemory {
    version: 1;
    entities: Record<string, TrackedEntity>;
    /** Maps `${entity_id}::${slot_key}` -> active `TemporalSlotRecord.id`. */
    active_heads: Record<string, string>;
    state_slots: TemporalSlotRecord[];
    pinned_flags: PinnedFlagRecord[];
    canon_entries: CanonEntry[];
    scene_handoffs: SceneHandoffRecord[];
    custody_transfers?: CustodyTransferRecord[];
    alias_records?: AliasRecord[];
    selected_slot_keys?: string[];
    world_clock: WorldClockState;
}

export interface EntityCandidateInput {
    id?: string;
    temp_id?: string;
    primitive: EntityPrimitive;
    subtype?: string;
    canonical_name: string;
    aliases?: string[];
    parent_place_id?: string | null;
    connects_place_ids?: string[] | null;
    attached_to?: string | null;
    owner_id?: string | null;
    qualifiers?: string;
}

export interface SlotUpdateInput {
    entity_id: string;
    slot_key: string;
    value: string;
    detail_note?: string;
    quote_evidence?: string;
    expires_on_break?: boolean;
}
