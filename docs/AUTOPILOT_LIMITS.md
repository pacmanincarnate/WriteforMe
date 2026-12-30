# Autopilot limits and the balance readout

Autopilot used to have one brake: you. It ran until the book was done, something failed, or you
pressed Stop. Three limits and a readout now sit in Settings, Writing, under "Autopilot".

## Pause at a checkpoint

Choose where Autopilot pauses by itself: never (the old behaviour and the default), after every
scene, after every sequence, or after every act. It finishes the scene, says where it paused, and
turns itself off. Turn it on again to continue from the next scene.

## Token cap per run

A number of thousands of tokens one run may use, counted from the moment Autopilot is turned on.
Every model call the app makes while the run is going is counted, from what the provider reports
(prompt plus response). Works with every provider, including local ones.

## Spend cap per run

A number of US dollars one run may spend. Every finished call adds what it cost to the run: the
charge the provider reported, or its tokens at the list price (`docs/CALL_COSTS.md`). OpenRouter
and nano-GPT also say what the account has spent; the app reads that before the first step and
again between steps, and the higher of the two figures counts. So the cap works for every model
the app has a price for. For one it has no price for, the question before a run says that the
cap cannot stop it, or, when other models of the run do have a price, which one it leaves out.
When the cap is below the forecast, the question says that it will likely pause the run early.

Both caps are checked between steps, so the step in progress always finishes and a run can go
past a cap by up to one step.

## The forecast before a run

The question before Autopilot starts says what the run will roughly take: "Expect $8 to $25 and 2
to 5 hours." It comes from one of two sources (`src/domain/autopilot/forecast.ts`):

- **Scenes already written on the same model** with the same reasoning budget and the same
  review setting. Autopilot times and prices each scene it writes and keeps the averages in the
  browser. From two scenes on, those are used, with a narrow range around them.
- **A measured run**, until then: 25 scenes with Claude Sonnet 5.6 on 2026-12-24, its token
  counts priced for the chosen models. The reasoning level and the review settings can make a run
  several times dearer, so this one is a wide range.

The low end is rounded down and the high end up. Models on this computer and calls paid by plan
cost nothing here; the time is left out for a model on this computer until it has written two
scenes. Polishing that calls models was never measured, so the question only says that it
comes on top.

## Balance readout

With an OpenRouter or nano-GPT key saved, the panel shows what the account has left: OpenRouter
credits left of the total, the key's limit left if it has one, and what was used today; nano-GPT's
balance. A reading is kept for five minutes; Refresh Balance reads it again. No model is called
and nothing is spent. If the service cannot be reached, the panel says so and nothing else
changes.

The panel also shows the tokens, the calls and the dollars of the current run, or of the last
one. Calls made outside a run are not counted.

## Where the code is

- `src/domain/autopilot/limits.ts`: when to pause.
- `src/domain/autopilot/forecast.ts`, `src/pipeline/autopilotForecast.ts`: the forecast.
- `src/services/llm/usageMeter.ts`, `src/services/llm/balance.ts`: tokens and dollars so far, and the readout.
- `src/pipeline/autopilotLimits.ts`, `src/pipeline/autopilot.ts`: the checks in the run.
- `src/views/settings/SettingsAutopilotLimits.tsx`: the panel.
- `tests/unit/autopilot-limits.test.tsx`, `tests/unit/autopilot-forecast.test.ts`.
