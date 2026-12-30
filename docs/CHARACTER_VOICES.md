# How a character sounds

Every cast member has a description of their voice, such as "A young adult male voice, mid-thirties,
in a warm baritone pitch, crisp and articulate. Measured pace with pauses, reserved and steady
delivery." The audio
engines make or pick a voice by it, with the seed and the sample (`docs/READER_AUDIO.md`). It is
stored as `vocal_cadence` and shown as **Sounds like** on the Voice tab of the character and in
Settings > Audio.

## Where it comes from

`synthesizeVoiceDesignProfile` (`src/domain/audio/voiceProfileSynthesis.ts`) writes it when the
concept and cast are made, and again after the character's interview, before anybody has heard them. No
model is asked. A voice the author wrote is never written over.

`voicePerson.ts` reads the profile for what the voice has to fit:

| What | Read from, in this order |
| --- | --- |
| Man, woman or neither | the gender field or line, a title in the name, the noun that says who they are ("a widow", "Ned's brother"), pronouns in what is told about them, the first name |
| Age | the age field or line, the summary ("of thirty-four", "about fifty-two", "in her late forties"), appearance, role, what the backstory says they are now, "I'm forty-one" in the interview, then standing (a constable is not twenty) |
| Manner | the words of the summary, role, archetype and flaw. "Spare of speech" gives a measured pace and a reserved delivery |

Three rules keep it honest:

- **What is not told stays open.** Without an age the voice is a grown person's, neither young nor
  old. Without a manner the delivery is natural. The part in the dilemma gives nobody a manner.
- **Others in the text do not count.** "A widow with a daughter of twelve" is not twelve, and "a
  lawyer who fights a ruthless developer" is not ruthless. Spoken lines in the interview are not read
  for who the speaker is, nor are wishes for their manner: those change from scene to scene.
- **A voice the app wrote is not a source.** Otherwise one guess would be a fact to the next.

Pitch and timbre are free, unless the profile names them. They follow from the name and the place in
the cast (`voiceProfilePools.ts`), so people can be told apart and each keeps their own.

The words are in `voicePersonWords.ts`. A new manner is one entry in `MANNERS`: its words, its pace
and how it is said.

## Kokoro's voices

Kokoro has ready-made voices, so a character gets one of those (`src/domain/audio/kokoroVoices.ts`): the
right sex and accent, the best answer to the description, and nobody else's in the cast while there are
others. George is the narrator's. Each entry in `READERS` has the words it suits, the best recordings first.

`useKokoroCast` writes it to the character as `kokoro_voice` once the recordings of the story are listed,
and it stays when others join or leave. It is picked again when the author changes the description, or when
sex or accent no longer fit. A story recorded before voices were kept stays with the voices it was
recorded with.

## When the profile and the voice disagree

A stored voice does not change by itself, because recorded scenes have it. When it says another
age, gender or manner than the profile (`voiceFitsProfile`), **Match the profile** stands beside
Sounds like. It opens the new description, to save or to leave. After a change, recorded scenes with
the old voice are marked as old. A voice the author wrote is theirs, so nothing is offered there.

The narrator has no profile. The genre decides (`voiceNarratorProfile.ts`) until the author does.

`tests/unit/voice-person.test.ts` holds the sentences it has to understand. Add one there first when
a profile is read wrongly.
