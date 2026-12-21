/**
 * @module prompts/tiers/postSceneMemoryPrompts
 * Shared immutable system prompt and post-CACHE_POINT task prompts for the
 * two-call cache-shared post-scene memory extractor (`Archivist (1/2)` &
 * `Archivist (2/2)`) plus the rare-band canon collision classifier.
 */

export const POST_SCENE_MEMORY_PROMPTS = {
    postSceneMemorySystem: `You are EllipsisProse's meticulous post-scene narrative archivist.
You read one finished scene alongside the frozen story context provided in the user prompt and extract ONLY concrete, text-evidenced updates in strict raw JSON.

Core rules:
- Treat the frozen context block (scene text, cast, entities, active state, canon, and propositions) as read-only ground truth.
- Reuse exact canonical character names and entity IDs from the provided context. Never invent nicknames or duplicate existing entities.
- Every factual update must be grounded directly in on-page evidence from <scene_text>. Do not speculate, extrapolate off-page events, or record unrevealed plot secrets before their scheduled reveal.
- Output strictly valid JSON starting directly with '{' and ending with '}'. No markdown fences, preamble, or commentary.`,

    postSceneNarrativeTask: `TASK (Call 1 of 2 — Narrative, Cast, Epistemic & Longform Updates):
Analyze <scene_text> and extract ONLY the narrative, cast, relationship, emotional/situational character state, and epistemic belief changes. Return raw JSON matching this schema:

{
  "scene_synopsis": "2-3 concise narrative sentences (35-65 words) summarizing ONLY key plot actions, causal turns, and irreversible character or relationship shifts dramatized in this scene. Name characters explicitly; omit room-by-room blocking.",
  "scene_importance": 5,
  "cast_updates": [
    {
      "name": "Exact Character Name from <cast_list>",
      "append_history": "Genuinely new pre-story backstory revealed in dialogue or interiority ONLY (check <known_character_backstory>; omit current-scene actions).",
      "append_story_events": "Concrete new event from this scene to append to the character's standing record.",
      "update_goals": "How their active yearning, emotional drive, or personal stakes evolved in this scene (omit if unchanged)."
    }
  ],
  "new_characters": [
    {
      "name": "New Character Name (ONLY characters NOT in <cast_list> who have meaningful speaking or plot presence)",
      "role": "Their role (e.g. Ally, Antagonist, Witness)",
      "core_desire": "Their core yearning and motivation",
      "core_flaw": "Their defining internal flaw or blind spot",
      "details": {
        "history": "Known backstory revealed in this scene",
        "story_events": "Initial scene events"
      }
    }
  ],
  "character_state_updates": [
    {
      "name": "Exact Character Name from <cast_list>",
      "physical_state": "Physical condition, fatigue, posture, or attire at scene end.",
      "emotional_state": "Core emotional state or mood at scene end.",
      "unresolved_tension": "Lingering psychological conflict, unanswered question, or interpersonal friction.",
      "location": "Physical location where this character ended the scene."
    }
  ],
  "relationship_updates": [
    {
      "from": "Individual Character A",
      "to": "Individual Character B",
      "new_feeling": "Updated relationship dynamic",
      "trigger": "Scene event that triggered this shift",
      "trust_level": 5,
      "hidden_tension": "Unspoken friction or suspicion (null if resolved)"
    }
  ],
  "epistemic_transitions": [
    {
      "operation": "ACQUIRE | ELEVATE_SUSPICION | INVALIDATE",
      "holder_id": "Exact Character Name",
      "proposition_id": "Matching proposition ID from <active_epistemic_propositions> (or omit if brand new claim)",
      "new_claim_text": "Concrete claim if a brand new belief or suspicion was formed",
      "object_id": "Optional entity ID or name this claim anchors to",
      "stance": "BELIEVES_TRUE | SUSPECTS_TRUE | DOUBTS | BELIEVES_FALSE",
      "confidence": 0.45,
      "source_type": "DIRECT_OBSERVATION | TOLD_BY_AGENT | INFERRED",
      "source_agent_id": "Speaker name if source_type is TOLD_BY_AGENT",
      "exposed_liar_agent_id": "Character proven on-page to have lied (if applicable)",
      "evidence_summary": "Specific physical observation or dialogue trigger"
    }
  ]
}

Rules:
- Emit "character_state_updates" for EVERY character present in this scene.
- For "relationship_updates", emit ONLY individual cast-to-cast edges (never group phrases or compound names).
- Respect [Root Lie — Owner-only: X] and [Needs Truth — Owner-only: X] tags in <active_epistemic_propositions>: assign transitions for them ONLY to owner X.
- Emit empty arrays [] for sections with no genuine change.`,

    postSceneWorldTask: `TASK (Call 2 of 2 — Objective World State, Entities, Custody, Handoff & Emergent Canon):
Analyze <scene_text> and extract ONLY objective physical world-state changes, entity creations, custody transfers, ending handoff bullets, and permanent systemic worldbuilding canon. Do NOT summarize plot feelings, opinions, or character relationships (Call 1 handles those). Return raw JSON matching this schema:

{
  "continuity_handoff": [
    "3-5 crisp, objective ending-state bullets describing who stands where, what is open/locked/in hand, and the immediate physical snapshot as the scene closes."
  ],
  "entity_creations": [
    {
      "temp_id": "tmp_1",
      "primitive": "place | connector | object | group",
      "subtype": "Valid subtype from <active_registry>",
      "canonical_name": "Specific Proper or Concrete Name",
      "aliases": ["Short alias"],
      "parent_place_id": "Existing place ID or earlier temp_id (for nested places)",
      "connects_place_ids": ["place_id_a", "place_id_b"],
      "attached_to": "Holder character/place/container entity ID or temp_id (for objects)"
    }
  ],
  "alias_additions": [
    {
      "entity_id": "Existing entity ID from <known_entities>",
      "alias": "New alternate name or shorthand used in <scene_text>"
    }
  ],
  "slot_updates": [
    {
      "entity_id": "Existing entity ID from <known_entities> or temp_id from entity_creations",
      "slot_key": "Exact slot_key allowed for that primitive (and subtype if marked [only: ...]) in <active_registry>",
      "value": "Exact allowed_value from <active_registry>",
      "detail_note": "Brief concrete detail (optional)",
      "quote_evidence": "Short verbatim phrase from <scene_text> proving the change"
    }
  ],
  "custody_transfers": [
    {
      "object_id": "Existing obj_* entity ID from <known_entities> or temp_id",
      "to_holder_id": "New holder char_*, place_*, or container obj_* ID or temp_id",
      "quote_evidence": "Short verbatim phrase proving the handoff or placement"
    }
  ],
  "pinned_flag_creations": [
    {
      "entity_id": "Existing entity ID, temp_id, or world_main",
      "statement": "Specific binding commitment, deadline, oath, or permanent non-slot physical constraint that passive time cannot erase",
      "quote_evidence": "Short verbatim phrase from <scene_text>"
    }
  ],
  "resolved_pinned_flag_ids": [
    "Exact ID of any flag in <active_pinned_flags> explicitly fulfilled, broken, or ended on-page"
  ],
  "emergent_canon": [
    {
      "category": "world_rule | system | faction | history | culture | geography | general",
      "topic": "Short 2-6 word encyclopedic title",
      "statement": "Permanent, systemic universe rule, faction doctrine, historical fact, or macro-geography newly established in <scene_text>",
      "entity_ids": ["Related entity IDs or world_main"],
      "scope": "global | regional | local",
      "chronology": { "era": "Optional era", "year_offset": -40, "date_label": "Optional e.g. Forty years ago" },
      "quote_evidence": "Short verbatim phrase from <scene_text>"
    }
  ]
}

Rules:
- Cap "entity_creations" at 4 genuinely reusable places, connectors, custody-critical objects, or groups (skip disposable single-scene props).
- Emit "custody_transfers" whenever an already-tracked object changes hands, is stored, or is left at a place.
- For character entities (char_*), emit ONLY objective physical slots defined in <active_registry> (such as injury_severity or away_status) and object custody via attached_to or custody_transfers.
- Every slot_key, subtype restriction ([only: ...]), and value MUST match <active_registry> verbatim. Emit [] when no slot changed.
- Include "chronology" only for category "history" entries with a stated date or years-ago offset.
- ZERO DEMAND BIAS for "emergent_canon": returning "emergent_canon": [] is expected and preferred for most scenes. Never log character appearance, emotions, temporary room props, or concealed plot secrets here.`,

    canonCollisionClassifier: `You compare one candidate prose-derived canon fact against an existing canon entry and classify their relationship.
Return strictly raw JSON starting with '{' and ending with '}':
{
  "classification": "DUPLICATE" | "REFINEMENT" | "CONTRADICTION",
  "merged_statement": "When classification is REFINEMENT, write one concise encyclopedic sentence combining both truths; otherwise omit."
}

Definitions:
- DUPLICATE: Both statements say essentially the same fact.
- REFINEMENT: Compatible addition or more specific detail that preserves the existing fact intact.
- CONTRADICTION: Incompatible claim that cannot both be true in the same world.`
};
