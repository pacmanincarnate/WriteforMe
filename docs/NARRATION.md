# Point of view and tense

Each story is told in one point of view and one tense. Until this was added nothing set them, so
every story was sent "Third-Person Limited" and "Present Tense".

## Where it is

On the story's Overview, in **Prose style**: two segmented bars. The closed row shows the current
pick.

| Point of view | Tense |
| --- | --- |
| First person | Past tense |
| Close third | Present tense |
| Omniscient | |

A story with nothing stored is Third Person, Close and Present Tense, which is what stories written
before the pickers were told in.

## What it changes

- The pick is stored on `story.style.pov` and `story.style.tense`.
- Every scene's `<writing_style_description>` carries `<narrative_pov>` and `<narrative_tense>`. The
  Writer's "Voice & Tense Lock" and the reviewer's tense and POV criteria read those two lines.
- `<narrative_pov>` also says what the choice means. Omniscient states that the single-focalizer
  limits in the Writer prompt do not apply.
- The last pick is remembered (browser storage key `ellipsisprose_narration_defaults`) and a new
  story starts with it. A sequel copies its book's style, so it keeps the same narration.

Changing the pick on a half-written story does not rewrite finished scenes. Scenes written from
then on use the new pick.

## Not done

- The New Story screen has no pickers; a new story takes the remembered pick.
- Omniscient is untested on a real model. The Writer prompt and the reviewer were written for one
  focal character, and the line above is the only thing that lifts that.
- Audio drama stories show the pickers too, though a script has little narration to apply them to.

## Code

| Part | File |
| --- | --- |
| Choices and what each means | `src/config/narrationPresets.ts` |
| Reading a story's pick, prompt lines, remembered pick | `src/domain/story/narration.ts` |
| Pickers | `src/views/dashboard/NarrationPicker.tsx` |
| Tests | `tests/unit/narration.test.tsx` |
