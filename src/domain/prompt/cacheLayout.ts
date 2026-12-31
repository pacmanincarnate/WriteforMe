/**
 * @module domain/prompt/cacheLayout
 * Prompt order for caching. Every model service (Claude, OpenAI, Gemini, DeepSeek) and every
 * local model (KoboldCPP, llama.cpp) can skip re-reading a prompt only for the part at its start
 * that is the same as last time. So what changes least goes first:
 *
 *   story  → the same for every scene of the story (persona, genre rules, world primer)
 *   cast   → changes only when the people in the scene change (voices, profiles)
 *   scene  → changes with each scene (story so far, lore, blueprint)
 *   call   → changes with each call (the draft being revised, the critique, a directive)
 *
 * A prompt builder marks the end of the part that later calls will repeat with CACHE_POINT. The
 * mark is taken out before the prompt is sent, and services that want to be told where the
 * repeated part ends (Claude, directly or through OpenRouter) are told.
 */

/** Invisible, so a prompt that reaches a model with the mark still in it reads the same. */
export const CACHE_POINT = String.fromCharCode(0x2063, 0x2063, 0x2063);

/** Prefixes shorter than this are not worth a cache mark (services refuse short ones anyway). */
export const MIN_CACHE_PREFIX_CHARS = 1024;

export interface PromptWithCachePoint {
    /** The prompt with every mark removed. */
    prompt: string;
    /** Where the repeated start ends, in characters of the cleaned prompt; null when unmarked or too short. */
    cacheSplitIndex: number | null;
}

/** Removes the cache marks from a prompt and says where the last one stood. */
export function takeCachePoint(raw: string): PromptWithCachePoint {
    const text = String(raw ?? '');
    if (!text.includes(CACHE_POINT)) return { prompt: text, cacheSplitIndex: null };
    const parts = text.split(CACHE_POINT);
    const prompt = parts.join('');
    const index = prompt.length - parts[parts.length - 1].length;
    const usable = index >= MIN_CACHE_PREFIX_CHARS && index < prompt.length;
    return { prompt, cacheSplitIndex: usable ? index : null };
}

/** Claude takes four cache marks a request; the system prompt has one, the prompt gets the rest. */
export const MAX_PROMPT_CACHE_POINTS = 3;

/**
 * Cuts text at each usable cache point, in order. Every piece but the last ends at a point and
 * gets a cache mark from the service. Null when no point is usable. With more points than a
 * service takes, the last ones are kept: the longest starts save the most.
 */
export function cacheSegments(text: string, points: ReadonlyArray<number | null | undefined>): string[] | null {
    const usable = [...new Set(points)]
        .filter(
            (point): point is number =>
                typeof point === 'number' &&
                Number.isFinite(point) &&
                point >= MIN_CACHE_PREFIX_CHARS &&
                point < text.length
        )
        .sort((a, b) => a - b)
        .slice(-MAX_PROMPT_CACHE_POINTS);
    if (usable.length === 0) return null;
    const pieces: string[] = [];
    let from = 0;
    for (const point of usable) {
        pieces.push(text.slice(from, point));
        from = point;
    }
    pieces.push(text.slice(from));
    return pieces;
}

/** The pieces as message blocks, each but the last carrying a cache mark. */
export function cacheMarkedBlocks(
    pieces: string[]
): Array<{ type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }> {
    return pieces.map((text, i) =>
        i < pieces.length - 1
            ? { type: 'text' as const, text, cache_control: { type: 'ephemeral' as const } }
            : { type: 'text' as const, text }
    );
}

export const CACHE_TIERS = ['story', 'cast', 'scene', 'call'] as const;
export type CacheTier = (typeof CACHE_TIERS)[number];

const CHANGES: Record<CacheTier, string> = {
    story: 'only when the story settings change',
    cast: 'only when the people in the scene change',
    scene: 'with every scene',
    call: 'with every call'
};

/** The sections of the scene-writing prompt, by their opening tag, and how often each changes. */
export const PROSE_SECTION_TIERS: Readonly<Record<string, CacheTier>> = {
    author_voice: 'story',
    genre_and_pacing: 'story',
    story_boundaries: 'story',
    world_primer: 'story',
    character_sheets: 'cast',
    character_interviews: 'cast',
    scene_cast: 'cast',
    story_so_far: 'scene',
    serial_context: 'scene',
    series_threads_in_play: 'scene',
    ending_contract: 'scene',
    relevant_lore: 'scene',
    story_state: 'scene',
    earlier_scene_index: 'scene',
    previous_scene_ending: 'scene',
    scene_brief: 'scene',
    story_position: 'scene',
    scene_style: 'scene',
    dialogue_guidance: 'scene',
    overused_wording: 'scene',
    writing_anchor: 'scene',
    recent_review_notes: 'call',
    prior_draft_context: 'call',
    fresh_rewrite_mandate: 'call',
    user_directive: 'call'
};

/** The sections of the 3-round Conceptual Development prompts, by opening tag, in cache-friendly order. */
export const CONCEPT_SECTION_TIERS: Readonly<Record<string, CacheTier>> = {
    story_scale: 'story',
    narration_lock: 'story',
    tone_lock: 'story',
    audio_drama_format: 'story',
    series_context: 'story',
    serial_cast_plan: 'story',
    series_rules: 'story',
    concept: 'story',
    author_direction: 'story',
    story_form: 'story',
    world_primer: 'story',
    relevant_lore: 'story',
    author_lore_notes: 'story',
    established_story_direction: 'cast',
    established_ensemble: 'cast',
    name_bank: 'call',
    available_tracking_slots: 'call',
    task_scope: 'call',
    input_schema: 'call',
    guidelines: 'call',
    output_schema: 'call',
    format_schema_adaptation: 'call'
};

/** The sections of the Story Arc Agent prompt, by opening tag, in cache-friendly order. */
export const ARC_SECTION_TIERS: Readonly<Record<string, CacheTier>> = {
    overall_story_information: 'story',
    author_direction: 'story',
    synthesized_authorial_persona: 'story',
    genre_pacing_and_dialogue_rules: 'story',
    strict_anti_patterns: 'story',
    genre_classification: 'story',
    tone_and_atmosphere: 'story',
    writing_style_description: 'story',
    world_primer: 'story',
    relevant_lore: 'story',
    series_planning: 'story',
    story_form: 'story',
    cast_list: 'cast',
    character_relationships: 'cast',
    output_format_description: 'call',
    generated_story_arc: 'call'
};

/** The sections of the Sequence Agent prompt, by opening tag, in cache-friendly order. */
export const SEQUENCE_SECTION_TIERS: Readonly<Record<string, CacheTier>> = {
    overall_story_information: 'story',
    audio_drama_format: 'story',
    story_boundaries: 'story',
    genre_classification: 'story',
    tone_and_atmosphere: 'story',
    world_primer: 'story',
    relevant_lore: 'story',
    series_planning: 'story',
    sequences_locked_by_author: 'story',
    story_form: 'story',
    active_character_profiles: 'cast',
    character_relationships: 'cast',
    story_arc: 'cast',
    narrative_threads: 'cast',
    story_scale: 'scene',
    story_destination: 'scene',
    sequence_spine: 'scene',
    bookends_directive: 'scene',
    status_quo_directive: 'scene',
    act_descriptions: 'scene',
    secret_briefing: 'scene',
    sequence_form_guide: 'scene',
    sequences_already_planned: 'scene',
    batch_mission: 'call',
    review_mission: 'call',
    output_format_description: 'call',
    generated_sequences: 'call'
};

/** The sections of the Scene Agent prompt, by opening tag, in cache-friendly order. */
export const SCENE_SECTION_TIERS: Readonly<Record<string, CacheTier>> = {
    overall_story_information: 'story',
    story_boundaries: 'story',
    genre_classification: 'story',
    tone_and_atmosphere: 'story',
    world_primer: 'story',
    narrative_threads: 'story',
    scene_styles_catalog: 'story',
    cast_roster: 'cast',
    character_relationships: 'cast',
    story_so_far: 'scene',
    character_states: 'scene',
    story_state: 'scene',
    previous_sequence: 'scene',
    upcoming_sequence_boundary: 'scene',
    active_act_function: 'scene',
    active_sequence_craft: 'scene',
    active_sequence_function: 'scene',
    act_end_handoff: 'scene',
    author_fixed_point: 'scene',
    relevant_lore: 'scene',
    secret_briefing: 'scene',
    what_characters_know_and_suspect: 'scene',
    serial_episodes: 'scene',
    series_thread_directives: 'scene',
    series_threads_in_play: 'scene',
    ending_contract: 'scene',
    story_heading: 'scene',
    optional_story_sparks: 'scene',
    sequence_assignment: 'scene',
    scene_count_target: 'scene',
    output_format_description: 'call',
    generated_scenes: 'call'
};

/**
 * Sections that sit after a faster-changing one, each as a sentence. An empty list means the
 * prompt is in cache order. Sections the prompt does not have are ignored.
 */
export function cacheOrderProblems(
    prompt: string,
    tiers: Readonly<Record<string, CacheTier>> = PROSE_SECTION_TIERS
): string[] {
    // Ignore tag-name mentions inside instructional <input_schema>/<guidelines> blocks while keeping their own positions.
    const scannable = prompt
        .replace(/<input_schema>[\s\S]*?<\/input_schema>/g, '<input_schema></input_schema>')
        .replace(/<guidelines>[\s\S]*?<\/guidelines>/g, '<guidelines></guidelines>');
    const found = Object.entries(tiers)
        .map(([tag, tier]) => ({
            tag,
            tier,
            at: new RegExp(`<${tag}(?=[\\s>])`).exec(scannable)?.index ?? -1
        }))
        .filter((section) => section.at >= 0)
        .sort((a, b) => a.at - b.at);
    const problems: string[] = [];
    let fastest: { tag: string; tier: CacheTier } | null = null;
    for (const section of found) {
        const rank = CACHE_TIERS.indexOf(section.tier);
        if (fastest && rank < CACHE_TIERS.indexOf(fastest.tier)) {
            problems.push(
                `<${section.tag}> changes ${CHANGES[section.tier]}, but it comes after <${fastest.tag}>, which changes ${CHANGES[fastest.tier]}. Put <${section.tag}> first, so the start of the prompt stays the same and can stay cached.`
            );
        } else if (!fastest || rank > CACHE_TIERS.indexOf(fastest.tier)) {
            fastest = section;
        }
    }
    return problems;
}
