# Scene reader

Clicking a scene on the Outline or in Scenes opens that scene's plan at
reading size. It is the scene counterpart of the character reader on the Cast page.

- **What it shows:** the texts of the plan that the [scene page](SCENE_PLAN.md) shows first
  (`SCENE_PLAN`), in a reading column. Beside them (above them below `lg`): the facts, drawn by
  `SceneFacts` in both places. A text with nothing in it reads "Nothing yet" so it can be filled in.
- **Editing:** the title is a field, saved when it is left; Escape gives the old one back
  (`ReaderTitleField`). Every long text has a pencil that opens the full editor; short
  fields are edited in place (see `INLINE_FIELDS.md`). What changes is typed as one line,
  `Calm -> Panic`.
- **Moving:** the arrows and the left/right keys step through the scenes of the same sequence.
  Open scene goes to the page of the scene being read, where it is written.
- **What does not open it:** a click on any button, field or menu on the card, the click that ends
  an inline edit, and a drag that selects text.

## Code

| File | Holds |
| --- | --- |
| `src/components/common/ReaderDialog.tsx` | The frame shared with `CharacterReader`: portal, focus, Escape and arrow keys, header, footer. It leaves the field being typed in before it closes or steps, so save on blur and nothing is lost. A new reader fills this instead of copying it. |
| `src/components/cards/SceneReader.tsx` | The scene's content inside the frame. |
| `src/components/cards/SceneRow.tsx` | Owns which scene is being read (`siblings` is the sequence's scenes) and saves through the same `onUpdateField` as the card. |
| `src/components/cards/SceneFacts.tsx` | The facts: kind, point of view, setting, time, change, lens, who is there. |
| `src/components/cards/SceneLensSelect.tsx` | The lens menu. |

The reader is rendered inside the row through a portal, so React delivers its clicks to the row
too. `openReader` ignores any click whose target is not inside the row's own DOM.
