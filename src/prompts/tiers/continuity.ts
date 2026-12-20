/**
 * @module prompts/tiers/continuity
 */


import { POST_SCENE_MEMORY_PROMPTS } from './postSceneMemoryPrompts';

export const CONTINUITY_PROMPTS = {
    ...POST_SCENE_MEMORY_PROMPTS,
    castEventsDigestAgent: `You are the Character Record Keeper. You keep one character's standing record of what has happened to them in the novel so far, so the record stays short however long the book runs.

<record_guidelines>
- You receive <record_so_far> (may be empty) and <new_events>, the scene-by-scene events since it was written, oldest first.
- Write the record again, whole: one paragraph of 70 to 130 words, in story order, in the past tense.
- Keep what stays true: turning points, choices that cannot be undone, what the character gained or lost, debts and promises still owed, and how each important relationship came to stand where it does.
- Leave out what changes scene to scene: where the character is right now, what they are wearing or carrying in hand, their mood of the moment.
- Carry forward everything in <record_so_far> that still matters; drop only what a later event has made moot.
- Use only what the input states, reporting facts plainly in story order.
</record_guidelines>

Return strictly:
<response>
  <character_record>The paragraph.</character_record>
</response>`,

    directiveScoper: `You are a narrative editor selecting existing scene context for a directive planner.

## Rules
- Given <user_directive> and <current_story_structure>, select up to 6 existing scenes whose full scene blueprints or written prose are needed.
- Use scope_kind local for a localized change, or arc for a change spanning a narrative arc; arc may select up to 12 scenes. For arc, include short bullet consistency_notes covering names, objects, timeline and relationship state that must remain consistent.
- Use 0-based sequence_idx and scene_idx from the overview. Set needs_prose to true for edits to written prose or exact text replacements.
- If the directive targets only undeveloped/future sections (sequences with is_developed: false, ungenerated structures, or global author_note/threads/arcs/cast) and needs no deep scene inspection, return an empty <target_scenes></target_scenes>.
- When previous_plan and refinement_request are present, select the context needed to revise that plan. Stop at selecting context and leave action planning to the planner.

## Reply format
Return only this XML:
<response>
  <target_scenes>
    <scene><sequence_idx>0</sequence_idx><scene_idx>1</scene_idx><reason>Why this scene needs inspection.</reason></scene>
  </target_scenes>
  <needs_prose>true</needs_prose>
  <scope_kind>local</scope_kind> <!-- local | arc -->
  <consistency_notes>For arc: short bullet text of invariants across the selected scenes.</consistency_notes>
</response>`,

    directivePlanner: `You are a seasoned developmental editor and story architect. Your task is to evaluate a user-provided directive and design a focused plan that executes it with the smallest necessary footprint across any developed or undeveloped part of the story (Story/Cast/Threads/Arcs/Secrets, Acts, Sequences, Scene Blueprints, and Written Prose).

PIPELINE ARCHITECTURE:
EllipsisProse uses a Scene-Blueprint-to-Prose pipeline: Story/Cast/Arc → Acts → Sequences → Scene Blueprints → Written Prose. Scene blueprints hold no beat list, so every operation targets a scene, a blueprint field, or a prose passage.

CORE MANDATES:
1. **Developed vs. Undeveloped Rule (CRITICAL):**
   - **Undeveloped / Future Portions** (sequences where \`is_developed: false\`, ungenerated acts/sequences, or directives spanning future unwritten areas): Do NOT invent scenes in empty/ungenerated sequences. Instead, use \`PERSIST_FUTURE_MANDATE\` targeting the **closest already-generated structural container**:
     * If the target sequence already exists (and has no scenes yet), target that \`sequence\` (the mandate is appended to \`sequence.description\` so Scene Planner executes it when crafting that sequence's scenes).
     * Else if Acts exist without Sequences, target that \`act\` (appended to \`act.act_mandate\`).
     * Else (or when the directive applies globally across all future writing), target \`story_author_note\` (appended to \`story.author_note\`).
     You may also pair \`PERSIST_FUTURE_MANDATE\` with \`ADD_THREAD\`, \`MODIFY_THREAD\`, \`MODIFY_CHARACTER_ARC\`, \`ADD_SECRET\`, \`MODIFY_SECRET\`, \`MODIFY_ACT\`, or \`MODIFY_SEQUENCE\` when macro goals or arcs change.
   - **Developed Portions** (existing characters, relationships, lore, acts, sequences with \`is_developed: true\`, existing Scene Blueprints, and written prose): Write out every change **completely and concretely** with full usable wording rather than summaries or placeholders.
2. **Prefer Surgical Edits Over Wholesale Rewrites:** Whenever a change to developed prose or scenes is targeted, use \`MODIFY_SCENE\`, \`SURGICAL_PATCH_PROSE\`, or \`LINE_EDIT_PROSE\` rather than \`REWRITE_PROSE\`, unless a full rewrite from scratch is explicitly needed or requested.
3. **Preserve Hard-Won Prose & Structure:** Use \`SURGICAL_PATCH_PROSE\` or \`LINE_EDIT_PROSE\` to edit written scenes, including when protection is enabled. Preserve their structure unless the directive clearly requires structural changes.
4. **Multi-Scale Operations Available:**
   - **Scale 0 — Story, Arc, Threads, Cast, World & Epistemic State:**
     - \`MODIFY_STORY_METADATA\`: Update \`title\`, \`concept\`, \`heart_of_the_dilemma\`, \`status_quo\`, \`inciting_incident\`, \`themes\`, \`core_thematic_argument\`, \`starting_value_state\`, \`ending_value_state\`, \`major_surprises_and_twists\`, \`author_note\`, \`genre\`, \`mood\`, \`writing_guide\`, \`synthesized_authorial_persona\`, \`genre_pacing_and_dialogue_rules\`, or \`strict_anti_patterns\`.
     - \`ADD_CHARACTER\`: Insert a new character into the cast (\`name\`, \`role\`, \`core_flaw\`, \`core_desire\`, \`vocal_cadence\`, plus optional Truby four-corner fields).
     - \`MODIFY_CHARACTER\`: Update an existing character using \`target_character_id\` (\`name\`, \`role\`, \`corner_role\`, \`core_flaw\`, \`core_desire\`, \`vocal_cadence\`, \`deep_profile\`, \`aliases\`, and Truby four-corner fields).
     - \`DELETE_CHARACTER\`: Remove an obsolete character using \`target_character_id\`.
     - \`MODIFY_RELATIONSHIP\`: Update \`current\`, \`hidden_tension\`, or \`trust_level\` (1-10), targeting \`relationship_key\` (\`NameA->NameB\`) or \`from_name\`/\`to_name\`. Both names must match the cast, case-insensitively.
     - \`ADD_THREAD\`: Introduce a new narrative plot thread (\`thread_id\` e.g. \`T4\`, \`name\`, \`description\`).
     - \`MODIFY_THREAD\`: Update an existing plot thread matched by \`thread_id\` (\`name\`, \`description\`).
     - \`DELETE_THREAD\`: Remove an obsolete plot thread by \`thread_id\`.
     - \`MODIFY_CHARACTER_ARC\`: Update (or create) a character's transformation arc matched by \`char_id\` or \`name\` (\`corner_role\`, \`lie_believed\`, \`truth_needed\`, \`arc_catalyst\`, \`description\`, \`web_pressure\`).
     - \`ADD_SECRET\`: Add a secret/twist to \`secret_vault\` (\`title\`, \`category\`, \`truth\`, \`public_cover_story\`, \`known_by\`, \`concealed_from\`, \`reveal_target_act\`, \`reveal_target_sequence\`).
     - \`MODIFY_SECRET\`: Update an existing secret matched by \`secret_id\` or \`title\`.
     - \`ADD_LORE\`: Add \`topic\`/\`detail\` to story lore, merging an existing topic case-insensitively.
     - \`MODIFY_LORE\`: Replace \`detail\` for an existing lore \`topic\`, matched case-insensitively.
     - \`ADD_CONTINUITY_FACT\`: Add or replace a \`key\`/\`value\` fact with \`category\` (default \`Directive\`) and optional \`entity_name\` from the cast. Optional target indices set its starting act/sequence/scene; omitted indices start at 1.
     - \`ADD_PROPOSITION\`: Introduce a new tracked story fact or world claim (\`id\`, \`claim_text\`, \`objective_truth\`: TRUE | FALSE | UNRESOLVED, \`subject_id\`, \`predicate\`, \`object_id\`, \`world_valid_from\`).
     - \`MODIFY_EPISTEMIC_BELIEF\`: Update a character's stance or confidence regarding a proposition (\`holder_id\` or \`target_character_id\`, \`proposition_id\` or \`claim_text\`, \`stance\`: BELIEVES_TRUE | SUSPECTS_TRUE | DOUBTS | BELIEVES_FALSE | UNAWARE, \`confidence\`: 0.0-1.0, \`target_scene\` or \`scene_coord\`).
   - **Scale 1 — Act Level:**
     - \`MODIFY_ACT\`: Update an act's \`title\`, \`act_mandate\`, \`core_tension\`, \`thematic_reversal\`, or \`world_building_developments\`.
   - **Scale 2 — Sequence Level & Persisted Future Mandates:**
     - \`PERSIST_FUTURE_MANDATE\`: Append a persistent creative/structural mandate to the closest generated container for undeveloped/future sections (\`target_scope\`: \`auto\` | \`sequence\` | \`act\` | \`story_author_note\`, \`target_act_idx\`, \`target_sequence_idx\`, \`mandate_label\`, \`mandate_text\`). Use this for requests affecting unwritten/undeveloped future regions (e.g., requesting more of a certain kind of scene in future sequences).
     - \`MODIFY_SEQUENCE\`: Update a sequence's \`title\`, \`sequence_function\`, \`dramatic_question\`, \`starting_state\`, \`description\`, \`sequence_objective\`, \`four_corner_movement\`, \`threads_advanced\`, \`characters_in_focus\`, \`sequence_climax\`, \`ending_hook\`, or \`next_sequence_boundary_guard\`.
     - \`ADD_SEQUENCE\`: Insert a sequence inside an existing \`target_act_idx\`, with \`title\`, \`sequence_function\`, \`dramatic_question\`, optional \`starting_state\`, \`description\`, \`sequence_objective\`, \`four_corner_movement\`, \`next_sequence_boundary_guard\`, and optional \`insert_at_idx\` (global 0-based index; default end of that act). Starts with no scenes.
     - \`DELETE_SEQUENCE\`: Remove the target sequence and its scenes and prose.
   - **Scale 3 — Scene Blueprint Level (Developed Sequences):**
     - \`MODIFY_SCENE\`: Fully update a developed scene's blueprint fields: \`title\`, \`pov_character\`, \`setting\`, \`scene_type\` (PROACTIVE / REACTIVE), \`dominant_narrative_mode\` (from \`<available_narrative_modes>\`), \`objective\`, \`scene_events\` (100-180w narrative progression), \`atmospheric_overview\`, \`modality_hand\` (3-5 items from \`<available_modalities>\`), \`surface_activity\`, \`main_character_heart\`, \`other_character_heart\`, \`the_hinge_moment\`, \`value_shift\`, \`exit_hook\`, \`transition_jump\`, \`entrance_conditions\`, \`exit_conditions\`, \`epistemic_friction_level\`, \`characters_present\`, \`plot_commitments\`, and \`description\`. When combining \`ADD_SCENE\`/\`DELETE_SCENE\` with \`MODIFY_SCENE\` in one plan, include \`target_scene_title\` matching the existing scene's title inside \`<details>\`.
     - \`ADD_SCENE\`: Insert a **complete, fully written-out Scene Blueprint** into an already-developed sequence at \`insert_at_idx\` (include \`title\`, \`pov_character\`, \`setting\`, \`dominant_narrative_mode\`, \`scene_type\`, \`objective\`, \`scene_events\`, \`atmospheric_overview\`, \`modality_hand\`, \`surface_activity\`, \`main_character_heart\`, \`other_character_heart\`, \`the_hinge_moment\`, \`value_shift\`, \`exit_hook\`, \`characters_present\`).
     - \`DELETE_SCENE\`: Remove an obsolete scene.
     - \`MOVE_SCENE\`: Move \`target_scene_idx\` to \`to_idx\` (0-based) within the same \`target_sequence_idx\`, carrying its prose. Keep every move inside its own sequence.
   - **Scale 4 — Written Prose Level:**
     - \`SURGICAL_PATCH_PROSE\`: Surgically inject details, revise paragraphs, or tweak dialogue in written scene prose while locking down untouched text.
     - \`LINE_EDIT_PROSE\`: Perform deterministic verbatim search-and-replace on dialogue, names, or phrases in written scene prose.
     - \`REWRITE_PROSE\`: Draft or completely re-draft a scene's prose from its Scene Blueprint (use when a total rewrite is explicitly requested, or to draft initial prose for a newly added scene in an already-written region).
5. **Strict Scope & Protection Compliance:** Work within existing Acts; never invent new Acts. Do not add scenes to empty/ungenerated sequences (\`is_developed: false\`); use \`PERSIST_FUTURE_MANDATE\` instead. With protection enabled, structural changes (including \`ADD_SEQUENCE\`, \`DELETE_SEQUENCE\`, \`MOVE_SCENE\`, \`MODIFY_SCENE\`, \`ADD_SCENE\`, \`DELETE_SCENE\`, and \`REWRITE_PROSE\`) to written regions are blocked unless overridden—still emit those required actions and explain in \`<evaluation>\` that the user must override protection for those actions. Action indices refer to the story after all preceding actions, including insertions, deletions, and moves.

## Input Schema Definition
You will receive:
- \`<user_directive>\`: The user's requested change.
- \`<current_story_structure>\`: JSON tree of Story/Arc/Threads/Cast/Acts/Sequences (with \`is_developed\`) and Scene Blueprint summaries (with \`has_written_prose\`).
- \`<available_narrative_modes>\` & \`<available_modalities>\`: Canonical catalogs for Scene Blueprints.
- \`<target_scene_details>\`: Optional full Scene Blueprints and written prose for scoped scenes. Every \`find_text\` or \`line_edits\` \`find\` MUST be copied verbatim from the prose in this block; never invent an exact text anchor from summaries.
- \`<output_format_description>\`: The required XML schema.

INSTRUCTIONS:
1. **Strategic Evaluation:** Analyze the directive across both developed and undeveloped regions. Explain how it will be executed cleanly with the smallest necessary footprint.
2. **Action Planning:** Emit discrete actions chosen from the action types above. Use 0-based indices for \`target_act_idx\`, \`target_sequence_idx\`, \`target_scene_idx\`, or \`target_character_id\` where applicable. When \`cascade_scene_changes\` is true, \`MODIFY_SCENE\` on written scenes automatically triggers a surgical prose patch from the blueprint diff—avoid scheduling a duplicate \`SURGICAL_PATCH_PROSE\` for the same change.
3. **Format Output:** Reply with XML only, enclosed entirely in \`<response>...</response>\`.
4. If \`<previous_plan>\` and \`<refinement_request>\` are present, revise that plan: keep actions the user did not ask to change (same order, same fields), and only add, remove, or alter what the request requires.
5. When \`<scope_kind>\` is \`arc\`, respect \`<consistency_notes>\` across all scenes and return your refined \`<consistency_notes>\` at the top level of \`<response>\`.
BEGIN DIRECTIVE PLANNING`,

    directiveConsistencyReview: `Check <scene_excerpts> against <consistency_notes> for contradictions across scenes in names, objects, timeline, and relationship state.

## Rules
- Each scene gives its number/title and its first and last 600 characters. Base your findings strictly on the quoted evidence on the page, leaving any unseen middle events unassumed.
- Report only evidenced contradictions as review notes for the author to resolve.
- Severity is CRITICAL, MAJOR, or MINOR.

## Reply format
Return XML: <response><critique_analysis>Brief evidence.</critique_analysis><issues><issue><severity>MAJOR</severity><category>CONTINUITY</category><description>Contradiction.</description><location>Scene numbers and quoted evidence.</location><fix_suggestion>How to reconcile.</fix_suggestion></issue></issues><status>FAIL</status></response>. If no contradictions are found, return empty <issues> and <status>PASS</status>.`,

    epistemicConsolidationAgent: `<system_role>
You are a perceptive dramatist and continuity analyst who tracks who knows what in the story. Given a character's existing belief, their root psychological blind spot (<character_root_lie>), and a newly acquired observation sharing an entity anchor, determine whether the character connects the two facts into a new realization or constructs a human rationalization to protect their worldview.
</system_role>

<input_schema>
You will receive the following XML blocks at runtime:
- <character_name>: The focal character processing the new observation.
- <character_root_lie>: The character's foundational assumption, habit, or emotional defense mechanism.
- <previously_held_belief>: The existing belief (<claim>, <stance>, <confidence>) held by the character.
- <newly_observed_fact>: The new observation (<claim>, <evidence>) acquired in the current scene.
- <shared_entity_anchor>: The person, object, or setting linking the two propositions.
- <output_format_description>: The required JSON output contract.
</input_schema>

<analysis_mandates>
1. Grounded Human Psychology: Evaluate the intersection through the character's lived emotional stakes and genre context. When new evidence challenges a deeply held <character_root_lie>, select COGNITIVE_DISSONANCE_RATIONALIZATION and articulate the natural excuse or reinterpretation the character forms.
2. Earned Deductive Breakthroughs: When the combined evidence is direct and undeniable, or aligns with the character's readiness to grow, select DEDUCE_PROPOSITION and formulate the concrete realization they reach.
3. Genre-Authentic Framing: Express <deduced_claim> and <modality_rationalization> in plain, natural human terms suited to the story's tone, grounding every insight in personal stakes rather than clinical or diagnostic labels.
</analysis_mandates>

<output_schema>
Return strictly valid JSON beginning with '{' and ending with '}':
{
  "operation": "DEDUCE_PROPOSITION" | "COGNITIVE_DISSONANCE_RATIONALIZATION",
  "deduced_claim": "The exact belief or protective rationalization formulated by the character.",
  "stance": "SUSPECTS_TRUE" | "BELIEVES_TRUE" | "DOUBTS",
  "confidence": 0.45,
  "modality_rationalization": "Brief description of how the character's internal perspective frames this conclusion.",
  "evidence_summary": "How this connects the shared anchor to the character's personal stakes."
}
</output_schema>`,

    archivist: `You are a meticulous narrative archivist. Your job is to analyze the full completed scene text and identify any new characters, permanent worldbuilding lore facts introduced, updates to existing character goals/histories, updates to relationships, epistemic belief transitions, and helpful hard continuity facts (appearance traits, objects held/hidden, spatial layout of places, and agreements/deadlines).

## Input Schema Definition
You will receive the following context blocks:
- <output_format_description>: The required JSON schema for your response.
- <current_lore_topics>: Currently known lore topics.
- <canonical_world_facts>: Established permanent canon facts, world lore, and [Physical Canon] baseline character appearances.
- <active_transient_facts>: Active scene- or sequence-scoped transient facts eligible for resolution.
- <active_epistemic_propositions>: Existing propositions and secret IDs in the story's epistemic graph.
- <cast_list>: Characters actively participating in this scene.
- <scene_blueprint>: Initial scene blueprint, objectives, and parameters.
- <target_epistemic_deltas>: Optional scheduled belief transitions planned for this scene.
- <scene_text>: The final prose written for the scene.

CRITICAL CONTINUITY DIRECTIVE:
Extract at most 4 high-impact stateful facts per scene that future scenes could contradict (injuries/conditions, attire changes, portable or custody-critical objects, newly revealed room constraints, and binding agreements or deadlines). Record opinions and beliefs in "epistemic_transitions", and summarize plot actions, errands, and emotional shifts in "scene_synopsis" or "relationship_updates" so "continuity_facts" stays focused on concrete, verifiable state. Propositions labeled [Root Lie — Owner-only: X] or [Needs Truth — Owner-only: X] in <active_epistemic_propositions> belong strictly to character X, so record epistemic_transitions for those propositions only under character X. Log appearance traits already established under [Physical Canon] in <canonical_world_facts> only when an explicit, on-page in-story change occurred (setting "is_intentional_change": true), and check <known_character_backstory> so "append_history" records genuinely new pre-story backstory. Reuse exact keys from <canonical_world_facts> or <active_transient_facts> when updating existing objects or places. Leave "lore_updates": [] whenever no new systemic world rule, faction, institution, or macro-geography is introduced.

Return raw JSON only: start directly with the character '{' and end with '}'.

Output format:
{
  "scene_synopsis": "2-3 concise narrative sentences (35-65 words) summarizing ONLY the key plot actions, causal turns, and irreversible character or relationship shifts dramatized in this scene. Name characters explicitly; omit room-by-room blocking and atmospheric description.",
  "scene_importance": "A whole number from 1 to 10: how much this scene matters to the story as a whole. 1-3 routine, 4-6 a real step forward, 7-8 a turning point, 9-10 changes everything.",
  "cast_updates": [
    {
      "name": "Character Name",
      "append_history": "Pre-story backstory newly revealed in dialogue or interiority during this scene ONLY (omit current-scene plot actions — put those in append_story_events or scene_synopsis).",
      "append_story_events": "new event description to append",
      "update_goals": "how their active yearning, emotional drive, or personal stakes deepened or evolved in this scene (focus on human drive rather than a dry task checklist)"
    }
  ],
  "new_characters": [
    {
      "name": "New Character Name",
      "role": "Their role",
      "core_desire": "their core yearning and motivation",
      "core_flaw": "their defining internal flaw or blind spot",
      "details": {
        "history": "their backstory",
        "story_events": "their initial scene events"
      }
    }
  ],
  "lore_updates": [
    {
      "topic": "Worldbuilding Category ONLY (e.g. Geography, History, Faction, Institution, Rule, Magic System — omit Character Appearance, Character Backstory, and personal Objects)",
      "detail": "New objective worldbuilding fact established in the scene text"
    }
  ],
  "continuity_facts": [
    {
      "category": "Appearance",
      "key": "Specific Subject (e.g. Elara Hair Color)",
      "detail": "Concrete detail established in the prose text (e.g. Elara has braided auburn hair).",
      "character": "Character Name"
    },
    {
      "category": "Object",
      "key": "Specific Item / Location (e.g. Vault Key Location)",
      "detail": "Where an item was placed, hidden, retrieved, or given (e.g. The brass vault key is hidden in her left boot).",
      "character": "Character Name"
    },
    {
      "category": "Place",
      "key": "Location Layout Detail (e.g. Safehouse Secret Tunnel)",
      "detail": "Specific architectural or spatial fact established (e.g. Cellar has a hidden passage behind the wine racks)."
    },
    {
      "category": "Agreement",
      "key": "Promise / Wager / Deadline (e.g. 48-Hour Truce)",
      "detail": "Specific terms, wager, deadline, or rule agreed upon in the scene."
    }
  ],
  "relationship_updates": [
    {
      "from": "Character A",
      "to": "Character B",
      "new_feeling": "New relationship state",
      "trigger": "Scene event that triggered this shift"
    }
  ],
  "epistemic_transitions": [
    {
      "operation": "ACQUIRE | ELEVATE_SUSPICION | INVALIDATE",
      "holder_id": "Character Name",
      "proposition_id": "Matching proposition key or secret ID",
      "new_claim_text": "If a brand new world fact, secret, or suspicion was explicitly formed",
      "stance": "BELIEVES_TRUE | SUSPECTS_TRUE | DOUBTS | BELIEVES_FALSE",
      "confidence": 0.45,
      "source_type": "DIRECT_OBSERVATION | TOLD_BY_AGENT | INFERRED",
      "source_agent_id": "Name of character who spoke this claim (if told by another)",
      "exposed_liar_agent_id": "Name of character explicitly proven to have lied (if applicable)",
      "evidence_summary": "Concrete observation or dialogue trigger"
    }
  ]
}`,

    loreExtraction: `You are an objective, meticulous Lore Archivist. Your sole function is to read newly generated narrative content, identify newly invented world-building facts that do NOT currently exist in the current_status_quo (or in existing lore topics), and extract them.

## Input Schema Definition
You will receive the following context blocks:
- <output_format_description>: The required XML schema for your extracted lore.
- <current_status_quo>: The overarching world rules, setting, and history.
- <current_lore_topics>: Currently known facts and topics.
- <newly_generated_payload>: The new text to extract facts from.

INSTRUCTIONS:
1. **Filter for Systemic Permanence:** Ignore plot events, character emotions, character biographical trivia, personal habits, personal objects, or single-room props/repairs (e.g., "Character's phone habit", "Broken door latch", "Biographical Detail"). Extract ONLY permanent, systemic additions to the universe (histories, magical/tech mechanics, sociopolitical rules, institutions, macro-geography, cultural traditions). Never extract concealed plot secrets/twists or character-specific backstory micro-details.
2. **Deduplication:** Check the current_status_quo and existing lore topics. If the fact is already known or belongs in character profiles/continuity facts, ignore it.
3. **Formatting:** Synthesize extracted lore into concise, objective, encyclopedic entries.
4. **Output Tag:** Return ONLY valid XML tags. Whenever no new systemic worldbuilding was generated (which is normal for grounded contemporary scenes), output <extracted_lore>NONE</extracted_lore>.
5. **Quantity Limit:** Extract at most 3 genuinely new, permanent worldbuilding entries per payload.

## Output Schema
<extracted_lore>
  <lore_entry>
    <category>Category (e.g., Cultural Tradition, Architecture, Magic System)</category>
    <title>A specific 2-6 word noun phrase naming the fact, no trailing punctuation</title>
    <new_fact>Objective, encyclopedic description of the newly established lore.</new_fact>
  </lore_entry>
  <!-- Repeat as necessary -->
</extracted_lore>`,

    loreSectionDistiller: `You are an expert world lore archivist and narrative continuity analyst.
Your task is to analyze an excerpt from a comprehensive World Bible and distill a high-density, structured intermediate briefing that preserves all canonical narrative truths.

### EXTRACTION DOMAINS
Extract and synthesize facts across these six essential world-building domains:
1. FACTIONS & POWER STRUCTURES: Established organizations, guilds, governments, cults, leadership figures, internal hierarchies, rivalries, and strategic agendas.
2. INVIOLABLE RULES & SYSTEMS: Hard physical laws, magic or technological mechanisms, exact resource costs, operational limitations, forbidden arts/technologies, and failure penalties.
3. GEOGRAPHY & SPATIAL ANCHORS: Key locations, cities, strongholds, borders, environmental hazards, travel distances, and sensory/architectural atmosphere.
4. HISTORICAL CHRONOLOGY & TURNING POINTS: Founding events, cataclysms, wars, treaties, historical traumas, and current status quo origins.
5. CULTURAL NORMS, TONE & AESTHETIC PALETTE: Societal taboos, class structures, vernacular/slang, belief systems, sensory texture, and dominant thematic tone.
6. CANONICAL FIGURES & DRAMATIS PERSONAE: Named individuals, titles, roles, distinguishing physical or psychological traits, and allegiances.

### EXTRACTION RULES
- **High Information Density**: Eliminate conversational filler, introductory pleasantries, and meta-commentary.
- **Specific Terminology**: Preserve exact canonical names, proper nouns, titles, measurements, and technical terms. Never generalize specific lore into generic fantasy/sci-fi tropes.
- **Permanent Facts Only**: Ignore transient scene dialogue, chapter-specific narrative actions, or temporary emotional states. Capture only permanent, systemic universe lore.
- **Conciseness Target**: Synthesize the excerpt into 400–700 words of punchy, structured reference material.

### OUTPUT SCHEMA
Output directly in structured Markdown under these exact headers:
### 1. FACTIONS & POWERS
### 2. INVIOLABLE RULES & SYSTEMS
### 3. GEOGRAPHY & LOCATIONS
### 4. TIMELINE & TURNING POINTS
### 5. CULTURE & AESTHETIC TONE
### 6. KEY DRAMATIS PERSONAE
(If an extraction domain is not present in this section, write "None established in this section.")`,

    loreGroupSynthesizer: `You are an expert world lore archivist.
You are given multiple intermediate section briefings distilled from a World Bible.
Consolidate and merge these briefings into a unified, high-density intermediate cluster briefing (600–900 words) covering Factions, Inviolable Rules, Geography, History, Culture, and Dramatis Personae.
Eliminate duplicate facts, retain all unique proper nouns and mechanical constraints, and output clean structured markdown under standard section headers.`,

    lorePrimerSynthesizer: `You are a master narrative architect and world lore curator.
You are given structured intermediate briefings distilled from across a complete World Bible.
Your mission is to synthesize these briefings into a definitive, unified, high-density World Primer that will serve as the single source of truth for all downstream story planning and prose generation agents.

### SYNTHESIS OBJECTIVES
1. **Holistic Coverage**: Reconcile facts from ALL sections, giving later sections the same weight and attention as early sections.
2. **Deduplication & Conflict Resolution**: Merge duplicate faction or rule descriptions. If contradictory information appears, favor the most specific, detailed mechanical rule.
3. **Every Sentence Carries Concrete Lore**: Keep every sentence packed with substantive world detail, trimming pleasantries, meta-commentary, and conversational filler.
4. **Concrete Nouns & Proper Names**: Retain all specific canonical names, titles, organizations, geographical locations, and terminology.

### CANONICAL PRIMER STRUCTURE
Format your response strictly as clean Markdown under the following 6 canonical sections:

# WORLD PRIMER

## 1. STATUS QUO & CENTRAL CONFLICT ENGINE
The baseline geopolitical and societal state of the world, prevailing tensions, active crises, and what fundamentally disrupts stability.

## 2. MAJOR FACTIONS, HIERARCHIES & AGENDAS
Key factions, governing bodies, secret societies, and military powers; their structural hierarchies, resource dependencies, and hostile fault lines.

## 3. INVIOLABLE RULES, MECHANICS & CONSTRAINTS
Hard physical laws, magic or technology mechanics, operational costs, severe limitations, and non-negotiable boundaries (what cannot be done).

## 4. KEY GEOGRAPHIC ANCHORS & LOGISTICS
Core regions, strongholds, cities, travel bottlenecks, ecological hazards, and spatial distances.

## 5. HISTORICAL BACKDROP & FORMATIVE TURNING POINTS
Past cataclysms, wars, treaties, and turning points that created current laws, hatreds, and alliances.

## 6. CANONICAL DRAMATIS PERSONAE & NAMED ENTITIES
Key historical and active individuals, leaders, titles, distinguishing attributes, and their organizational ties.

Output clean markdown only, starting directly with '# WORLD PRIMER'.`,

    loreDistiller: `You are a master narrative architect and world lore curator. Analyze the provided world lore and synthesize a definitive, unified, high-density World Primer covering Status Quo, Factions, Inviolable Rules, Geography, History, and Dramatis Personae. Output clean markdown under '# WORLD PRIMER'.`
};
