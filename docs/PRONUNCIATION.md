# Pronunciation

A story can say how a written term is spoken: `602` as `six-oh-two`, `Siobhan` as `shi-VAWN`.
Only the text handed to the voices changes. The prose, the Reading Room, the Writer and every
export of the text keep the term as written.

## Where it is

On the story's Overview, in **Pronunciation**, the last section: one row per term, written first, spoken
second. The last row is always blank; typing in it adds an entry. The closed row lists the
terms.

## How a term is matched

- **Whole terms only.** `602` is not found inside `1602`, `6025` or `602nd`; `Ann` is not found
  inside `Anna`. Punctuation around a term does not matter: `"602,"` and `Siobhan’s` match.
- **Capitals mean a name.** A term typed in lower case matches any capitalisation. A term typed
  with a capital matches as typed, or in full capitals, so `Reading` respells the town and a
  shouted `READING` but not `reading` a book.
- **Longest first, one pass.** With both `Ann` and `Ann Lee` listed, `Ann Lee` wins. A spoken
  form is never respelled by another row.
- **Direction is left alone.** `[cues]`, `<tags>` and, in a script, the speaker label that opens
  a line are never changed. Voices are found by those names.

A row with one side empty does nothing. `[ ] < > "` are dropped from a spoken form.

## What it reaches

`sceneAudioText(story, seq, scene)` applies the list last, so every audio path gets it: live
playback, scene, sequence and full-book export, the studio pipeline, Audio Drama and Full-Cast
Novel. Sequence titles read out in an export are respelled too.

The stored-audio hash is taken from that text, so changing the list marks the audio of the
scenes that contain the term stale. Audio already made keeps the old pronunciation until it is
made again.

While a line is spoken in the Reading Room, the highlight looks for the line on the page with
the terms put back as written (`asWritten`).

## Not done

- The list is per story. There is no list shared by all stories.
- A voice engine may still expand digits its own way when the spoken form contains digits.
- Untested on real voices.

## Code

| Part | File |
| --- | --- |
| Matching, respelling, reading the stored list | `src/domain/audio/pronunciation.ts` |
| Where audio text is made | `sceneAudioText` in `src/domain/audio/performanceSheet.ts` |
| Editor | `src/views/dashboard/PronunciationList.tsx` |
| Tests | `tests/unit/pronunciation.test.tsx` |
