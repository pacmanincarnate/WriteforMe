# Story Ideas

New Story offers a **Story Ideas** modal (`Need Inspiration? Browse Story Ideas`) above the Concept field. Opening it deals 6 distinct premise cards built from guided genre, mood, theme, author-voice, and dramatic-hook matching.

## How an idea is built

1. **Genre and sub-genre:** Picks a primary genre (or uses the writer's Genre filter) and a sub-genre, allowing a 10% guided cross-genre blend with related genres.
2. **Themes and mood:** Rolls 1–2 themes and a primary mood + shade weighted toward the genre's affinity profile (`PREMISE_GUIDE`).
3. **Genre-gated, theme-weighted hook:** Filters `PREMISE_HOOKS` to dramatic situations compatible with the primary genre or sub-genre parent, then weights candidates toward the rolled theme groups so the situation fits both the world's rules and its thematic focus.
4. **Hook-anchored title:** Combines each hook's concrete anchor noun and motif phrase with genre-tuned title frames and mood shades (`src/domain/story/premiseTitles.ts`), deduplicated across the 6 cards.
5. **Authorial triangulation and lens:** Picks two published author influences matching the genre/sub-genre, plus a long-form POV and tense (First person, Third-person limited, Multiple third-person limited, Multiple first-person, or Third-person omniscient; Past or Present).

## Guardrails

- **Batch uniqueness:** All 6 dealt cards use distinct sub-genres, hooks, and lead authors; unfiltered deals spread across distinct primary genres.
- **Content Dial:** Unfiltered deals exclude `Erotica` and extreme splatter sub-genres unless the Content Dial is set to `Unflinching`. When set to `Restrained`, `Erotica` is omitted from the Genre filter and `Steamy` moods are suppressed.
- **Audio Drama:** When Writing Mode is `Audio Drama`, prose POV and tense are omitted from both the cards and the populated Author's Note.

## What picking a card fills

Selecting a card closes the dialog and populates three editable fields on New Story:

- **Story Title:** Genre-framed title anchored to the premise's hook.
- **Concept:** Mood, sub-genre, themes, and the dramatic situation hook.
- **Author's Note:** Tone/mood shades, narrative lens (when not Audio Drama), and the paired authorial voice with concise craft notes.

## Code

- `src/config/premiseTaxonomy.ts`, `src/config/premiseAuthors.ts`, `src/config/premiseHooks.ts`
- `src/domain/story/premiseGenerator.ts`, `src/domain/story/premiseTitles.ts`
- `src/views/setup/StoryIdeaPicker.tsx`, `src/views/setup/SetupView.tsx`
- `tests/unit/domain-premise-generator.test.ts`, `tests/unit/views-story-idea-picker.test.tsx`
