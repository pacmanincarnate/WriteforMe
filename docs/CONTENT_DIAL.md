# Content dial

A setting per story for how far it goes on the page. Until now the only way to say "keep the
violence implied" or "close the door on sex scenes" was to write it in the author's note and hope
every agent read it the same way.

## Where it is

On the Overview, under the author's note: **Content dial**. The New Story page has the same list of presets, so a story can be outlined with its dial from the first call; per-category levels and fade-to-black topics are set on the Overview.

- **Preset**: Not set, Restrained, Mature or Unflinching. A preset puts every category at one
  level.
- **Five categories**, each optional (`Not set`) or from 0 to 3: violence, sex, horror, cruelty, drugs and drink. Setting a category to `Not set` omits it completely from `<content_limits>`, so the model receives no instruction about it.

  | Level | Means |
  | --- | --- |
  | 0 Off the page | If it happens, it happens between scenes |
  | 1 Restrained | Implied, with little physical detail |
  | 2 Mature | Shown plainly, without lingering |
  | 3 Unflinching | Explicit and on the page, in full |

- **Always fade to black**: topics that may still happen in the story but are never shown,
  whatever the levels say: torture, sexual violence, harm to children, self-harm, mutilation,
  executions, slavery, addiction, disease, sacrifice.

Changing one category after picking a preset shows the preset as Custom. Picking a preset again
keeps the fade-to-black topics. "Not set" removes the dial.

## What the model is told

A story with a dial adds a `<content_limits>` block, right after the author's note, to every
prompt that carries the note: the story arc, the acts, the scene blueprints, the continuity
context, the scene-writing prompt and the scene review. Style polish carries the block on its own. Planning is told as well as writing, so a scene is not
planned around something the page will not show.

The block states each category's level in the words of the table above, lists the fade-to-black
topics, and says two things about the levels:

- Below Unflinching, a limit is a ceiling and not a target.
- Unflinching is a commitment. When the blueprint brings that content into a scene it is written
  on the page as it happens, in plain words, with no fade-out, cut-away, skip or summary. The
  planner does not end the scene as it begins, and the reviewer and polish do not trim it. It adds
  no such scenes where the blueprint has none.

The block always ends with one fixed line: every character in a sexual or romantic scene is an
adult.

The intimacy scene lens (`INTIMACY_COORDINATOR` in `src/config/narrativeModes.ts`) reads the block:
it stays in the scene from first touch to after, takes its explicitness from the sex level, and
with no dial follows the genre and the blueprint.

A story with no dial sends nothing, so existing stories are written exactly as before.

## Limits

- The dial is an instruction to the model. Nothing in code checks the finished scene against it.
- A model service's own content rules still apply, whatever the dial says.
- The surgical repair and passage rewrite prompts do not carry the block.
- A story with no dial is told nothing about explicitness except by the intimacy lens. Set the dial.

## Where the code is

- `src/domain/story/contentDial.ts`: levels, topics, the stored dial and the prompt block.
- `src/domain/story/storyStructure.ts` (`getAuthorNoteXml`): where the block joins the prompts.
- `src/views/dashboard/ContentDialPanel.tsx`: the panel.
- `tests/unit/content-dial.test.tsx`

From the intensity settings in Prospero's Dungeon (`dungeon/tone.py`), without the parts that
belong to a game: worlds setting a default, and levels changing which events can be drawn.
