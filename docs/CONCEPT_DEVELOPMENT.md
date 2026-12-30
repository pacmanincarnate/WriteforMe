# Conceptual development

When a new story starts, the Concept step turns the author's premise, notes and any uploaded world notes into the book's creative foundation: voice, genre engine, prose guardrails, central dilemma, core cast, opening status quo, starting relationships and initial world memory seeds.

Rather than asking one call to emit over a hundred nested fields at once, the step runs in **three sequential, focused calls** for every provider (local and cloud):

| Pass | Log name | What it creates |
| --- | --- | --- |
| 1 of 3 | `Conceptual Development (1/3 - Voice & Premise)` | Authorial persona, pacing and dialogue rules, craft anti-patterns, genre classification, tone and atmosphere, writing style, inviolable premise pillars, and the central human dilemma. |
| 2 of 3 | `Conceptual Development (2/3 - Core Ensemble)` | The four-corner ensemble (`C1`–`C4`) and grounded everyday supporting cast (`C5`–`C6`), calibrated to Pass 1's genre, tone, premise pillars, and central dilemma (plus `<name_bank>` and `<returning_cast>` when present). |
| 3 of 3 | `Conceptual Development (3/3 - World & Ties)` | The lived-in pre-inciting `<status_quo>` starring Pass 2's named cast, the `<relationship_matrix>` across their exact IDs, plus `<initial_places>`, `<initial_season>`, and `<tracking_slots>`. |

Building the cast before the opening status quo eliminates the seam where the opening setting invents unnamed placeholders that do not match the cast: Pass 3 drops the exact named ensemble into their anchor locations and maps their initial relationships in the same pass.

## Clarity and cache reuse

Each pass runs as an independent single-turn call so earlier task schemas, style instructions, or `<name_bank>` lists never clutter later passes. At the same time, all three passes reuse the cached start of the prompt:

1. **Shared system prompt:** `PROMPTS.conceptualDevelopment` stays byte-identical across all three passes and any retry.
2. **Frozen story prefix (`CACHE_POINT`):** `<story_scale>`, `<narration_lock>`, optional `<tone_lock>`, optional format guidance, series/serial context, `<concept>`, `<author_direction>`, `<story_form>`, `<world_primer>`, and `<relevant_lore>` sit in fixed order (`CONCEPT_SECTION_TIERS`) ahead of `CACHE_POINT`. Anthropic and OpenRouter mark that boundary explicitly; KoboldCPP, Basalt, Gemini, OpenAI and DeepSeek match it automatically.
3. **Monotonic handoff:** Pass 2 and Pass 3 both place Pass 1's distilled `<established_story_direction>` immediately after `CACHE_POINT`, so local KV caches and auto-caching cloud APIs reuse `system + frozen prefix + direction` from Pass 2 into Pass 3 without re-prefilling.
4. **Scoped resources:** `<name_bank>` is sent only in Pass 2; `<available_tracking_slots>` is sent only in Pass 3.

All three calls group under `Concept` in the pipeline steps and `Conceptual Development` in the usage summary.

## Targeted retries and merging

Each pass checks its own output before the next pass runs:

- If Pass 1 returns no core directional tags, only Pass 1 retries once.
- If a sequel's lead (`C1`) is not in `<returning_cast>`, only Pass 2 retries (`2/3 - Series Lead Retry`).
- If Pass 2 returns fewer than two characters, targeted cast recovery runs before Pass 3 so Pass 3 still receives a real ensemble.
- If Pass 3 returns neither `<status_quo>` nor `<relationship_matrix>`, only Pass 3 retries once.

`mergeConceptPassOutputs()` extracts each pass's owned tags into one canonical `<response>` payload so downstream cast parsing, relationship parsing, upstream entity audits, interviews, and memory seeding read the exact same shape as before.

## Editable prompts

All four prompts can be edited under **Settings > Prompts > The idea**:

- `Concept, shared rules` (`conceptualDevelopment`)
- `Concept, voice and premise` (`conceptDirectionTask`)
- `Concept, cast` (`conceptEnsembleTask`)
- `Concept, world and ties` (`conceptWorldAndWebTask`)

## Code

| Part | File |
| --- | --- |
| Shared system prompt & 3 pass task prompts | `src/prompts/tiers/concept.ts` |
| Editable prompt catalog | `src/prompts/promptCatalog.ts` |
| Cache tier order | `src/domain/prompt/cacheLayout.ts` (`CONCEPT_SECTION_TIERS`) |
| Pure prefix, handoff, pass builders & tag-scoped merger | `src/pipeline/initStoryConceptBuilders.ts` |
| 3-round orchestrator & targeted retries | `src/pipeline/initStoryConceptPrompt.ts` |
| Fallback cast/status-quo recovery | `src/pipeline/initStoryConceptRecovery.ts` |
| Tests | `tests/unit/concept-three-round-pipeline.test.ts` |
