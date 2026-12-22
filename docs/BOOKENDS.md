# Bookends outline

An outline is normally planned front to back: three acts in one call, eight sequences in one call,
then the scenes of each sequence as the story reaches it. Nothing in that plan names a place the
story is going, so scenes can be sound one by one and aimless together.

With bookends on, the ends of the story are fixed before its middle, and every planner below is
told where the story is heading. It is an experiment and is off by default.

The front bookend is not the first scene. It is the **first turn**: the event that breaks the status
quo and opens sequence 2. Sequence 1 is left unanchored so the world, the routines and what there is
to lose can be built before anything breaks. (The first version anchored sequence 1 too, and its
outlines ran straight into the plot.)

## Where it is

Settings, Pipeline: **Bookends Outline**.

The switch is read when acts and sequences are planned. The story then remembers how it was
planned, so turning the switch off later does not change a story that is already outlined. Planning
the acts again with the switch off removes the story's bookends.


## Other story forms

The sequence numbers on this page are those of the default form. For any other form the fixed points come from `bookendsShape(formOf(story))` in `src/domain/story/bookends.ts`:

| Fixed point | Sequence |
| --- | --- |
| First turn | opens the form's `inciting` sequence; without one, the sequence after `status_quo`, else the second |
| Midpoint | closes the form's `midpoint` sequence; without one, the middle of what follows the first turn |
| Closing scene | closes the last sequence |

Every sequence before the first turn is the status quo and is not anchored. A form whose first sequence is the first turn has no status quo sequence. The anchoring order is both ends, the midpoint, then inward in pairs. Each bookends call is sent `<story_form>` and `<fixed_points>`. See `docs/STORY_FORMS.md`.

## What it changes

| Step | Front to back | Bookends |
| --- | --- | --- |
| Before the acts | nothing | One call fixes the **closing scene**, then the **first turn**, then the **midpoint**, each as an event with what is at stake and what it closes off for good. |
| Acts | planned from the arc | also shown the three fixed points and told to build toward them. |
| Before the sequences | nothing | Four short calls anchor where sequences 2 to 8 open and close, in the order 8 and 2, then 4, then 7 and 3, then 6 and 5. Each call sees the anchors fixed before it. Sequence 1 is not anchored. |
| Sequences | all eight in one call | the same call and the same reviewer, held to the anchors. Sequence 1 is told to take its time and stop on the threshold of the first turn. |
| Scenes of a sequence | planned in order | from sequence 2 on, the planner states the last scene's event, then the first scene's, then fills the scenes forward between them. It is shown the book's closing scene and the next fixed point ahead, and each scene's goal says how it moves toward that point. Sequence 1 is shown only the first turn and told to build the world it will put at risk. |

Scenes are still planned one sequence at a time, after the sequence before it is written. There is
no beat plan, and the Writer is not shown the destination.

Five extra calls per outline, all short. Nothing is added per scene.

## When a call fails

Each bookends call is asked twice. If no ending comes, a warning is shown and the story is outlined
front to back. If a round of sequence anchors fails, the rounds after it are skipped and the
sequence planner is held to the anchors that were made.

## Not done

- The fixed points are not shown anywhere in the app. They are in the story file under `bookends`
  and in the Author's Log, in the calls named "Bookends Destination" and "Bookends Anchors".
- A serial or a book in a series gets the same bookends as a single novel. The destination call is
  shown the series plan and held future-book secrets, and both destination and spine anchors are
  audited against `secret_vault` (retrying once on a premature or held-secret disclosure). Nothing
  checks the closing scene against the ending contract until the sequence planner's existing gate.
- Untested on local models. Filling a middle between two fixed ends is harder for a small model
  than continuing forward.

## Code

| Part | File |
| --- | --- |
| Types, reply readers, the blocks each planner is sent | `src/domain/story/bookends.ts` |
| The destination call and the anchor rounds | `src/pipeline/bookendPipeline.ts` |
| Where the planners read them | `src/domain/story/actPromptContext.ts`, `src/domain/story/sequencePromptContext.ts`, `src/domain/story/scenePromptContext.ts` |
| Prompts (editable under Settings, Prompts) | `src/prompts/tiers/bookendPrompts.ts` |
| The switch | `src/stores/useFeatureOptionsStore.ts`, `src/views/settings/SettingsFeatureOptions.tsx` |
| Tests | `tests/unit/bookends.test.ts` |
