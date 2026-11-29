# Select a passage and rewrite it

Until now the choices for a weak paragraph were to edit it by hand or to rewrite the whole scene.
Now a selected passage can be rewritten on its own.

## How to use it

**While reading.** In the Writer's Manuscript tab, select some of the scene. A small menu appears
at the selection:

- **Edit** opens a box holding only the selected words. Change them and press Save (or
  Ctrl + Enter). Cancel or Esc leaves the scene alone.
- **Rewrite** asks how the passage should change ("tenser", "shorter"; leave it empty for a plain
  rewrite), then shows what the model wrote under the original, which stays marked in the text.
  **Keep** saves it, **Discard** leaves the scene alone, **Try again** asks once more.

Nothing shows until text is selected, and nothing is saved until Save or Keep. Rewrite needs at
least 12 characters; a shorter selection offers Edit only. While a run is in flight Rewrite waits.

**In the full editor.** Double-click the prose (or use Edit Prose) to open the whole scene in a
text box. Select a passage there, optionally say how it should change, and press **Rewrite
Selection**. The result lands in the draft: **Save Changes** keeps it, **Undo Rewrite** puts the
old passage back.

## What the model sees and returns

One call to the prose model. It is shown the selection, up to 1,500 characters on each side for
continuity, the scene's title and point of view, the story's genre and tone, and your note. It
returns only the passage. The passage is put into the scene in code, so the text outside the
selection cannot change, letter for letter.

An answer is refused, and asked for once more, when it is empty, the same as the original, far
longer than the original, or repeats the text around the selection. If the second answer is also
unusable, the passage is left as it was and the reason is shown.

A selection must be at least 12 characters and at most 8,000. The prompt is `passageRewrite`,
editable under Settings, Prompts.

## Where the code is

- `src/domain/editing/passageRewrite.ts`: selection, surroundings, checks, replacement.
- `src/pipeline/passageRewrite.ts`: the call.
- `src/domain/editing/passageLocate.ts`: finds a selection made in the rendered scene in the
  stored text (the rendered text has no markdown marks and different white space).
- `src/views/writer/PassageSelectionPopover.tsx`: the read view and its selection menu.
- `src/views/writer/PassageRewriteBar.tsx`: the bar under the full editor.
- `src/domain/story/sceneEditing.ts` (`withSceneProseEdited`): how either one saves the scene.
- `tests/unit/passage-rewrite.test.tsx`.

## Limits

- It works in the Writer. The Reading Room does not allow selecting text: a tap there turns the
  page.
- A selection that starts or ends inside an italic or bold run can leave a stray `*` behind; fix
  it in the full editor.
- The slop audit and continuity checks do not run on a rewritten passage until the scene is next
  audited.
