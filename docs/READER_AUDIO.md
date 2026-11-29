# Reading Room audio

How the page behaves while audio plays in the Reading Room (`src/views/reader`).

## The page follows the voice

In scroll mode the line being spoken is kept in the middle of the readable area (the part
of the page above the audio bar). In paginated mode the page turns when the voice reaches
the next one.

- Scrolling the spoken line away by hand stops the following. A small nudge does not.
- It starts again when the line is scrolled back to the middle, when Return to audio is
  pressed, or on play, rewind and forward.
- The Auto-follow switch in the player's menu turns it off altogether.

The rules are pure functions in `src/domain/audio/readerPlayback.ts` (`followScrollDelta`,
`isWithSpokenLine`); `src/hooks/useReaderAudioFollow.ts` applies them.

## Keys

While the player is open:

| Key | Does |
| --- | --- |
| Space | Play or pause |
| ← | Back 15 seconds (saved audio) or to the previous line (live narration) |
| → | Forward 15 seconds or to the next line |

Shift+Space, Page Up/Down and ↑ ↓ still move the page. With the player closed, Space and
the arrows turn pages as before. Each button's tooltip names its key; nothing is printed on
the bar. The mapping is `readerAudioActionForKey`; `src/hooks/useReaderAudioHotkeys.ts`
listens for it.

## Speed

The speed button steps through `TTS_SPEED_STEPS`: 1, 1.1, 1.25, 1.5, 0.8.
