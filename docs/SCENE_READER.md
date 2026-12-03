# Scene reader

Clicking a scene card on the Story Outline or a sequence dashboard opens that scene's plan at
reading size. It is the scene counterpart of the character reader on the Cast page.

- **What it shows:** Scene Events, Objective, Activity, Hinge Moment, Jump and Causality in a
  reading column, and the scene type, POV, Setting, Shift, Lens and the cast beside it (above it
  below `lg`). A text with nothing in it is listed as "Unset" so it can be filled in.
  Names are the ones the card uses. The list is `sceneReaderParts` in
  `src/components/cards/sceneReaderParts.ts`; add a field there.
- **Editing:** every long text has a pencil that opens the full editor; short fields are edited in
  place (see `INLINE_FIELDS.md`). Activity, Hinge Moment and Shift can only be edited here. A shift
  is typed as one line, `Calm -> Panic`.
- **Moving:** the arrows and the left/right keys step through the scenes of the same sequence.
  Write opens the scene being read in the Writer.
- **What does not open it:** a click on any button, field or menu on the card, the click that ends
  an inline edit, and a drag that selects text.

## Code

| File | Holds |
| --- | --- |
| `src/components/common/ReaderDialog.tsx` | The frame shared with `CharacterReader`: portal, focus, Escape and arrow keys, header, footer. A new reader fills this instead of copying it. |
| `src/components/cards/SceneReader.tsx` | The scene's content inside the frame. |
| `src/components/cards/SceneRow.tsx` | Owns which scene is being read (`siblings` is the sequence's scenes) and saves through the same `onUpdateField` as the card. |
| `src/components/cards/SceneLensSelect.tsx` | The lens menu, shared by card and reader. |

The reader is rendered inside the row through a portal, so React delivers its clicks to the row
too. `openReader` ignores any click whose target is not inside the row's own DOM.
