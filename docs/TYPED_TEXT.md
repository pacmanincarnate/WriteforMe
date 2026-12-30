# What the author types is kept

Closing something, pressing Escape or going to another page never throws typed text away.

| Where | What happens |
| --- | --- |
| A scene's text (Edit on Text) | Saved as the author pauses, at least every five seconds, and when they leave the scene, the page or the tab. "Saved" or "Not saved" stands beside the word count. Ending the edit offers Undo, and Undo offers Redo. |
| One field in the large box (`EditModal`) and forms (`StudioFormModal`) | Closing with changes asks: Discard, Keep editing or Save. Closing without changes does not ask. |

A box emptied to be typed in again is not saved until the edit ends, so a pause does not leave a
scene without text.

## What a model or a move changes

- **A rewrite never lands on newer text.** Update the text and the passage rewrites remember the text
  they were made from. When the scene reads differently by the time they are done, the scene stays
  as it is and a message says so. Undo in a message follows the same rule.
- **Update the text** keeps a restore point, marks what it changed with the Writer's Changes switch, and
  its message has Undo.
- **Moving a scene** in the outline or on the Board can be undone from its message. A scene
  that was already written is marked "Moved since it was written" until it is back in its place;
  Update the text then changes what no longer follows from its new neighbours, along with any plan
  edits the text still owes.
- Older versions are under History on the Overview: see [RESTORE_POINTS.md](RESTORE_POINTS.md).

## Where the code is

- `src/hooks/useProseEditor.ts`: the scene's text. `src/hooks/useOnLeave.ts`: the last action
  when a scene or page is left.
- `src/domain/story/sceneMoves.ts`: `locateScene` (Autopilot can put scenes before the open one,
  so a late save looks up where the scene is now), the mark on a moved scene, and undoing a move.
- `src/components/modals/UnsavedQuestion.tsx`: the question, for any dialog that holds text.
- `tests/unit/prose-editor.test.tsx` and `tests/unit/patch-prose.test.ts`.
