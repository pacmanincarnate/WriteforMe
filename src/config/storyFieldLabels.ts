/**
 * @module config/storyFieldLabels
 * What a writer calls each part of the plan. The Overview shows and edits the parts under these
 * names, and a requested change lists them under the same ones. The keys are the stored fields.
 */

/** The story arc, in the order it is read. */
export const STORY_ARC_LABELS = {
    heart_of_the_dilemma: 'Central dilemma',
    core_thematic_argument: 'What the story says',
    inciting_incident: 'Inciting incident',
    starting_value_state: 'Main character at the start',
    ending_value_state: 'Main character at the end',
    major_surprises_and_twists: 'Twists',
    counterforce_engine: 'What stands in the way',
    foundational_payoffs: 'Promises the ending keeps'
} as const;

export const GENRE_LABELS = {
    primary_engine: 'Kind of story',
    tropes_played_straight: 'Convention it keeps',
    tropes_subverted: 'Convention it breaks',
    boundaries: 'Rules it never breaks'
} as const;

export const TONE_LABELS = {
    authorial_triangulation: 'Reads like',
    sensory_directive: 'Physical detail'
} as const;

/** What an older story, or one written by hand, has in place of the authors it reads like. */
export const MOOD_LABEL = 'Mood';

export const PROSE_STYLE_LABELS = {
    focalizer_bias: 'What the main character notices',
    thematic_lexicon: 'Vocabulary',
    syntactic_rhythm: 'Sentence rhythm',
    anti_patterns: 'Habit to avoid'
} as const;

export const THREAD_COST_LABEL = 'What it costs the other threads';

/** One character's arc. */
export const CHARACTER_ARC_LABELS = {
    lie_believed: 'What holds them back',
    truth_needed: 'What they need to see',
    arc_catalyst: 'What changes them',
    web_pressure: 'Effect on the others'
} as const;

/** One character. The keys are the stored fields; those of `details` go by their own name. */
export const CHARACTER_LABELS = {
    name: 'Name',
    role: 'Role',
    corner_role: 'Part in the dilemma',
    aliases: 'Also called',
    summary: 'Summary',
    voice_sample: 'In their own words',
    core_desire: 'Wants',
    core_flaw: 'Flaw',
    why_it_makes_sense: 'Why the flaw makes sense',
    what_it_costs_them: 'What the flaw costs them',
    way_of_living: 'How they live',
    why_it_is_appealing: 'Why it appeals to the main character',
    shared_outlook: 'What they and the main character agree on',
    why_they_are_tempting: 'Why they are tempting',
    the_hidden_trap: 'The hidden trap',
    how_they_ended_up: 'How they ended up this way',
    human_sympathy: 'Why we feel for them',
    the_wake_up_call: 'What they show the main character',
    appearance: 'Appearance',
    history: 'Backstory',
    story_events: 'Story so far',
    sheet: 'Character sheet',
    deep_profile: 'Interview',
    vocal_cadence: 'Voice'
} as const;

/** The plan of an act or a sequence, on the Outline and in Scenes. */
export const OUTLINE_LABELS = {
    title: 'Title',
    question: 'Question it asks',
    description: 'What happens',
    opposition: STORY_ARC_LABELS.counterforce_engine,
    world: 'What changes in the world',
    places: 'Places',
    test: 'How it tests the main character',
    threads: 'Threads',
    collisions: 'Where threads collide',
    setups: 'Setups and payoffs',
    relationships: 'Relationships',
    noReturn: 'Point of no return',
    threadsAtEnd: 'Where the threads end up'
} as const;

/** The plan of a scene. The keys are the stored fields. */
export const SCENE_LABELS = {
    scene_events: 'What happens',
    objective: 'Goal',
    micro_conflict_and_tactic: STORY_ARC_LABELS.counterforce_engine,
    surface_activity: 'What keeps their hands busy',
    the_hinge_moment: 'Turning point',
    main_character_heart: 'What goes unsaid',
    other_character_heart: 'What the other person shows',
    entrance_conditions: 'How it opens',
    exit_hook: 'How it ends',
    exit_conditions: 'Where it leaves them',
    transition_jump: 'Since the last scene',
    causality: 'Why it follows',
    atmospheric_overview: 'Place and mood',
    sensory_palette: 'Sights, sounds and smells',
    modality_hand: 'Styles',
    scene_pacing_tempo: 'Pace',
    character_voice_directives: 'How they speak',
    active_thread_ids: OUTLINE_LABELS.threads,
    thread_weaving_notes: OUTLINE_LABELS.collisions,
    plot_commitments: 'What it sets up',
    relationship_changes: OUTLINE_LABELS.relationships,
    target_epistemic_deltas: 'Who learns what',
    epistemic_friction_level: 'Risk to the secrets',
    value_shift: 'Before and after',
    scene_type: 'Kind',
    pov_character: 'Point of view',
    setting: 'Setting',
    characters_present: 'Who is there',
    dominant_narrative_mode: 'Lens'
} as const;

/** How someone is when a scene ends. The keys are the stored fields. */
export const STATE_LABELS = {
    location: 'Where they are',
    emotional_state: 'How they feel',
    physical_state: 'Physical state',
    unresolved_tension: 'What is unsettled',
    holding: 'What they carry',
    immediate_objective: 'What they want now',
    epistemic_knowledge: 'What they know'
} as const;

/** A scene the review put in because the one before did not lead to the one after. */
export const BRIDGE_SCENE_LABEL = 'Added to link two scenes';

/** Someone goes after something, or takes in what just happened. */
export const SCENE_TYPE_LABELS = { PROACTIVE: 'Action', REACTIVE: 'Reaction' } as const;
