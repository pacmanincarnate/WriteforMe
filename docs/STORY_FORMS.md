# Story Forms

A story form is the shape of a story: its acts, and the sequences inside each act. Until now that shape was fixed in code at 3 acts and 8 sequences split 2-4-2. The form makes it data, so a story can follow another shape.

A story with no form uses the default form, which is the old shape. The writer picks another on the New Story page, from the bank of forms; the planners follow whichever form a story carries.

## The model

`src/types/storyForm.ts`

```ts
StoryForm    { id, name, version: 1, chosen_by: 'writer' | 'model' | 'default', reason?,
               description?, planner_note?, craft?: 'plain', acts }
FormAct      { number, title, function, sequences }
FormSequence { number, title, function, guidance?, role?, weight, pinned?, locked? }
```

- Sequence numbers run 1..N across the whole story, not per act.
- `function` is the short name of what the sequence does. `guidance` is one line on how to deliver it.
- `weight` is the sequence's share of the story's length. Weights sum to 1.
- `role` marks a turning point: `status_quo`, `inciting`, `lock_in`, `midpoint`, `low_point`, `climax`, `resolution`. A role names one sequence of a form, and roles come in that order. Code that used to say "sequence 4" or "sequence 8" asks for a role instead.
- `description` is what the picker shows under the form's name. `planner_note` is what the planners must know that the beats do not say; it is printed in `<story_form>` as `<form_note>`.
- `craft: 'plain'` marks a form that is not built on rising conflict: see "Forms without conflict" below.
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
| `formSequenceBatches(form)` | The planner calls a form needs: single pass for compact short forms (`<= 5`), else act-by-act with Midpoint-aware sub-act splits (`<= 3` per call) |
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
| `<sequence_form_guide>` | `formatSequenceFormGuideXml(form, batch)` | Dedicated per-form author craft guidance for all 15 bank forms (with role/position fallback for `blank_board` and custom/saved forms), scoped to the active sequence batch |
| `<sequence_craft_elevation_guide>` | `formatSequenceCraftGuideXml(form)` | Legacy craft entry per sequence (retained for scene-craft resolution and backward compatibility) |
| `<output_format_description>` | `src/pipeline/plannerFormats.ts` | The acts or sequences to return, counted and listed from the form |

The per-form sequence guides live in `src/config/storyFormSequenceGuides.ts` (`storyFormGuidesClassic.ts` and `storyFormGuidesGenre.ts`). When active secrets exist in `secret_vault`, `planSequenceBatches` in `src/domain/story/sequencePromptContext.ts` also splits batches before each secret's reveal sequence so pre-reveal planning stays blind to the hidden truth.

The first three are in `src/domain/story/formPrompt.ts`. The system prompts (`actAgent`, `actReview`, `sequenceAgent`, `sequenceReview` in `src/prompts/tiers/structure.ts`) tell the model to follow `<story_form>` and hold no counts.

### Phases and craft slots

The craft text was written for eight sequences. A form of any size borrows it through four phases:

| Phase | Ends on | Act function |
| --- | --- | --- |
| setup | the `lock_in` sequence, else the `inciting` one | `ACT_1` |
| rising | the `midpoint` sequence | `ACT_2A` |
| falling | the `low_point` sequence | `ACT_2B` |
| closing | the last sequence | `ACT_3` |

A form without a role falls back to its act breaks, then to quarters (`formPhaseEnds`). Each phase has two craft slots: one for the sequences that build it, one for the sequence that ends it. `formCraftSlot(form, n)` gives the slot, 1 to 8. For the default form the slot is the sequence's own number, so its craft text is unchanged.

### Act & sub-act batching (`<= 3` sequences per call)

Asking one reply to plan an entire novel's sequences dilutes focus and risks truncation on local models. `SHORT_FORM_SINGLE_PASS_MAX` (5) and `MAX_SEQUENCES_PER_BATCH` (3) in `src/config/storyForms.ts` govern how `formSequenceBatches(form)` and `planSequenceBatches(form, story)` divide work:

- Compact short forms (`<= 5` sequences with zero active secrets: Short Story, Freytag's Pyramid, Kishōtenketsu, Blank Board) plan in one pass.
- Multi-act forms (`> 5` sequences) always plan along act boundaries, even with zero secrets. Oversized acts (`> 3` sequences) split cleanly right after an interior `midpoint` role when both sides hold at least 2 sequences (turning default Eight Sequences `2-4-2` into `2-2-2-2`: Act 1, Act 2A, Act 2B, Act 3), or divide evenly without 1-sequence orphans. Active `secret_vault` reveals split further right before each reveal sequence, re-indexing `Part X of Y` metadata per act.
- **Focused missions (`src/pipeline/sequenceBatchMission.ts`):** Each call receives a role-and-sub-act-aware `<batch_mission>` (Generator/Surgical) or `<review_mission>` (Reviewer) strictly after `CACHE_POINT`, sharpening phase priorities and guarding non-final sub-act batches against false-FAIL demands for the parent act's closing Point of No Return.
- **Active-act & horizon focus:** Inside `<act_descriptions>`, the active act shows full detail (`focus="active"`), completed acts compact to earlier plants and handoffs (`focus="completed"`), and upcoming acts compact to payoff signposts and future Points of No Return (`focus="horizon"`).
- **Cross-act cache & coherence:** Batch-scoped `<story_scale>` and Bookends blocks sit after `<narrative_threads>` so Tiers 1–2 remain byte-identical across batches; `<sequences_already_planned>` preserves full `<starting_state>` and `<characters_in_focus>` on the immediately preceding sequence; and `auditSequencePlanCoherence(..., { plannedBefore })` catches cross-act duplication, rewinds, and stale seam restarts.
- **Per-act re-weaving:** Each act section in the Outline offers **Re-weave Act N sequences** (`generateSequences(..., { onlyActNumber })`), preserving sequences, scenes, beats, and prose from earlier acts while taking a History restore point before clearing Act `N` onward.
- The series ending contract is checked on the call that holds the last sequence.

### Repair of cut-off replies

`ensureActOutputCompleteness` and `ensureSequenceOutputCompleteness` (`src/domain/validation/completenessNormalizers.ts`) fill what a cut-off reply left out. Both read the form from the story they are given: acts are filled by position (opening, middle, last) and sequences by craft slot, with the number, act, title and function of the form.

### Forms without conflict

The craft guides teach escalation, opposition and a lowest point. A form marked `craft: 'plain'` (Kishōtenketsu) gets none of that: `formatActFunctionGuideXml` and `formatSequenceCraftGuideXml` return nothing, and a scene is given `<active_sequence_function>` with the beat's own function, its guidance and the form's note in place of `<active_act_function>` and `<active_sequence_craft>`.

## The bank

`STORY_FORM_BANK` in `src/config/storyFormBank.ts` holds every form a new story can start from, in three groups. `bankStoryForm(id)` returns one.

| Group | Forms (sequences) |
| --- | --- |
| Classic | Eight Sequences (8, the default), Three-Act Structure (8), The Hero's Journey (12), Story Circle (8, four acts), Seven-Point Structure (7), Screenplay Beat Sheet (15), Freytag's Pyramid (5), Fichtean Curve (6), Kishōtenketsu (4, four acts) |
| Genre | Romance Arc (12), Mystery (10), Thriller (9), Tragedy (7) |
| Short Forms | Short Story (5), Serial Episode (6) |

To add a form, add an entry to the file. A beat is `[title, guidance, role?]`; one beat is one sequence, and beats share the length evenly. `tests/unit/story-form-bank.test.ts` checks every entry: inside the limits, one sequence per role, roles in story order, the last sequence is the `resolution`, and the phases, Bookends fixed points and secret slots all land inside the form.

Roles are how the rest of the app finds its way in a form it has never seen, so give a new form the ones it has. A form that opens in trouble (Fichtean Curve, Mystery, Short Story) has no `status_quo`: its first sequence is the `inciting` one, and Bookends then skips the ordinary-life directive.

### Picking a form

New Story has one field, `Story form: <name>` (`StoryFormField` in `src/views/setup/StoryFormPicker.tsx`), which defaults to `Automatic` (`'auto'`). It opens a dialog: the bank on the left, the acts and beats of the form in hand on the right, and one button that uses it. On a phone the list is a menu above the form. Closing the dialog changes nothing.

The picked id is kept in the setup draft (`inputStoryForm`, `'auto'` by default) and `createStoryEntityFromSetup` copies the chosen form onto the new story with `chosen_by: 'writer'` when the writer picks a specific form (including `Eight Sequences`), or sets `form_choice: 'auto'` when left on `Automatic`.

### Automatic

The first row of the picker is `Automatic`, and it is the default for new stories. It stores `inputStoryForm: 'auto'`, and the new story gets `form_choice: 'auto'` and no form until initialization.

During `initStory`, right after Tier 0.1 Conceptual Development finishes (and before Tier 0.2 interviews, Series Architect, and Tier 1.1 Story Arc), `chooseStoryForm` (`src/pipeline/storyFormChoice.ts`) makes one short call, logged as "Story Form Chooser". `generateActsAndSequences` also calls `chooseStoryForm` as an idempotent fallback for older stories that still carry `form_choice: 'auto'` with no form. The model is shown the concept, central dilemma, status quo, genre classification, tone and atmosphere, writing style, authorial persona, cast overview, story scale, author direction, optional story arc, and the whole bank (`formatFormBankXml` with `<form_note>`), and returns a form id and a one-sentence reason (`parseFormChoice`). The form is copied onto the story with `chosen_by: 'model'` and the reason, and a toast names it.

- The writer's pick wins: a story that has a form is never asked about.
- It is asked once. Re-planning the acts keeps the form the story has.
- Two unusable replies leave the story on the default form, with a warning toast.
- The prompt is `storyFormChooser` in `src/prompts/tiers/storyForm.ts`, editable under Settings, Prompts.

Outline shows the name of the story's form under its title (`StoryFormName`), followed by the reason when the form was picked automatically.

## Fixed and locked beats

Two marks on a `FormSequence` let the writer hold part of the outline still. Both are set through `src/domain/story/formEdit.ts`, which returns a new form each time; `withStoryForm(story, form)` stores it, and gives a story on the default form its own copy the first time.

| Mark | Set with | What the planners do |
| --- | --- | --- |
| `pinned` | `pinFormBeat(form, n, text)` | The writer's own words for what happens in the sequence. `<story_form>` prints it as `<fixed_by_author>` and adds `<author_fixed_points>`, which tells every planner and critic that the event happens in that sequence as written. Bookends reads the same block. |
| `locked` | `lockFormSequence(form, n, locked)` | A sequence that already has a plan keeps it. `planFormSequences` shows the model the locked plans in `<sequences_locked_by_author>`, asks it to plan around them, and puts the stored plan back whatever it returns. |

- A fixed point is kept to `PINNED_BEAT_MAX_CHARS` characters: it is a beat, not a scene.
- A locked sequence with no plan yet is planned like any other.
- Locking keeps the sequence plan. A re-weave still clears the scenes and prose under every sequence, as before.
- They are set on the Board, from a column header: see `docs/STORY_BOARD.md`.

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

## Your own forms

A shape changed on the Board (see "Changing the shape" in `docs/STORY_BOARD.md`) is
called Custom Form until it is saved. **Save Form** on the board asks for a name and keeps the
shape for new stories; the story's own copy takes that name. A saved form holds the acts and
sequences only, not what one story fixed or locked.

Saved forms are listed first in the New Story picker, under "Saved", and are read act by act
like any other. **Delete Form** is far left in the picker's footer and can be undone until the
picker closes. Deleting a form changes no story: each story carries its own copy.

They live in local storage (`STORAGE_KEYS.savedStoryForms`), at most
`SAVED_STORY_FORMS_MAX`, with ids that start with `saved_`. They are not offered to the model
under Automatic.

Code: `src/domain/story/savedForms.ts`, `src/services/storage/savedStoryForms.ts`
(`storyFormById` is the one lookup for a picked form), `src/views/board/SaveFormButton.tsx`,
`src/views/setup/StoryFormPicker.tsx`.
