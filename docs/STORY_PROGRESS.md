# Story progress

One figure says how far a story is: the share of its scenes that are written. The Bookshelf, the Overview and Live Progress show the same one.

- **Written** means the scene has text, whoever wrote it. Autopilot goes by the same rule, so it never writes over a scene that has text.
- **All scenes** are those in the outline, plus an estimate for each sequence that has none yet. While part of it is an estimate the count says so: "3 of about 48 scenes".
- It is never 0% once a scene is written, and 100% only when nothing is missing.
- There are no other percentages. The cast, the arc, the outline and polishing are done or not, and say how much there is ("12 characters", "2 of 8 sequences have scenes").

## Live Progress, the Story tab

From the top: the figure, what runs now or what Autopilot would make next (press it to open that scene or screen), and one main button. Under it what the story is made of so far, the newest scene to read (or the newest character while there is no text), and the sequences by act.

A part shows once it has something to say. A new story starts with what comes next, without a figure of zero, and the sequences appear with the first name. The step a run is in and its time are in the header and are not repeated here.

What was done when is in the Author's Log, not here.

## The Audio tab

The same layout for the recordings. The figure is the share of written scenes that have a recording matching their text and voices; the bar also shows the part of the scene that is being recorded. Under it how many characters have a voice (opens the Cast page) and the voice engine (opens its settings). Then the written scenes by sequence: one that is ready plays from here, any other opens its page.

A tile says why a scene is not ready: not recorded, the text has changed, a voice has changed, or it failed. Why it failed is at the top once the scene is next, and is kept until the next run.

## The All steps tab

Every step in the order it runs. See `docs/STORY_STEPS.md`.

## Sequences while they are planned

A long story's sequences are planned a few per call. Those that are ready are kept on the story as `sequence_draft` and show under their own names on Live Progress. If the run is cut short, the next one plans only the rest. They become the outline when the last one is there. A change to the acts, or a reset, drops them.

## Code

| Path | Holds |
| --- | --- |
| `src/domain/story/novelProgressEstimator.ts` | The figure and the count per sequence |
| `src/domain/story/storySteps.ts` | Cast, arc, outline and polishing |
| `src/domain/story/partTitles.ts` | `actHeading`, `sequenceTitle`: the number is said once |
| `src/pipeline/autopilotNextWork.ts` | `describeNextWork` |
| `src/hooks/useStoryProgress.ts` | All of it for Live Progress |
| `src/domain/story/audioProgress.ts` | The figure and the scenes of the Audio tab, and what a recording is at |
| `src/views/pipeline/PipelineHero.tsx` | The top of both tabs: figure, now or next, one button |
| `src/pipeline/sequenceDraft.ts` | Keeping and picking up planned sequences |

Tests: `tests/unit/story-progress.test.tsx`, `tests/unit/audio-progress.test.ts`, `tests/unit/views-pipeline.test.tsx`, `tests/unit/sequence-draft.test.ts`.
