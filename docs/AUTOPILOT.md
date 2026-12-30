# Autopilot

Autopilot does the next thing the story needs, then the next, until every scene is written: cast
and world, story arc, acts and sequences, then for each sequence its scenes and their text, and
last one check over the whole story. How to make it pause by itself is in
[AUTOPILOT_LIMITS.md](AUTOPILOT_LIMITS.md).

## Starting and stopping

Every Autopilot button (sidebar, header, New Story, Live Progress) calls the same
`handleAutopilot`. While a run is going it stops it at once, and the call in flight is dropped.
Otherwise it asks first, saying what is left to write, about how many words, and with which model.
With nothing left to do it says that the story is finished instead.

If the model service needs a key and has none, the question is replaced by one that opens
Settings on the key. A run checks the same thing before every step.

The words are Start and Stop everywhere. "Stopped" is a failure or the author; "paused" is only a
pause or a cap set in Settings.

## What a run may not do

- **Change the page or the open scene.** The author stays where they are and can keep reading or
  editing. The scene being written has a turning mark in the sidebar, and the header shows the
  step. The one exception is New Story, which is left for the Overview when its story is made.
  When new scenes are put before the open one, `keepSceneOpen` follows it to its new number.
- **Replace a scene the author made.** An empty sequence is planned whole. One that already holds
  scenes keeps them: those with only a title are planned, and if the sequence is too short for
  the length asked for, new scenes are added before, between and after them. That happens once per
  sequence, so scenes the author deletes later are not put back.
- **Try again for ever.** A step that fails ends the run with the reason.

## How a run ends

`endAutopilotRun` switches it off and says why, in a message that stays, also in the Reading Room. A rejected key or an
empty account links to Settings. A finished story gives its scenes and words and links to the
Reading Room; if polishing failed, it says that instead of claiming it was done.

Steps do not raise their own error when Autopilot runs them. They throw, and the runner says it
once.

## Audio Autopilot

It asks first too: how many scenes get audio, about how long that is to listen to, which of them
replace older audio, and with which voices (`describeAudioRun` in `src/domain/audio/audioRun.ts`).
While the writing Autopilot runs, the button puts the audio in line behind it instead, without a
question. When every scene seems to have audio it starts at once: the run checks the files, and
records again those that turned out silent.

## Where the code is

- `src/pipeline/autopilot.ts`: starting, stopping and the question.
- `src/domain/autopilot/runSummary.ts`: the words of the question.
- `src/hooks/useContinuousAutopilot.ts`: the loop.
- `src/pipeline/autopilotNextWork.ts`: what the story still needs, in order.
- `src/pipeline/autopilotStepRunner.ts`: doing it.
- `src/pipeline/autopilotSceneWeaving.ts`, `src/pipeline/sceneFill.ts`: planning a sequence, whole
  or around the author's scenes.
- `src/pipeline/autopilotPause.ts`, `src/pipeline/modelAccess.ts`: ending a run, and key problems.
- `tests/unit/pipeline-autopilot-steps.test.ts`, `tests/unit/scene-fill.test.ts`.
