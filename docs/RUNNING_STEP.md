# The running step

While anything runs, the header shows it: what is being made ("Writing scene 1.3"), what is happening to it now ("Checking it"), how long that has taken, and Stop. A press on the text opens Live Progress. When nothing runs, Autopilot's button stands in the same place.

- **Words.** A step says what it works on with `ctx.setActivePipelineWork({ elementType, ... })` and what it is doing now with `ctx.setLoadingStep('...')`. `describeRunningWork` turns both into the title and the detail. Write the detail for the author, without a full stop: no agent names, tier numbers or attempt counts. Those are in the Author's Log. A step that sets no work shows its `loadingStep` as the title.
- **Time** counts from when the title last changed, so it is the time this scene has taken and not the whole run.
- **Audio.** Recording a scene, making a voice and putting an MP3 together run beside the story steps, so they are shown when no step runs: "Recording scene 1.2 · Line 3 of 40". Of two at once the newer is shown, and then the older again. A scene that is being recorded has Stop recording in its Audio menu too. The line in the header is not a button then, since Live Progress does not follow recordings. They go through `runAudioJob(title, work, { sceneKey })`, which gives the work a `signal` and two ways to say what it is at. `reportAudioFailure` says what was not done, and stays until dismissed. Audio Autopilot has its own switch and its own line.
- **Stop** ends an Autopilot run, or the one step or recording that runs. It cancels the model call in flight and shows Stopping, in the header and on the scene that was being written, until the step has let go. See `docs/STOP_REALLY_STOPS.md`.
- **One step at a time.** While something runs, the buttons that start another run are off. `handleAutopilot` refuses too.
- **Screen readers** hear the title, Stopping and Stopped from one hidden status in the header. The clock is kept from them.
- **The end** of a step the author started is one notice: `reportStepDone` (with a link when they are on another page by then) or `reportStepFailure` (stays until dismissed, and says nothing after a Stop). A page that shows the result by itself uses `reportStepDoneElsewhere`, which is silent while the author is on it. Autopilot steps give no notice of their own.

## Code

| Path | Holds |
| --- | --- |
| `src/domain/story/runningWork.ts` | `RunningWork`, `describeRunningWork` |
| `src/hooks/useRunningWork.ts` | Title, time and Stop for the header |
| `src/components/common/LiveCreationIsland.tsx`, `TimeTaken.tsx` | The display and its clock |
| `src/pipeline/stepNotices.ts` | The notice at the end of a step |
| `src/hooks/audioJob.ts` | `runAudioJob`, for a recording, a voice or an MP3 |
| `src/hooks/mp3Download.ts` | The last part of every MP3: join, add the music, download, say so once |

Tests: `tests/unit/running-work.test.tsx`, `tests/unit/audio-downloads.test.tsx`.
