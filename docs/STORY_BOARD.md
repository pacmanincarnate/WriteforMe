# Board

The Board is the outline as a grid: one tab over from Outline, same story, nothing
stored twice.

- **Columns** are the sequences of the story's form (`docs/STORY_FORMS.md`), under their acts. A
  story that has only picked its form already has an empty board.
- **Rows** are plot threads, or points of view. The switch above the grid picks which.
- **Cards** are scenes. A card sits where its sequence and its row meet. A scene belongs to the
  first thread in its `active_thread_ids`; a scene with none goes in the last row.
- A sequence that still needs scenes shows its plan, as plain text: by thread,
  what the plan says each thread does there (`thread_storylines`). Without that, one line for
  the sequence sits in the top row under its header: its question, or, before the sequence is
  planned, what the author fixed there or the beat of the form. That line never adds a row.
  Long text is folded and a press unfolds the whole row. It stays beside scenes you start by
  hand and goes once none of them is only a title and the sequence has as many as it needs
  (`missingSceneCount`, Autopilot's own rule; `placeholders` from `buildStoryBoard`,
  `BoardPlaceholder.tsx`).
- The dot on a card is filled once the scene has prose. A card with a dashed edge has a title
  and no plan yet.
- A card opens the scene in the same reader the outline uses, so edits there save the same way,
  and **Write** opens it in Scenes.

## Where it lives

| Path | Holds |
| --- | --- |
| `src/domain/story/board.ts` | `buildStoryBoard(story, mode)`: acts, columns, lanes and cards. Pure. |
| `src/views/board/StoryBoardView.tsx` | Draws what the builder returns. No layout logic of its own. |
| `src/views/structure/OutlineViews.tsx` | Picks the board or the outline from `view`, on one set of props, so the shell mounts one component. |

The view id is `board` and its name is `VIEW_LABELS.board`.

## Arranging by hand

- **Drag a card** to another cell. A mouse drags once it moves; a finger drags after a short
  hold, so a swipe still scrolls the board. Escape cancels. In another sequence the scene goes
  last and both sequences renumber; in another row it takes that row's thread (first in
  `active_thread_ids`) or narrator. Beats and prose travel with it.
- **Alt and an arrow key** on a card move it one sequence or one row.
- The toast after a move has **Undo**, and a scene that is already written is marked as moved in
  the Writer. Giving a written scene a new narrator asks first, since its prose keeps the old
  voice.
- **The plus in a cell** starts a scene there and opens it with its title selected, ready to be
  typed over. Closed without a change, the scene is not kept. With a mouse the plus shows on hover; on a touch screen it shows in cells that still need a scene.

`src/domain/story/boardEdit.ts` holds the changes (`moveBoardScene`, `addBoardScene`,
`sceneInLane`); `src/views/board/useCardDrag.ts` the drag; `BoardLaneRow.tsx` a row.

## Plan the scenes you only titled

When the board holds scenes with a title and no plan (the dashed cards), **Plan N Scenes**
appears beside the row switch. It makes one call per sequence that holds any, so each call sees
the whole row: the sequence's plan, the scenes already planned, and the last scene before and
first scene after. The author's title, place, narrator and threads are kept; the reply sets only
`SCENE_FILL_FIELDS`. A reply that is cut short or misses a scene is followed by one more call
for the rest. A restore point is taken first and the toast has Undo.

Autopilot does the same when it reaches a sequence you started by hand, and also adds the scenes
the sequence still needs around yours: see [AUTOPILOT.md](AUTOPILOT.md).

`src/domain/story/sceneFill.ts` (which scenes, the prompt context, reading the reply),
`src/pipeline/sceneFill.ts` (`fillEmptyScenes`, `planAroundAuthorScenes`), prompt `sceneFiller` in
`src/prompts/tiers/storyBoard.ts`.

## Fix what must happen in a sequence

A column header opens its sequence (`src/views/board/BeatDialog.tsx`): what the form asks of the
beat, **What Must Happen** (the author's own words, up to 600 characters, which the planners
must deliver as written) and, once the sequence has a plan, **Lock Plan** (the plan is kept when
the outline is planned again). There is no Save: the text is kept when the box is left and the
lock when it is switched. Escape closes the box from any field and keeps what was typed.
Changing the text unlocks the plan, since a locked plan would never deliver the new event. The
header then carries a pin, a lock, or both. The rules themselves are in `docs/STORY_FORMS.md`,
"Fixed and locked beats".

## Changing the shape

While nothing is planned or written (no act, no sequence, no prose), a story's shape is still
free, and the sequence dialog shows it:

- The title is a field: type a new name for the sequence.
- The line under it is what the sequence is for, in the writer's words.
- **Add Sequence** puts a new one after this sequence, in the same act, and opens it with its
  name selected.
- **Remove Sequence** (far left) takes this one away. If it holds scenes it asks first, because
  they go with it.

A changed form has the id `custom`. Scenes and beats of later sequences move along, and every
change to the shape has Undo on its toast. A form keeps between
`STORY_FORM_LIMITS.minSequences` and `maxSequences`; at either end the matching button is
gone. Once the outline is planned the controls are gone too: scenes, prose and memory are kept
by sequence position, so a planned story is planned again from New Story instead.

The **Blank Board** form (Beginning, Middle, End) in the New Story picker is the smallest
start for a shape built this way. It is not offered to the model when the form is Automatic.

Once the shape is changed, **Save Form** appears on the board: see "Your own forms" in
`docs/STORY_FORMS.md`.

Code: `src/domain/story/formShape.ts` (`canReshapeForm`, `addStorySequence`,
`removeStorySequence`, `editStoryBeat`), `src/views/board/BoardBeat.tsx`.

## Not here yet

Reordering scenes inside a sequence from the board (the outline does that), and lines between
a setup and its payoff. The story has no scene-to-scene
link list to draw those lines from.
