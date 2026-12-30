# Reading Room audio

How the page behaves while audio plays in the Reading Room (`src/views/reader`).

## The page follows the voice

In scroll mode the line being spoken is kept in the middle of the readable area (the part
of the page above the audio bar). In paginated mode the page turns when the voice reaches
the next one.

- Scrolling the spoken line away by hand stops the following: about a paragraph is enough,
  so scrolling back to reread is respected. A small nudge does not.
- It starts again when the line is brought back to the middle, when Return to audio is
  pressed, or on rewind and forward. Pressing play does not move the page.
- The page never moves while a finger is on it or within a second of a wheel or touch.
- The switch "Follow the voice" in the player's menu turns it off altogether.

The rules are pure functions in `src/domain/audio/readerPlayback.ts` (`followScrollDelta`,
`isWithSpokenLine`); `src/hooks/useReaderAudioFollow.ts` applies them.

## Keys

Space works while the player is open; the arrows only while the voice is playing, so a
reader who paused can still turn pages with them:

| Key | Does |
| --- | --- |
| Space | Play or pause |
| ← | Back 15 seconds (a recording) or to the previous line (a voice that reads as you listen) |
| → | Forward 15 seconds or to the next line |

Shift+Space, Page Up/Down and ↑ ↓ still move the page. With the player closed, Space and
the arrows turn pages as before. Each button's tooltip names its key while it applies; nothing is printed on
the bar. The mapping is `readerAudioActionForKey`; `src/hooks/useReaderAudioHotkeys.ts`
listens for it.

## The player's menu

The button with the sliders opens the scenes with text, at the one being read, then "Follow the voice", the
voice where Kokoro reads alone, and the way to Settings, Audio (`ReaderAudioPopover.tsx`). On a phone the
speed is there too, as the bar has no room for it. Previous, next and close are on the bar and nowhere else.
Escape and a press outside close the menu and do nothing more (`useMenuDismiss`).

## The words

A scene with audio is **recorded**. One whose text or voices changed since is **out of date**, and is recorded
again. In lists, headphones mark a recording that can be played and two arrows one that is out of date, or the
words where there is room (`RecordedMark`). A scene without a recording has no mark. The Overview says how many
scenes are recorded once one is, and offers to record the rest (`FolioSidebarAudioStatus.tsx`).

## When a voice does not work

The card on the player says which voice did not answer and offers what helps: another voice, the
next line, or another try. `getHumanReadableTtsError` in `src/domain/audio/ttsErrorMessages.ts`
makes its words. When the chosen voices are not there at all, others read and one notice says so
(`otherVoicesNotice`). The names of the voices are `shortLabel` in `src/config/audioVoices.ts`.

## Speed

The speed button steps through `TTS_SPEED_STEPS`: 1, 1.1, 1.25, 1.5, 0.8.

## Downloads

A download takes every recording there is, and says which are out of date (`outOfDateRecordings`). The MP3 of a
sequence offers to record those and the missing ones first (`askAboutSequenceGaps`), the MP3 of the story names
them and leaves that to Audio Autopilot, and a notice says it of an EPUB once it is saved. The EPUB keeps the
voices and the date of each recording, so an import still knows which are out of date.

The joined audio of a sequence is used only while every scene in it has the text it had then
(`isJoinedAudioCurrent`).

When the chosen voices cannot be used and others record, that is said with the file or the scene
(`othersReadNotice`). Audio Autopilot says so with the first scene, and at the end how many scenes they read. The
voice of the device can never be recorded, so the question before the run names Kokoro instead.

## When a voice changes

A voice is its description, its seed and the text of its sample (`resolveSpeakerVoiceIdentity`). Every change
goes through `commitVoiceEditUpdate` (`src/hooks/voiceCacheInvalidation.ts`).

- **Recorded scenes are never deleted by it.** A recording keeps the signature of the voices it was made with,
  and counts as old while they differ from the voices the scene has now (`checkSceneRecording`). With the old
  voice back it is up to date again. A notice says how many recorded scenes have the old voice, and has Undo.
- Only the scenes the character speaks in are old, not the ones that name the character.
- A recording from before signatures were kept is old when any voice changed after it was made.
- The sample, the joined sequences and the lines waiting to be played are dropped: they are made again when
  they are needed.
- Listening to a voice changes nothing. The same seed makes the same voice.
