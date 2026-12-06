# Story Forms

A story form is the shape of a story: its acts, and the sequences inside each act. Until now that shape was fixed in code at 3 acts and 8 sequences split 2-4-2. The form makes it data, so a story can follow another shape.

A story with no form uses the default form, which is the old shape. The writer cannot pick another form yet; the planners already follow whichever form a story carries.

## The model

`src/types/storyForm.ts`

```ts
StoryForm    { id, name, version: 1, chosen_by: 'writer' | 'model' | 'default', reason?, acts }
FormAct      { number, title, function, sequences }
FormSequence { number, title, function, guidance?, role?, weight, pinned?, locked? }
```

- Sequence numbers run 1..N across the whole story, not per act.
- `function` is the short name of what the sequence does. `guidance` is one line on how to deliver it.
- `weight` is the sequence's share of the story's length. Weights sum to 1.
- `role` marks a turning point: `status_quo`, `inciting`, `midpoint`, `low_point`, `climax`, `resolution`. Code that used to say "sequence 4" or "sequence 8" asks for a role instead.
- The form is a copy stored on the story (`story.form`). Editing the bank later does not change a story already planned.

## Rules

1. Read the form only through `formOf(story)` from `src/domain/story/form.ts`. It returns `DEFAULT_STORY_FORM` when the story has none or the stored one is invalid. Never read `story.form` directly.
2. Do not write a fixed count. Use `formSequenceCount`, `formActCount`, `storySequenceCount`, `storyActCount`.
3. Do not write a fixed sequence number. Use `formSequenceWithRole(form, role)`, `formActForSequence(form, n)` or `isFinalActSequence(form, n)`.
4. One sequence in the form is one sequence in the story. Storage keys (`story.scenes[seqIndex]`, prose `${seq}-${idx}`) are unchanged.
5. Limits are in `STORY_FORM_LIMITS`: up to 5 acts, 3 to 16 sequences.

## The default form

`DEFAULT_STORY_FORM` in `src/config/storyForms.ts`, id `eight_sequence`. It holds what was hardcoded: 3 acts, 8 sequences split 2-4-2, the old default sequence functions and the old length weights. Roles: 1 status quo, 2 inciting, 4 midpoint, 6 low point, 7 climax, 8 resolution.

## Helpers

| Helper | Gives |
| --- | --- |
| `formOf(story)` | The story's form, or the default |
| `formSequences(form)` | Every sequence, in order |
| `formSequenceCount`, `formActCount`, `formActSplit` | 8, 3, `[2, 4, 2]` for the default |
| `formSequence(form, n)` | Sequence `n`, or null |
| `formActForSequence(form, n)` | Act number of sequence `n`; past the end gives the last act |
| `formSequenceWithRole(form, role)` | The sequence with that role; `resolution` falls back to the last sequence |
| `isFinalActSequence(form, n)` | Whether `n` is in the last act |
| `formSequenceBatches(form)` | The planner calls a form needs: one, or one per act |
| `formSequenceWeights(form)` | Length weights, in order |
| `normalizeStoryForm(raw)` | Renumbers and rescales weights to sum 1 |
| `storySequenceCount(story)`, `storyActCount(story)` | Shorthand over `formOf` |

`actForSequence`, `defaultSequenceFunction`, `normalizeSequences` and `parseSequencesXML` in `src/domain/story/structure.ts` take the form as a required argument.

## How the planners read the form

The act planner, the sequence planner and their critics no longer name a shape. Each call carries the form:

| Block | From | Says |
| --- | --- | --- |
| `<story_form>` | `formatStoryFormXml(form)` | Every act, the sequences it holds, each sequence's function, guidance and pinned text |
| `<act_function_craft_guide>` | `formatActFunctionGuideXml(form)` | The four act functions, each scoped to the sequences of this form it covers |
| `<sequence_craft_elevation_guide>` | `formatSequenceCraftGuideXml(form)` | One craft entry per sequence, numbered by the form |
| `<output_format_description>` | `src/pipeline/plannerFormats.ts` | The acts or sequences to return, counted and listed from the form |

The first three are in `src/domain/story/formPrompt.ts`. The system prompts (`actAgent`, `actReview`, `sequenceAgent`, `sequenceReview` in `src/prompts/tiers/structure.ts`) tell the model to follow `<story_form>` and hold no counts.

### Phases and craft slots

The craft text was written for eight sequences. A form of any size borrows it through four phases:

| Phase | Ends on | Act function |
| --- | --- | --- |
| setup | the `inciting` sequence | `ACT_1` |
| rising | the `midpoint` sequence | `ACT_2A` |
| falling | the `low_point` sequence | `ACT_2B` |
| closing | the last sequence | `ACT_3` |

A form without a role falls back to its act breaks, then to quarters (`formPhaseEnds`). Each phase has two craft slots: one for the sequences that build it, one for the sequence that ends it. `formCraftSlot(form, n)` gives the slot, 1 to 8. For the default form the slot is the sequence's own number, so its craft text is unchanged.

### Long forms: one act per call

A reply can only hold so much. On a real model a fifteen-sequence plan ran out of room after nine sequences, three attempts in a row. So a form with more than `SEQUENCES_PER_PLANNER_CALL` sequences (8, in `src/config/storyForms.ts`) is planned one act per call. `formSequenceBatches(form)` gives the calls; `planFormSequences` in `src/pipeline/sequencePlanning.ts` runs them in order, for both the first outline and a re-weave.

- Each call asks for its own sequences only (`sequencePlannerFormat(form, batch)`), and the critic is told the rest of the story is absent on purpose (`sequenceReviewFormat(form, batch)`).
- A later call is shown `<sequences_already_planned>`: the title, dramatic question, objective, climax, ending hook and boundary guard of every sequence before it.
- The batch travels on the validation context as `sequence_batch`, so the parser, the repair and the count check all expect that batch and nothing else.
- The series ending contract is checked on the call that holds the last sequence.

The default form and every form of eight sequences or fewer are planned in one call, as before.

### Repair of cut-off replies

`ensureActOutputCompleteness` and `ensureSequenceOutputCompleteness` (`src/domain/validation/completenessNormalizers.ts`) fill what a cut-off reply left out. Both read the form from the story they are given: acts are filled by position (opening, middle, last) and sequences by craft slot, with the number, act, title and function of the form.

## What else follows the form

| Part | Reads | From |
| --- | --- | --- |
| Bookends | first turn, midpoint and anchoring order | `bookendsShape(form)` |
| Secrets | default reveal sequence and act, default clue sequences; numbers outside the form are pulled inside it | `formSecretDefaults(form)`, in `normalizeSecretVault` |
| Scene craft | `<active_act_function>` and `<active_sequence_craft>` for the scene in hand | `formatSceneCraftXml(form, ...)` |
| Series and serial | the sequence count when a story has no sequences yet | `storySequenceCount(story)` |

A story whose sequences no longer match its form, after one was inserted by hand, has its scene craft read by position as before.

## The guard

`tests/unit/story-form-literals.test.ts` fails when a file under `src` contains a fixed-shape literal such as "8 sequences" or "exactly 3 acts". Its `PENDING` list is empty: every file is converted. Do not add to it.
