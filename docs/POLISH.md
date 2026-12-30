# Polish

The page that reads the finished draft, finds weak passages and edits them. `view === 'editorial'`,
named by `VIEW_LABELS.editorial`. How an edit is made and checked is in
[EDITORIAL_HARNESS.md](EDITORIAL_HARNESS.md); this page is about what the author sees.

## What it shows

| Part | Says |
| --- | --- |
| Top card | What to polish (all written scenes or one), who reads and edits (the AI model, or the built-in checks), "Review only" and "Review and edit" |
| Result | "8 edits made, 2 weak passages", then one fold per scene with the old and the new words, "Why", and "Undo" or "Edit this passage" |
| Left as it was | Problems that ended without an edit, each with the reason |
| How each scene reads | What stands out in a scene. A scene with nothing to mention is not listed |
| Threads a reader may have lost | Clues and promises last touched long ago |
| The voice of the book | What the edits are matched to |
| Never change | A phrase, a scene or a kind of problem that no pass may edit |

- ", paid" stands beside the AI model only when one of the three roles runs on a service that charges
  (`usesChargedModel`). A local model or a command line login does not say it.
- While passages wait for an edit, "Edit all" is the black button and "Review and edit" is not.
- The built-in checks make the same edit every time, so "Try another edit" and "Try again" show only
  for the AI model.
- Waves, gates, scores and the log are in inspector mode only (`PolishInspector.tsx`).

## Words

`src/domain/editorial/polishReport.ts` turns the stored harness into the page: `buildPolishReport` for
the list, `polishOutcome` for the count, `whyDropped` for the reason an edit was not made,
`plainEditorialText` for codes and paragraph anchors inside model text. A problem's name is the `summary`
that `investigationRunner.ts` writes next to its analysis for the model; `POLISH_PROBLEM_KINDS` names the
kinds for passes stored without one. A new kind of problem needs an entry there, or it reads "A first-time
reader may stumble here".

## Where else it is opened from

The Overview shows "Polish" once every planned scene is written, and "Polish Scene" in a scene's menu
opens the page with that scene picked. Neither starts anything.

Tests: `polish-report`, `polish-undo`, `views-polish`, `domain-editorial`, `editorial-harness-safety` in
`tests/unit`. The long story in `tests/e2e/fixtures/longStory.mjs` has a full page for the overflow audit.
