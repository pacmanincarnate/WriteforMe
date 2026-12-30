# Stop really stops

Any running step has a Stop button beside it in the header: an Autopilot run, one scene written by
hand, an outline step. See `docs/RUNNING_STEP.md` for the rest of that display.

Pressing Stop on Autopilot used to flip a switch that the pipeline only looked at between steps.
The model call already in flight ran to the end: a long scene kept generating, a hosted API kept
billing for it, and a local model stayed busy. No generation request carried a signal the app
could abort; the only abort was the timeout.

Now a Stop press cancels the call in flight.

## What happens on Stop

1. Every generation and embedding request (Gemini, OpenRouter, nano-GPT, Anthropic, KoboldCPP, and the Claude
   Code and Codex bridges) carries one shared signal, `modelStopSignal()`.
2. Stop calls `stopModelCalls()`, which aborts that signal. The browser drops the
   request, so a hosted API stops streaming. The Claude Code bridge already ended its process when
   the browser hung up; the Codex bridge now does the same. A real KoboldCPP is also sent
   `POST /api/extra/abort`, because it keeps generating after a dropped connection.
3. While the interrupted step unwinds, new model calls are refused at once, so nothing retries
   behind your back. Retry waits are cut short too. When the step has let go, calls work again.
4. A stopped call is not treated as a failure: no retry, no error toast, no intervention prompt.
   The prompt log shows it as "Stopped by you before the model finished."

## What is kept

Nothing from the cancelled call is kept. A finished draft that was still being checked stays on
screen, not saved, with Keep draft and Write again. Many pipeline checks fail open (a review that errors
lets the draft through) or fall back to something simpler, so guards stop a half-finished result from
being saved as done: while a stop is being honoured the pipeline cannot change the story at all
(`refuseChangesAfterStop` wraps `setStory` and `updateStoryById`), and the escalation runner refuses to
return a draft. A scene that was saved but whose memory had not been read keeps the mark that its
memory is out of date. Work finished before you pressed Stop stays as it was, and Autopilot picks up
from the same scene next time.

## Where the code is

- `src/services/llm/stop.ts`: the switch (`stopModelCalls`, `resumeModelCalls`, `ModelStopError`).
- `src/services/http/fetchWithTimeout.ts`: reports the caller's own abort reason, not a timeout.
- `src/pipeline/aiDispatch.ts`: no retry or error report for a stop.
- `src/hooks/useContinuousAutopilot.ts`: Stop for an Autopilot run and the release afterwards.
- `src/hooks/useRunningWork.ts`: the same for a step started by its own button.
- `src/pipeline/stopGuard.ts`: no changes to the story while a step unwinds. In a pipeline wait, use
  `sleepUnlessStopped`, not `setTimeout`.
- `tests/unit/model-stop.test.tsx`.

## Limits

- Tokens a hosted API produced before the stop are still billed by that provider.
