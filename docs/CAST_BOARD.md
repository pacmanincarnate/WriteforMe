# Cast board and cast checks

The **Cast board** at the foot of the Cast page checks that the cast covers the story, and lays it
out on four sides. Neither calls a model.

## Cast checks

Every story here turns on a dilemma with four parts in it: the main character, the challenger, the
comforter and the warning. Who has which is **Part in the dilemma** on the character's Profile. The
four are read in code, and anything that looks unfinished is listed with a reason and a fix. Nothing is blocked and nothing is changed; the list is advice.

| Check | Says |
| --- | --- |
| Missing part | No one is the main character, the challenger, the comforter or the warning |
| Two main characters | More than one character is set as the main character |
| Empty fields of a part | A character has nothing for what their part asks (the challenger's way of living, what the warning's life warns of, and so on) |
| No flaw or desire | One of the four still has the starting text, or nothing |
| Same desire | Two of the four want the same thing in the same words |
| Same name | Two characters share a name |
| Crowd | More than 12 characters |
| Missing character | A relationship names someone who is not in the cast |

The number of warnings stands beside the page's title. Pressing it opens the board and goes there.
Without any there is no number.

## Cast board

A board lays the cast out on **four sides** and says what each side stands for. It is the author's
plan for who is fighting whom, and over what.

1. Before there is a board, the panel shows the four sides of the genre it guessed from the
   story's genre line and concept (`guessCastGenre`, word matching, no model). **Genre** shows
   another of the 17, or "My own four sides". **Start board** makes the board shown.
2. Write the **theme question**: the one question the story asks.
3. For each side, write what it stands for. The grey text is the template's hint. A side's name
   can be changed.
4. A side lists the people on it. **+ Add** puts a character on it (and takes them off any other
   side); the × on a name takes them off.

Picking another genre keeps what was written and who was placed, position by position. "No board"
removes it.

With a board, the checks also say when there is no theme question, when a side has no stance or no
one on it, when two sides stand for the same thing, who is on no side, and when a placed character
has left the cast. For a mystery or noir, a side with several people gets the note that they should
share a motive and each hide something different.

## What the writer is told

When a character in a scene is placed on a side, their profile in the scene-writing prompt gets
one more line: `<stands_with>The crew: One last job, then out.</stands_with>`. Without a board, the
prompt is exactly as before.

## Not done

This is the first step of the two-layer board in Dramatis. Not ported: the inner square (people
on one side who share its why and fight over how), "how" tags and the resonance candidates they
produce (likely defectors, double agents, mirrors), group templates, and model-backed checks. The
board is not used when a cast is first generated, only when scenes are written.

## Where the code is

- `src/domain/cast/templateData.ts`: the genre templates, from Dramatis `cast_genres.json`.
- `src/domain/cast/board.ts`: the board kept on the story as `cast_board`.
- `src/domain/cast/guessGenre.ts`: the guess, and the words that point at each template.
- `src/domain/cast/checks.ts`: the checks.
- `src/views/cast/CastBoardPanel.tsx`: the panel.
- `tests/unit/cast-board.test.tsx`
