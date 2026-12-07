# Story Board

The Story Board is the outline as a grid: one tab over from Story Outline, same story, nothing
stored twice.

- **Columns** are the sequences of the story's form (`docs/STORY_FORMS.md`), under their acts. A
  story that has only picked its form already has an empty board.
- **Rows** are plot threads, or points of view. The switch above the grid picks which.
- **Cards** are scenes. A card sits where its sequence and its row meet. A scene belongs to the
  first thread in its `active_thread_ids`; a scene with none goes in the last row.
- The dot on a card is filled once the scene has prose. A card with a dashed edge has a title
  and no plan yet.
- A card opens the scene in the same reader the outline uses, so edits there save the same way,
  and **Write** opens it in the Scene Studio.

## Where it lives

| Path | Holds |
| --- | --- |
| `src/domain/story/board.ts` | `buildStoryBoard(story, mode)`: acts, columns, lanes and cards. Pure. |
| `src/views/board/StoryBoardView.tsx` | Draws what the builder returns. No layout logic of its own. |
| `src/views/structure/OutlineViews.tsx` | Picks the board or the outline from `view`, on one set of props, so the shell mounts one component. |

The view id is `board` and its name is `VIEW_LABELS.board`.

## Not here yet

Moving cards, adding scenes, fixing a beat from the board (`pinFormBeat`, `lockFormSequence` are
ready in `src/domain/story/formEdit.ts`), filling empty scenes, and lines between a setup and its
payoff. The story has no scene-to-scene link list to draw those lines from.
