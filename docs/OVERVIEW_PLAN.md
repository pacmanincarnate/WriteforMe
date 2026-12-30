# The plan on the Overview

Story arc, genre, tone, prose style, threads and character arcs, each a folded row that opens to
what the plan says. The pipeline stores these under names made for prompts (`counterforce_engine`,
`focalizer_bias`); the writer reads and edits them under plain ones.

| What | Where |
| --- | --- |
| The names of the parts | `src/config/storyFieldLabels.ts`. A requested change lists the parts under the same names (`directiveFields.ts`) |
| The sections | `src/views/dashboard/PlanSections.tsx`, each part a `PlanField` |
| "80,000 words planned. Sequence 4 is next: ..." | `lengthPlanSentence` in `src/domain/story/lengthPlan.ts` |
| Pinned facts | `src/views/dashboard/PinnedFacts.tsx`, stored in `memory.pinned_flags` |

- A part the story does not have is not shown; one the writer emptied stays, so it can be written again. To add a part, give it a name in `storyFieldLabels.ts`; the sections list whatever
  is there.
- Planning the arc again asks first, since it also replaces threads, character arcs and secrets, and takes a restore
  point, found under History.
- Codes (`T1`, tier numbers) show only in inspector mode.

## Where things stand

What people, places and things are like right now is on the World page, once (`src/views/lore/StoryNow.tsx`, built by
`buildStoryNow` in `src/domain/memory/storyNow.ts`).

- A state that has run out (`expires_at_day`) is left out, as it is from the scenes.
- Only what differs from the ordinary is said: `access_state: open` is not told, `access_state: sealed` reads "Sealed".
  A new slot reads as its key without underscores; give it a better name in `STATE_NAMES`, or add it to
  `SAID_BY_VALUE` when the value says it all.
- Where the notes disagree with themselves, a row offers the one change that settles it. What the health check finds
  beyond that (`analyzeMemoryHealth`) shows in inspector mode, since a writer has nothing to press for it.
- A missing key for embeddings is said in Settings, where it can be fixed.
