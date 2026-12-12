# Act Architecture (Tier 2.1)

Tier 2.1 translates the Story Arc, Cast, World Lore, and Secret Vault into a concrete, form-driven act blueprint consumed by Bookends Spine and the Sequence Agent (Tier 3.1).

## 1. Shared-Prefix 5-Stage Context Funnel

`buildActSharedContext` (`src/domain/story/actPromptContext.ts`) builds a single identical Stages 1–4 prefix ending with `CACHE_POINT` for the **Act Agent**, **Act Reviewer**, and **Story-Aware Structural Surgical Editor**:

1. **Mission, Direction & Macro Lens:** `<overall_story_information>` (`<concept>`, `<heart_of_the_dilemma>`, `<status_quo>`, `<story_scale>`), `<author_direction>` (`<author_note>`, macro `<content_limits>`), `<genre_classification>`, macro `<tone_and_atmosphere>` (omitting prose-level `sensory_directive`), and `<strict_anti_patterns>`.
2. **Characters, Relationships & Thematic Engine:** `<active_character_profiles>` (Four-Corner traits, zero `vocal_cadence`, zero `deep_profile`), baseline `<character_relationships>`, `<story_arc>` (with `includeCornerRole: false` to prevent duplicate role badges), and `<narrative_threads>`.
3. **Canonical World & Series:** Deduplicated `<world_primer>` + `<relevant_lore>` (filtering out `Status Quo Setting` and `World Bible Setting`), plus Act-scoped `<series_planning>`.
4. **Payoff Ledger & Structural Scaffolding:** `<secret_vault>` (with cover stories, knowledge boundaries, reveal targets, and `<clue_schedule>`), `<story_destination>` (when Bookends outlining is enabled), `<story_form>`, and macro-only `<act_function_craft_guide>` (omitting scene-drafting prose essays).

## 2. Per-Act Output Schema

`actPlannerFormat` (`src/pipeline/plannerFormats.ts`) and `parseActsXmlFromResponse` (`src/pipeline/actsXmlParser.ts`) produce form-neutral per-act records (`Act` in `src/types/story.ts`) containing:

- `act_mandate`: 5 concrete causal headings.
- `opposition_and_counterpressure`: Off-stage adaptive opposition moves (or contrasting perspective for `craft: 'plain'` non-conflict forms).
- `world_building_developments`: Canonical geography, factions, and rules activated in the act.
- `knots`: 2–3 multi-thread collisions (`threads_involved`, `collision`, `irreversible_cost`).
- `setups_and_payoffs`: Seeded clues/promises (`plant`) and cashed-in/reframed turns (`payoff` with `expectation_vs_reality`).
- `relationship_shifts`: Target bond dynamics by the end of that act (`from`, `to`, `target_dynamic`, `catalyst`). Stored on each `Act` without mutating live `story.relationships`.
- `act_end_handoff`: Concrete `point_of_no_return` event and `thread_positions` for every active thread.

## 3. Zero-Boilerplate Validation & Surgical Repair

- `actsXmlParser.ts` never synthesizes missing acts or stock fallback mandates.
- `escalationValidationGate.ts` normalizes harmless markdown heading syntax only (`normalizeActHeadingFormatting`).
- `validateStructuralOutput` (`src/domain/validation/structuralReviewValidator.ts`) checks exact act count against `formOf(story)`, mandate headings, knots, setups/payoffs, handoff thread coverage, and premature `secret_vault` truth leaks.
- Both Structural Gate defects (when at least 1 act parsed) and Act Reviewer failures route into `runStructuralSurgicalLoop` (`src/pipeline/escalationStructuralSurgicalLoop.ts`), which supplies `<story_context>` to `PROMPTS.surgicalEditorStructural` so only defective `<act>` nodes are replaced or inserted via `<structural_edit>`.

## 4. Downstream Waterfall & Structure UI

- `formatActForDownstreamPlanners` renders all enriched per-act fields into Sequence Agent (`<act_descriptions>`) and Bookends Spine (`<acts>`), scrubbing unrevealed secrets whose `reveal_anchor.act_number > act.number`.
- `ActArchitecturePanel` (`src/components/cards/ActArchitecturePanel.tsx`) surfaces all per-act fields on the Structure screen (`StructureActSection.tsx`) with collapsible summary counts and inline editing.
