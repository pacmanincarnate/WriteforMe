# The scene page

One scene on its own page: its title and what can be done with it, then its plan and its text. **Plan** and **Text** take turns, or stand **Side by side** where the window is wide. A scene with text opens on Text, one without on Plan.

## The plan

One page to read, with a pencil beside each part. There is no edit mode: a pencil opens the text editor or a small form, and saving changes that part alone.

- **What happens** and the parts that carry the scene come first: `SCENE_PLAN`. What happens and Goal are always there. A part without words is a button below them.
- **Facts** (kind, point of view, setting, time since the last scene, how it stands before and after, lens, who is there) are changed where they stand. `SceneFacts` draws them here and in the [scene reader](SCENE_READER.md).
- **Details** holds the rest, `SCENE_DETAILS`, in the same way. Folded, it names what is in it.
- **How everyone is now** has one entry for each person in the scene, with one form behind its pencil. It is how they are now, in the story's memory, not a note on this scene alone.
- **Beats** is there only for a scene that an older version planned in beats. No step makes or reads them any more, so they can be read and not changed. The analysis stored with a beat (intent, atmosphere, who knows what) is kept in the story and not shown. A beat's illustration, which goes into the exported book, can be deleted.

The parts are listed in `src/domain/story/scenePlan.ts`, in the same shape as those of an act or a sequence ([OUTLINE.md](OUTLINE.md)). To show a new planned field, add an entry there and its name to `SCENE_LABELS` in `src/config/storyFieldLabels.ts`. A part with `needs` is offered only when the story has such a thing, as with threads. A change to a field in `STALE_TRACKED_SCENE_FIELDS` (`src/domain/story/editableStory.ts`) marks the text as behind the plan. No code is shown: threads, secrets, facts and people go by name.

## The text

Above the text stand only the tools that apply now: **Slop audit** when it found something, **Changes** when the last step or edit left some, and **Edit**. The number of words is on the tab. The illustration has its own two buttons, delete and draw again.

## What can be done with the scene

- A scene without text has one main button, **Write scene**. It stands in the header beside the plan, and on Text where the text will be.
- A scene with text has **Read**, **Audio** and **More**. What does not work for the scene is left out, not greyed.
- When the plan was changed after the text was written, a bar names the parts that changed. **Update the text** changes only what no longer fits, **Write again** starts over, and **Keep it** leaves the text as it is.

## Files

| File | Holds |
| --- | --- |
| `src/views/writer/WriterView.tsx` | The page |
| `src/views/writer/WriterSceneStepper.tsx`, `WriterSceneActions.tsx` | The header |
| `src/views/writer/WriterWorkspaceBar.tsx` | Plan, Text, Side by side; the bar about a changed plan |
| `src/views/writer/WriterScenePlan.tsx` | The plan |
| `src/views/writer/WriterSceneText.tsx` | The text, its tools, and the editor |
| `src/hooks/useScenePlan.ts` | Names for the plan's codes, the people in the scene, and saving |
| `src/domain/story/planParts.ts` | What a part of a plan is; shared with the Outline |
| `src/components/plan/PlanParts.tsx` | Draws the parts and opens their editors |
