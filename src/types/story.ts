export type WritingMode = 'novel' | 'full_cast' | 'audio_drama' | 'screenplay' | 'short_story' | string;

export interface ActKnot {
    threads_involved?: string;
    collision: string;
    irreversible_cost: string;
    description?: string;
    interaction?: string;
}

export interface ActSetupPayoffItem {
    kind: 'plant' | 'payoff';
    target_id?: string;
    detail: string;
    benign_cover?: string;
    expectation_vs_reality?: string;
}

export interface ActRelationshipShift {
    from: string;
    to: string;
    target_dynamic: string;
    catalyst?: string;
}

export interface ActThreadPosition {
    thread_id: string;
    state: string;
}

export interface ActEndHandoff {
    point_of_no_return: string;
    thread_positions: ActThreadPosition[];
}

export interface Act {
    number: number;
    title: string;
    description?: string;
    act_mandate?: string;
    opposition_and_counterpressure?: string;
    world_building_developments?: string;
    knots?: ActKnot[];
    setups_and_payoffs?: ActSetupPayoffItem[];
    relationship_shifts?: ActRelationshipShift[];
    act_end_handoff?: ActEndHandoff;
    [key: string]: unknown;
}

export interface SequenceThreadStoryline {
    thread_id: string;
    storyline_advancement: string;
    weaving_interaction: string;
}

export interface Sequence {
    number: number;
    parent_act?: number;
    title: string;
    sequence_function?: string;
    dramatic_question?: string;
    tactical_question?: string;
    starting_state?: string;
    canonical_locations?: string[];
    description?: string;
    summary?: string;
    sequence_objective?: string;
    threads_advanced?: string[];
    thread_storylines?: SequenceThreadStoryline[];
    opposition_move?: string;
    setups_and_payoffs?: ActSetupPayoffItem[];
    relationship_shifts?: ActRelationshipShift[];
    characters_in_focus?: string[];
    four_corner_movement?: string;
    sequence_climax?: string;
    ending_hook?: string;
    next_sequence_boundary_guard?: string;
    function?: string;
    scenes?: SceneBlueprint[];
    [key: string]: unknown;
}

export interface ValueShift {
    start_state: string;
    end_state: string;
}

export interface SceneBlueprint {
    id?: string;
    number?: string | number;
    title: string;
    scene_type?: string;
    type?: string;
    pov_character?: string;
    characters_present?: string[];
    cast_ids?: string[];
    location?: string;
    setting?: string;
    goal?: string;
    objective?: string;
    conflict?: string;
    outcome?: string;
    value_shift?: ValueShift | string;
    synopsis?: string;
    prose?: string;
    dominant_narrative_mode?: string;
    transition_from_prev?: string;
    setting_id?: string;
    fact_requests?: import('./memory').FactRequest[];
    timeline_mode?: import('./memory').TimelineMode;
    /** The end of the name its picture is stored under (`domain/story/scenePictures`). */
    illustration?: string;
    [key: string]: unknown;
}

export interface CastTimelineEntry {
    coord: string;
    text: string;
    source?: 'user' | 'init' | 'archivist';
}

/** A short standing summary of a character's older story events. See docs/CHARACTER_HISTORY.md. */
export interface CastEventsDigest {
    text: string;
    /** Coordinate of the last story event folded into `text`; later events are listed after it. */
    through: string;
    /** How many events `text` stands for. */
    count: number;
}

export interface CastDetails {
    deep_profile?: string;
    appearance?: string;
    history?: string;
    story_events?: string;
    history_entries?: CastTimelineEntry[];
    story_event_entries?: CastTimelineEntry[];
    desire_entries?: CastTimelineEntry[];
    story_events_digest?: CastEventsDigest;
    aliases?: unknown[];
    [key: string]: unknown;
}

export interface CastMember {
    id?: string;
    name: string;
    aliases?: string[];
    initial_aliases?: string[];
    role?: string;
    core_flaw?: string;
    core_desire?: string;
    initial_core_desire?: string;
    vocal_cadence?: string;
    corner_role?: string;
    secret_id?: string;
    reference_text?: string;
    audio_voice_id?: string;
    voice_seed?: number | string;
    created_coord?: string;
    spawned_dynamically?: boolean;
    details?: CastDetails;
    [key: string]: unknown;
}

export interface LoreItem {
    id?: string;
    topic: string;
    detail: string;
    valid_from_act?: number;
    valid_from_scene?: number;
    related_to?: string[];
    description?: string;
    is_merged?: boolean;
    docTitle?: string;
    sectionTitle?: string;
    [key: string]: unknown;
}

export interface SecretLeakRecord {
    secretId: string;
    secretTitle?: string;
    quote: string;
    why?: string;
    severity?: 'spoiler' | 'near_spoiler';
    dismissed?: boolean;
}

export interface ProseEntry {
    final?: string;
    draft?: string;
    prose?: string;
    text?: string;
    stale?: boolean;
    memory_stale?: boolean;
    target_words?: number;
    secret_leaks?: SecretLeakRecord[];
    [key: string]: unknown;
}

export interface BeatItem {
    id?: string;
    beat_type?: string;
    initiator?: string;
    action?: string;
    reaction?: string;
    [key: string]: unknown;
}

export interface RelationshipHistoryEntry {
    chapter?: string;
    change?: string;
    coord?: string;
    feeling?: string;
    trust_level?: number;
    hidden_tension?: string | null;
    [key: string]: unknown;
}

export interface Relationship {
    char_a?: string;
    char_b?: string;
    from?: string;
    to?: string;
    type?: string;
    tension?: string;
    dynamic?: string;
    current?: string;
    initial_feeling?: string;
    hidden_tension?: string | null;
    initial_hidden_tension?: string | null;
    trust_level?: number | string;
    initial_trust_level?: number | string;
    created_coord?: string;
    history?: RelationshipHistoryEntry[];
    [key: string]: unknown;
}

export interface SecretEntry {
    id?: string;
    title?: string;
    truth?: string;
    climax_impact?: string;
    status?: string;
    revealed_in_scene?: string;
    reveal_anchor?: {
        act_number?: number;
        sequence_number?: number;
        scene_number?: number;
        scene_hint?: string;
    };
    cover_story?: {
        character_masks?: Record<string, Record<string, string>>;
    };
    [key: string]: unknown;
}

export interface StoryMemoryActEntry {
    actNumber: number;
    title: string;
    summary: string;
    updatedAt: number;
}

export interface StoryMemorySequenceEntry {
    seqIdx: number;
    seqNumber: number;
    parentAct: number;
    title: string;
    summary: string;
    sceneCount: number;
    updatedAt: number;
}

export interface StoryMemorySceneEntry {
    key: string; // `${seqIdx}-${sceneIdx}`
    seqIdx: number;
    sceneIdx: number;
    sceneNumber: string; // e.g. "1.1"
    title: string;
    synopsis: string;
    updatedAt: number;
    /** How much the scene matters to the whole story, 1 to 10, as the Archivist rated it. */
    importance?: number;
    /** Who was in the scene, from its blueprint. */
    characters?: string[];
    /** Where it happened, from its blueprint. */
    place?: string;
}

export interface StoryMemory {
    acts: Record<string, StoryMemoryActEntry>;
    sequences: Record<string, StoryMemorySequenceEntry>;
    scenes: Record<string, StoryMemorySceneEntry>;
    lastHandoffDossier?: string;
    manualBaseText?: string;
}

/** On a story while its creation is not finished: what is still to be made of the first answer. */
export interface UnfinishedCreation {
    /** Who has had their interview, by id. */
    interviewed: string[];
    /** First facts of the world, which go into the story's memory at the end. */
    tracking_slots?: string[];
    season?: string;
    places?: string[];
}

export interface Story {
    id: string;
    title: string;
    book_type?: string;
    writing_mode?: WritingMode;
    genre?: string;
    tone?: string;
    concept?: string;
    logline?: string;
    world_primer?: string;
    story_so_far?: string;
    story_memory?: StoryMemory;
    memory?: import('./memory').UnifiedStoryMemory;
    author_note?: string;
    /** Central thematic thesis of the story (set by the Story Architect / Concept step). */
    core_thematic_argument?: string;
    /** The established setting, rules, and opening equilibrium (set by the Concept step). */
    status_quo?: string;
    heart_of_the_dilemma?: string;
    synthesized_authorial_persona?: string;
    genre_pacing_and_dialogue_rules?: string;
    strict_anti_patterns?: string;
    inciting_incident?: string;
    starting_value_state?: string;
    ending_value_state?: string;
    major_surprises_and_twists?: string;
    counterforce_engine?: string;
    foundational_payoffs?: string;
    style?: {
        genre?: string;
        mood?: string;
        authorial_triangulation?: string;
        writing_guide?: string;
        focalizer_bias?: string;
        thematic_lexicon?: string;
        syntactic_rhythm?: string;
        anti_patterns?: string;
        /** One of `NARRATION_POV_OPTIONS`. */
        pov?: string;
        /** One of `NARRATION_TENSE_OPTIONS`. */
        tense?: string;
        /** Optional multi-POV rotation note carried from a Story Idea. */
        pov_note?: string;
    };
    cast?: CastMember[];
    user_edited?: Record<string, boolean | undefined>;
    unfinished_creation?: UnfinishedCreation;
    narrator_vocal_cadence?: string;
    narrator_voice_seed?: number;
    acts?: Act[];
    sequences?: Sequence[];
    /** Sequences planned so far in a run that has not reached the last one. */
    sequence_draft?: { basis: string; sequences: Sequence[] };
    scenes?: Record<string, SceneBlueprint[]>;
    beats?: Record<string, BeatItem[]>;
    prose?: Record<string, ProseEntry | string>;
    /**
     * Full-Cast Novel: who speaks each quoted line of a scene and how, keyed like `prose`.
     * See `src/domain/audio/performanceSheet.ts`.
     */
    performance_sheets?: Record<string, { version: 1; lines: Record<string, unknown> }>;
    /**
     * How written terms are said aloud ("602" as "six-oh-two"). Only the text handed to the
     * voices changes. See `src/domain/audio/pronunciation.ts`.
     */
    pronunciations?: Array<{ term: string; spoken: string }>;
    lore?: LoreItem[];
    /** Keyed by `"<from>-><to>"` (see `createDefaultStoryTemplate`). */
    relationships?: Record<string, Relationship>;
    secret_vault?: SecretEntry[];
    epistemic_graph?: Record<string, unknown> | null;
    length_control?: Record<string, unknown>;
    /**
     * The story's shape. Absent on stories made before story forms: read it with `formOf(story)`,
     * which answers the default form for them.
     */
    form?: import('./storyForm').StoryForm;
    /** `auto` when the writer left the form to the outline: it is picked before the acts are planned. */
    form_choice?: 'auto';
    timestamp?: number;
    /** Present only on books that belong to a series. */
    series?: import('./series').SeriesInfo;
    /** Series threads carried across books. Per-book A/B/C threads stay in `threads`. */
    open_threads?: import('./series').OpenThread[];
    /** Present only on a serial: a series whose books are arcs released in episodes. */
    serial?: import('./serial').SerialInfo;
    /** Last world built from a pitch on the Lore view, saved for inspection from Overview. */
    generated_world?: {
        pitch: string;
        size: string;
        createdAt?: string;
        draft: {
            land?: {
                regions: Array<{ name: string; summary: string }>;
                places: Array<{ name: string; region: string; kind: string; summary: string }>;
            };
            powers?: {
                peoples: Array<{ name: string; summary: string }>;
                factions: Array<{
                    name: string;
                    goal: string;
                    holds: string[];
                    rivals: string[];
                    allies: string[];
                }>;
            };
            past?: {
                history: Array<{ when: string; event: string }>;
                rules: Array<{ name: string; rule: string }>;
            };
        };
    } | null;
    [key: string]: unknown;
}
