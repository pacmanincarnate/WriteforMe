# Characters write their own lines

Normally one model writes every voice in a scene. With this switched on, each main character in a
scene is first asked, as themselves, what they want from the moment and what they would say. The
writer is then given those lines to work into the scene. The aim is dialogue where people want
different things and sound different, because each line was written from one point of view.

It is **off by default**. It adds model calls, so it costs more and takes longer.

## Switching it on

Settings, Writing, **Characters write their own lines**:

- **Off**
- **Sequence endings**: the last scene of each sequence, where the sequence turns.
- **Every scene**

## What happens

Before a fresh draft of a covered scene:

1. Up to four characters in the scene are picked: the Main Character first, then the Challenger,
   Comforter and Warning, then anyone else. A scene with fewer than two named people is skipped.
2. Each gets one call to the prose model, built from that character outward (see below). They are
   **not** told what the scene is planned to do, how it turns or how it ends.
3. They answer with one sentence on what they want and two to four things they would say.
4. The answer is cleaned in code: speaker tags, stage directions and quotes are removed, repeats
   are dropped, and at most four lines of at most 280 characters are kept.
5. The writer's prompt gets a `<character_lines>` block with each character's want and lines, and
   the instruction to work them in where the scene reaches them. The writer still decides when a
   line is said, who answers and what comes of it, and is told to drop a line the scene's events
   rule out.

A revision of a scene that already has prose does not ask again; it keeps the dialogue it has. A
full rewrite asks again.

## What a character is told

| Block | Holds | Comes from |
| --- | --- | --- |
| `<who_you_are>` | Role, summary, current goal, flaw, life history, and their interview, which is also how they talk | the cast member |
| `<what_you_know>` | What has happened to them, what they believe or suspect and who told them, what they are hiding, what they promised, what they carry | story events, the belief records, `story.memory` promises and custody |
| `<how_you_feel>` | Mood, what is bothering them, their body | their last character state |
| `<how_you_see_them>` | Feeling, trust and unspoken tension toward each person present | relationships |
| `<the_moment>` | Where, how it begins, what people are doing, who is there | the scene plan |
| `<author_note>` | The story's standing direction, when there is one | the story |

Everything is read as it stood just before the scene, so rewriting an early scene shows a character
nothing from later ones.

**World facts are left out on purpose.** Slots, canon and scene handoffs in `story.memory` say what is
true, not who knows it. Giving them to a character would tell them things they never saw. Only records
that name whose knowledge they are get in.

The scene plan has one line for "the counterpart" without saying who that is. It goes to a character
only when they are the only other person there, or the line names them and nobody else.

## Secrets

A character knows the secrets the story records them as knowing: the truth, the story other people
accept, and who in the room they are keeping it from. That lets them deflect or lie about it. The
prompt tells them never to state it.

Everyone else is told nothing. Cover stories are applied to their profile, and the truth is scrubbed
from everything they are shown. Someone who only suspects is told that the accepted story may not be
all of it, never the truth.

Any returned line or want that word matching finds telling an unrevealed secret is dropped before the
writer sees it, and the Secret Leak Check still runs on the finished scene.

## When something goes wrong

A character whose call fails, or whose answer has no usable line, simply has no lines; the scene
is written anyway. Stop cancels the calls like any other.

## Cost

One extra call per character asked, up to four per covered scene. Most of what is sent is the
character's interview, so expect one to three thousand tokens in and a few hundred out. The calls show in Logs as "Character Lines: Name (Scene 2.3)" and count toward
Autopilot's token cap.

## Not done

This is the smallest useful piece of what Adventure does. There, every character is an agent every
turn: they declare what they try, react to each other, whisper and lie, and code resolves what
happens before the writer writes. Here the characters speak once, before the scene, and do not
hear each other's lines.

## Where the code is

- `src/domain/cast/characterLines.ts`: who is asked, what they are told, how an answer is read.
- `src/domain/continuity/characterKnowledge.ts`: what one character knows and feels at a scene.
- `src/pipeline/characterLinesPipeline.ts`: the calls.
- `src/prompts/tiers/safeguards.ts`: the `characterLines` prompt.
- `tests/unit/character-lines.test.ts`, `tests/unit/character-lines-knowledge.test.ts`
