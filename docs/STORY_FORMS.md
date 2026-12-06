# Story Forms

A story form is the shape of a story: its acts, and the sequences inside each act. Until now that shape was fixed in code at 3 acts and 8 sequences split 2-4-2. The form makes it data, so a story can follow another shape.

This page covers the first step: the model, the helpers and the default form. Nothing changes for the writer yet. A story with no form behaves exactly as before.

## The model

`src/types/storyForm.ts`

```ts
StoryForm    { id, name, version: 1, chosen_by: 'writer' | 'model' | 'default', reason?, acts }
FormAct      { number, title, function, sequences }
FormSequence { number, title, function, role?, weight, pinned?, locked? }
```

- Sequence numbers run 1..N across the whole story, not per act.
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
| `formSequenceWeights(form)` | Length weights, in order |
| `normalizeStoryForm(raw)` | Renumbers and rescales weights to sum 1 |
| `storySequenceCount(story)`, `storyActCount(story)` | Shorthand over `formOf` |

`actForSequence`, `defaultSequenceFunction`, `normalizeSequences` and `parseSequencesXML` in `src/domain/story/structure.ts` take the form as a required argument.

## The guard

`tests/unit/story-form-literals.test.ts` fails when a file under `src` contains a fixed-shape literal such as "8 sequences" or "exactly 3 acts". Files not yet converted are in its `PENDING` list. When you convert one, remove it from the list; the test fails if a listed file is already clean, so the list cannot go stale.
