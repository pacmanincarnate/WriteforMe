# The Cast page

Everyone in the story, each on a short card that says who they are. The rest is one press away.

## The card

`CharacterCard` (`src/components/cards`) shows the portrait or first letter, the name, the role, the
summary, what they want and their flaw. A fact nobody has found out yet is left out: the pipeline
stores stand-ins such as "Unspecified flaw", and `knownCastFact` (`src/domain/cast/castText.ts`)
reads those as nothing. Someone the story holds dead is marked **Dead**
(`docs/DEAD_CHARACTER_CHECK.md`).

The whole card opens the reader. Nothing is edited on it, and nothing should be added to it: a new
fact about a character goes on a tab of the reader.

**Wants** is what they came into the story with (`desiresOf`, `src/domain/cast/desires.ts`), or what
the author wrote. Each scene stores what they are after by its end in the same field; that is on In
the story, as "What they want now".

## The reader

**Open** shows `CharacterReader`, a large dialog that is full screen on a phone. It opens on Profile.
The arrows, or the left and right keys, move to the next character and keep the tab. On a tab the
keys go through the tabs.

| Tab | Holds |
| --- | --- |
| Profile | Who they are, what they want, their flaw, role, part in the dilemma with what that part asks for, other names, alive or dead, appearance, portrait |
| In the story | What happened to them, how they are and what they want after their last scene, their arc, how they see the others |
| Backstory | Their life before the story |
| Character sheet, Interview | Only for a character who has one |
| Voice | Hear them, and change how they sound (`docs/CHARACTER_VOICES.md`). Not there when the voice of the device reads everyone |

`characterReaderSections.ts` decides which texts are on which tab. An empty text is listed only when
it is asked of everyone, or of that part in the dilemma (`CORNER_ROLE_FIELDS` in
`src/config/castPresets.ts`), so it can be filled in. The names of all fields are in
`CHARACTER_LABELS` (`src/config/storyFieldLabels.ts`).

A portrait sits in a column beside the text on a wide screen, and is a thumbnail in the header on a
narrower one. A press on either shows the whole picture; Escape closes that before it closes the
reader.

**Remove from the cast** is at the foot of Profile. It asks first, saying how many scenes have them, keeps
the story as it was in History, and offers Undo.

What another page edits is only shown here, with a link to that page: the arc (Overview) and how
they see the others (Dynamics).

## What is stored and what is shown

The backstory and the story so far are kept with marks the pipeline reads: a first line such as
"Identified in conceptual worldbuilding", then `[So far]:`, `[New]:` and `- ` for what scenes have
added (`docs/CHARACTER_HISTORY.md`). `castTextToRead` takes the marks away for the page and for the
editor. `castTextToStore` puts the first line back when the author saves. What scenes had added is
then part of the author's own text, and the next scene adds below it.

`editCastField` (`src/domain/cast/editCastField.ts`) saves every field. What the author writes for
what they want and for their flaw is locked, so no later step writes over it. A new interview also
gives the voice a new sample to read, unless the author wrote that sample.

## A new name, and leaving the cast

Most of a story knows a character by name: states, relationships, the arc, who is in a scene, who
knows a secret. `castRecords.ts` (`src/domain/cast`) keeps those right, for the page and for a
requested change alike.

- `renameCastMember` carries a new name through all of it. Texts are left as they are. When one
  still uses the old name, that name goes under "Also called", so that everything that reads the
  story knows who is meant, and the author is told when it is a written scene. A name that someone
  else in the cast goes by is refused, under the field.
- `removeCastMember` takes the state, relationships, arc, beliefs and locks away with the character.
  The scenes keep them: a scene that is written has them in it, and one that is planned is built
  around who is there. Their portrait is kept too, for when History brings them back.

A new field in the story that names a character goes in `NAMES_SOMEONE` (or `KEYED_BY_NAME`) in that
file, and removing has to be told about it.

## Where the code is

- `src/views/cast/`: the page, the cards with the open reader (`CastCards.tsx`), the Voice tab, the board.
- `src/components/cards/`: the card, the reader and its parts.
- `src/domain/cast/`: `castText.ts`, `characterInStory.ts`, `editCastField.ts`, `newCastMember.ts`,
  `castRecords.ts`.
- `src/hooks/useRemoveCharacter.ts`: the question before a character is removed.
- `src/hooks/useSpeakerVoice.ts`: hearing and changing one voice, also used in Settings.
- `tests/unit/cast-page.test.tsx`, `cast-text.test.ts`, `cast-records.test.ts`, `components-character-reader.test.tsx`.
