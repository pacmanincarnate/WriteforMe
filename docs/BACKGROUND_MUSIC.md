# Background music

Lays generated music under an exported MP3. Off by default. The music comes from ACE-Step 1.5 XL
Turbo, run by the same audio.cpp server that runs the voices.

## Turning it on

1. Run `Download Audio Models.bat` and choose option 7 (or `"Download Audio Models.bat" music`).
   It downloads one 10.7 GB file to `audiocpp/models/ACE-Step1.5-GGUF/xl-turbo-q8dit/`. The
   desktop app lists the same pack in its Backends window. It is not part of "Download ALL".
2. Settings, Audio, turn on **Background music**. **Music volume** sets how loud the music
   sits between lines (stored as -42 to -18 dB, shown as 0 to 100%).
3. Export a scene, a sequence or the full story as MP3. The file holds the voices over the music.

Turn the switch off to get the voice-only file again. Nothing needs regenerating.

## What you hear

- Each scene gets its own piece, as long as the scene up to 4 minutes (`maxClipSec` in
  `musicBed.ts`, a first guess). A longer scene loops it with a 3 second crossfade.
- The music drops 8 dB while a voice is speaking and comes back up in the gaps.
- It fades in over 2 seconds and out over the last 4 seconds of the scene. The next scene starts
  its own piece.
- The same scene gets the same music every time (the seed comes from the story and scene number),
  unless the scene's outline changes.

## How it works

| Step | Where |
| --- | --- |
| What to ask for | `musicCueForScene` in `src/domain/audio/musicBed.ts`. Built from the story's genre and tone and the scene's outline (place, type, value shift, synopsis). No model call, and the prose is never sent. |
| Generating | `createMusicRenderer` in `src/services/audio/music.ts`. Starts wave 4 on the audio bridge, then posts to audio.cpp's `/v1/tasks/run` with route `text2music`, lyrics `[Instrumental]` and the clip length. |
| Mixing | `mixMusicBed` in `musicBed.ts`, called from `stitchAudioBlobsToMp3` for each clip. |
| Server preset | `audiocpp/config_wave4_music.json`, model id `ace-step`. |

Stored scene and sequence audio stays voice-only. Music is mixed into the downloaded file alone,
so it is never mixed in twice and turning it off needs no regeneration. Generated clips are kept
in memory for the session; a second export of the same scenes reuses them.

The voice model and the music model do not share the graphics card. The bridge stops one before
it starts the other, so the first scene of an export waits for the music model to load.

If the model is missing or the server refuses the request, the export goes on without music and
its one notice says so: "Scene 1.2 is downloaded without music: …".

## Not built

- Music in the Reading Room. It is only in exported files.
- Choosing the style by hand, or a model call that writes the cue.
- One theme carried across a sequence.
- Keeping generated clips between sessions.

## Not checked

Nothing here has run against a live audio.cpp server. The request shape follows audio.cpp's
`docs/models/ace_step.md` and `app/server/api.md`. If the server answers 400, look at
`buildMusicRequest` first. The XL packages need an audio.cpp build that knows them; if the installed
one does not, `node scripts/setup-audiocpp.cjs --force` installs the latest release.
