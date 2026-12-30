# Select a passage and rewrite it

Until now the choices for a weak paragraph were to edit it by hand or to rewrite the whole scene.
Now a selected passage can be rewritten on its own.

## How to use it

**While reading.** On Text, on the scene's page, select some of the scene. A small menu appears
at the selection:

- **Edit** opens a box holding only the selected words. Change them and press Save (or
  Ctrl + Enter). Cancel or Esc leaves the scene alone.
- **Rewrite** asks how the passage should change ("tenser", "shorter"; leave it empty for a plain
  rewrite), then shows what the model wrote under the original, which stays marked in the text.
  It is shown as a redline: words taken out are struck through, words put in are marked green.
  **Keep** saves it, **Discard** leaves the scene alone, **Try again** asks once more.

After Save or Keep the change stays marked in the scene (the new words, or the word on each side
of a gap where words only came out) with **Undo** under the paragraph. Undo, or Ctrl/Cmd + Z, puts
the old passage back. Clicking the scene or pressing Esc puts the marks away.

**Changes.** Once a scene has been changed by hand or by a passage rewrite, a **Changes** button
(highlighter icon) appears in the scene's bar. It keeps everything that differs from the text the
scene had before the first edit marked green; **E** flips it when no text box has the key. The
choice is remembered across scenes and sessions. The earlier text is kept on the scene's prose
entry as `before_edits` (`withSceneProseEdited`); editing back to it drops it. A scene where more
than half the text differs is treated as rewritten, not edited, and has no Changes button.

A rewrite that keeps fewer than 30% of the original's words is not shown as a redline, because
word-by-word it would be confetti: the whole new passage is marked instead.

Nothing shows until text is selected, and nothing is saved until Save or Keep. Rewrite needs at
least 12 characters; a shorter selection offers Edit only. While a run is in flight Rewrite waits.

**In the full editor.** Double-click the prose (or use Edit) to open the whole scene in a
text box. Select a passage there, optionally say how it should change, and press
**Rewrite**. The result lands in the box, which saves by itself (see
[TYPED_TEXT.md](TYPED_TEXT.md)); **Undo** puts the old passage back. The selection stays marked while the note is typed (browsers stop drawing a
text box's selection once another field has focus), and the bar stays at the foot of the window
so the selection is still on screen.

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
- `src/pipeline/passageRewritePipeline.ts`: the call.
- `src/domain/editing/passageLocate.ts`: finds a selection made in the rendered scene in the
  stored text (the rendered text has no markdown marks and different white space).
- `src/domain/editing/passageDiff.ts`: the redline (`passageDiff`) and what to mark after saving
  (`passageChangedSpans`). `locateRendered` in `passageLocate.ts` finds a saved passage on the page.
- `src/views/writer/PassageSelectionPopover.tsx`: the read view and its selection menu.
- `src/views/writer/passageMarks.ts`: the marks on the scene (CSS Custom Highlight API; colours
  in `src/styles/reader.css`).
- `src/views/writer/PassageRewriteBar.tsx`: the bar under the full editor.
- `src/views/writer/SelectionEcho.tsx`: the full editor's selection, drawn under the text box
  while it does not have focus.
- `src/hooks/useSceneChanges.ts`: the Changes switch and its key; `sceneChangedSpans` in
  `passageDiff.ts` finds what to mark.
- `src/domain/story/sceneEditing.ts` (`withSceneProseEdited`): how either one saves the scene.
- `tests/unit/passage-rewrite.test.tsx`.

## Limits

- Undo is offered until the scene is clicked or changed; it is not a history. The full editor's
  bar still replaces the selection in the draft without a redline.
- The marks in the scene need the CSS Custom Highlight API (Chromium, Safari 17.2, Firefox 140).
  Without it Undo still shows.
- It works in the Writer. The Reading Room does not allow selecting text: a tap there turns the
  page.
- A selection that starts or ends inside an italic or bold run can leave a stray `*` behind; fix
  it in the full editor.
- The slop audit and continuity checks do not run on a rewritten passage until the scene is next
  audited.
