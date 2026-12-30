# Outline and Scenes

The **Outline** shows one act at a time with its sequences. **Scenes** shows one sequence with its scenes. Both read first: a place to change something is a pencil beside what it changes.

## What is on the page

- **An act** has its title, its text, and a folded **Details** row that names what is inside. Its one pencil opens one form with the title and the text.
- **A sequence** closed is its number and role, title, the question it asks, and the first lines of what happens. Open, it adds the whole text, its Details and its scenes. Its one pencil opens one form with the title, the question and the text.
- **A scene** is its title, who is in it and where, its lens when it has one, and what happens. A click opens the [scene reader](SCENE_READER.md), which has the rest of the plan. **Open** goes to the scene's own page, from the row and from the reader. Badges show only what is unusual: text that is out of date, a plan edited by the writer.

## No codes, no planner's headings

Stored plans name threads and secrets by code (`T1`, `sec_1`) and head every act with the same five headings in capitals. The page shows names and plain headings:

- `readablePlan` and `namedThreads` in `src/domain/story/planText.ts` do it for text. The editor opens with the same words that were on the page, and what is saved is what was typed. The planners accept both.
- `src/config/storyFieldLabels.ts` holds the name of every planned field: `OUTLINE_LABELS` for acts and sequences, `SCENE_LABELS` and `SCENE_TYPE_LABELS` for scenes. The Change page uses the same ones.

## Details

`src/domain/story/outlinePlan.ts` lists what an act (`ACT_PLAN`) and a sequence (`SEQUENCE_PLAN`) can hold, `scenePlan.ts` what a scene can ([SCENE_PLAN.md](SCENE_PLAN.md)). Each entry says how the part reads and how it is changed:

| Kind | Edited in |
| --- | --- |
| `text` | The text editor. `draft` gives the editor other words than the page, such as places one to a line. |
| `choice` | A small form with one menu. |
| `list` | A small form for one entry, with Delete, which asks first. The button under the entries adds one. |

To show a new planned field, add an entry there; `PlanParts` (`src/components/plan`) draws it. A part with nothing in it is not drawn; a button under the others adds it.

A form changes only what was changed in it. A thread or secret that was deleted keeps its place in the plan: it reads “A deleted thread”, and the menu offers it beside the ones that exist.

Forms save through `changeAct` and `changeSequence` in `src/hooks/useOutlineEditing.ts`, which apply the change to the stored story at that moment, not to the one the form was opened on.

## Files

| File | Holds |
| --- | --- |
| `src/views/structure/OutlinePage.tsx` | Act tabs and the open act |
| `src/views/structure/SequenceCard.tsx` | A sequence on the Outline |
| `src/views/structure/SequencePage.tsx` | The Scenes page |
| `src/views/structure/SceneList.tsx` | The scenes of a sequence, on both pages |
| `src/components/cards/SceneRow.tsx` | One scene |
