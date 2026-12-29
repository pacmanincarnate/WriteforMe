# Story Ideas

New Story offers a **Story Ideas** dialog under the Concept field. Opening it deals 6 distinct premise cards built from guided genre, mood, theme, plot-free author-voice, and dramatic-hook matching.

## How an idea is built

1. **Genre and sub-genre:** Picks a primary genre (or uses the writer's Genre filter) and a sub-genre, allowing a 10% guided cross-genre blend with related genres. Cross-genre picks skip rigid historical eras, contemporary-only tropes/sports, standalone literary forms, and narrow young-cast labels (`PREMISE_CROSS_GENRE_BLOCKED_SUBGENRES`).
2. **Mood and shade:** Picks a primary mood weighted toward `PREMISE_GUIDE[genre].m`, hard-excluding `PREMISE_GUIDE[genre].x` and any mood marked incompatible with the sub-genre in `premiseFit.json`. Shades are drawn strictly from the chosen mood's own family (never bled across unrelated moods) and avoid echoing words already in the sub-genre.
3. **Compatible themes:** Rolls 1–2 themes filtered against the mood, sub-genre era/tone, young-cast rules, and mutual-exclusion pairs (`PREMISE_THEME_CONFLICT_PAIRS`).
4. **Genre-gated, theme-matched hook:** Filters `PREMISE_HOOKS` to situations compatible with the primary genre (restricted strictly to the selected Genre filter when filtered, relaxing only if empty), excludes sub-genre misfits via `premiseFit.json`, and prioritizes fresh hooks matching at least one rolled theme group before relaxing constraints.
5. **Grammar-checked, hook-anchored title:** Combines each hook's unique anchor noun and motif phrase with genre-tuned title frames (`src/domain/story/premiseTitles.ts`), rejecting awkward leading prepositions, compound/visceral title adjectives, doubled words, and repeated `of` phrases.
6. **Format-aware lens and plot-free author voices:** Picks POV and tense honoring format-constraining sub-genres (`Epistolary*`, `Found Footage`, `Mockumentary`, `Stream of Consciousness`, `Unreliable Narrator Thriller`, `True-Crime Style`, `Novel in Stories`, `Fragmentary Novel`). Picks two published author influences whose `tone`/`density`/`stance` register tags match the mood and do not clash with each other (`dark` never pairs with `light`; `spare` never pairs with `ornate`), using refined primary-genre routing plus separate `subTags` (`Paranormal`, `Gothic`, `Drama`, `Weird`, `Dystopian`, `Mythic`).
7. **Natural phrasing:** Formats non-adjective moods (`Dread`, `Sensory & lush`), proper-case themes, `&`-safe theme joins, and noun/era-aware sub-genre phrases (`src/domain/story/premisePhrasing.ts`) into 5 varied logline templates without changing any keys in `premiseFit.json`.

## Fit table

A genre is too coarse to match a hook: both a Serial Killer Thriller and a Techno-Thriller are thrillers, but only one suits a grieving synthetic mind. `src/config/premiseFit.json` records, for each of the 828 sub-genres, which of the 109 hooks and 32 moods do not suit it. The generator reads it; nothing is sent to a model while the app runs.

- Two decision models scored every pair once and the scores were averaged. Hooks below 0.45 and moods below 0.30 are marked as misfits, about 36% and 10% of all pairs (15% of the hooks its own genre allows).
- In a blind reading of 100 ideas dealt with and 100 without the table, clashing ideas fell from 23 to 8. The labels were one reader's judgement.
- A pair the table does not know counts as a fit, so a new hook or sub-genre works before it is judged. A unit test then asks for a rebuild.
- If a deal has already used every fitting hook, a fresh loose one is dealt instead of a repeat (about 1 in 1,500 cards, Erotica only).

After adding or changing a sub-genre, hook or mood, run `OPENROUTER_API_KEY=... node scripts/build-premise-fit.mjs`. It judges only what is missing, for about a cent per addition; `--check` lists the gap for free and `--all` starts over for about $0.40. It identifies a hook by its motif phrase, so motifs must be unique.

## Author voice rules

Every entry in `src/config/premiseAuthors.ts` holds exactly **two sentences of pure prose craft** (voice/diction/rhythm, then craft/dialogue/subtext) plus orthogonal `tone`, `density`, and `stance` tags. Entries contain zero plot, setting, era, character-type, trope, POV, tense, or format directives so Author's Note never contradicts generated plot points or Narrative Lens.

- Picker cards show `voiceSummary` (`A meets B`) and the lead author's first sentence (`craftHint`).
- `Author's Note` presents primary/secondary framing (`Voice inspired by A, edged with B.`) followed by both plot-free sentences from each author.
- `styleSeed.authorial_triangulation` keeps the concise `A meets B` pair for downstream `<tone_lock>` and `story.style`.

## Guardrails

- **Batch uniqueness:** All 6 dealt cards use distinct sub-genres, hooks, lead authors, and titles; unfiltered deals spread across distinct primary genres.
- **Content Dial:** Unfiltered deals exclude `Erotica` and extreme splatter sub-genres unless the Content Dial is set to `Unflinching`. When set to `Restrained`, `Erotica` is omitted from the Genre filter and `Steamy` moods are suppressed.
- **Young casts:** Sub-genres led by children or teenagers (`PREMISE_YOUNG_CAST_SUBGENRES`) are never dealt as `Erotica` or with a `Steamy` or `Romantic` mood, and sexual ideas never take a childhood theme or a pupil hook. The rules are in `src/domain/story/premiseAgeRules.ts`; add a new school or teen sub-genre, theme or hook to the matching list in `premiseTaxonomy.ts`.
- **Audio Drama:** When Writing Mode is `Audio Drama`, prose POV and tense are omitted from both the cards and the populated Author's Note.

## What picking a card fills

Selecting a card closes the dialog and populates three editable fields on New Story. If any of them held text, a message with **Undo** brings it back (`src/hooks/useIdeaPick.ts`); Undo is refused once the fields have been changed since.

- **Story Title:** Genre-framed title anchored to the premise's hook.
- **Concept:** Varied, grammar-polished pitch weaving mood, sub-genre, themes, and the dramatic situation hook.
- **Author's Note:** `Authorial Voice:` only, with primary/secondary framing and both plot-free sentences from each author (`Tone & Mood` lives in `Concept`, and `POV`/`Tense` are seeded directly into `story.style` so editing them later never creates stale free-text contradictions).

## Code

- `src/config/premiseTaxonomy.ts`, `src/config/premiseAuthors.ts`, `src/config/premiseHooks.ts`, `src/config/premiseRules.ts`, `src/config/premiseCasing.ts`, `src/config/premiseSubGenrePhrases.ts`
- `src/config/premiseFit.json` (generated), `src/domain/story/premiseFit.ts`, `scripts/build-premise-fit.mjs`
- `src/domain/story/premiseCompatibility.ts`, `src/domain/story/premisePhrasing.ts`, `src/domain/story/premisePickers.ts`
- `src/domain/story/premiseGenerator.ts`, `src/domain/story/premiseTitles.ts`, `src/domain/story/premiseAgeRules.ts`
- `src/views/setup/StoryIdeaPicker.tsx`, `src/views/setup/SetupView.tsx`
- `tests/unit/domain-premise-generator.test.ts`, `tests/unit/views-story-idea-picker.test.tsx`
