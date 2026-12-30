# Full-Cast Novel

A third writing mode, beside Novel and Audio Drama. The scene is written exactly as a novel is:
same writer prompt, same reviewer, same checks. The difference is only in the audio. Each
character speaks their own quoted lines in their own voice, with a delivery note, and the
narrator reads everything else, including "she said".

The prose is never changed for this. What the voices need is kept beside it, in a
**performance sheet**.

## Choosing it

New Story and the Overview both show the three modes under **Writing mode**. A story can be
switched at any time; nothing is rewritten. Switching an existing novel makes its saved audio
stale, because the text given to the voices is now different.

## How a scene gets its sheet

1. **Split.** Code cuts the prose into narration and quoted spans. A short quoted phrase inside
   a sentence (a title, a nickname) stays with the narration.
2. **Rules.** Code names the speaker where the prose itself does:
   - a speech tag that names a cast member (`"…," Mara said`, `said Mara`). This one is firm:
     the model cannot overrule it.
   - a pronoun tag (`she asked`), only when exactly one person of that gender is named in the
     scene, or in that paragraph.
   - an action beat that opens on the only cast member named in the paragraph.
   - the other quotes of the same paragraph, and a speech carried over an unclosed paragraph.
   - strict alternation through bare quote paragraphs between two known speakers.
3. **Tagger.** One call to the prose model per scene. It is sent the scene with each quote
   numbered and answers with rows like `L4 | Mara Voss | low, furious, keeping it quiet`. It
   returns numbers, names and notes only, so it has no way to alter the prose. A name that is
   not in the cast is dropped, and that line stays with the narrator.

The tagger runs at the end of writing a scene, after every editing pass. For a scene written
before the story was switched, Audio on the scene's page has **Direct the voices**, which tags that
one scene. Without a stored sheet the rules alone are used, so an untagged scene still gets
cast voices for the lines the prose attributes.

The prompt is `performanceTagger` in `src/prompts/tiers/safeguards.ts`. It asks for the feeling
and manner of the voice, taken from what the prose says the character feels, and forbids body
description and added sighs or laughs.

## How audio reads it

`sceneAudioText(story, seq, scene)` is the one place every audio path gets a scene's text:
live playback, scene and sequence export, the studio pipeline and the freshness check. For a
Full-Cast Novel it returns the scene rendered as an Audio Drama script:

```
Narrator: The ferry office smelled of diesel and wet rope.

Mara Voss: [low, furious, keeping it quiet] I want the <emphasis>other</emphasis> one.
```

That is the format the parser and all five voice tiers already read, so nothing downstream
changed. Italics inside a quote become `<emphasis>`. Because the stored-audio hash is taken
from this text, changing a sheet marks that scene's audio stale.

## The sheet

`story.performance_sheets["<seq>-<scene>"]` holds `{ version: 1, lines }`. Each line is keyed
by a hash of the quoted words plus which repeat of them it is, and holds `speaker`, an optional
`delivery`, and where it came from. Editing one line of dialogue orphans only that line's
entry; the rest of the scene keeps its casting.

## Not done yet

- No screen for correcting a wrong speaker. Direct the voices asks again.
- Speakers outside the cast (a passing guard) are read by the narrator.
- Single-quoted dialogue is not recognised.
- Audio Autopilot does not tag untagged scenes; it voices them from the rules.
- Untested on a real model and on real voices.

## Where the code is

- `src/domain/audio/performanceSheet.ts`: splitter, rules, answer reader, script renderer.
- `src/pipeline/performanceSheetPipeline.ts`: the tagger call and the Direct the voices action.
- `src/pipeline/prosePipeline.ts`: Phase 4D, where a new scene is tagged.
- `tests/unit/performance-sheet.test.ts`
