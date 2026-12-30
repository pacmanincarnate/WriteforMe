# New Story and AI service keys

New Story asks for what a story cannot start without: a working AI service, a concept and a length. Everything else has a default and is folded under **More options**, whose row names what was changed there.

## The AI service

- While the main service has no working key, New Story opens with **AI service**: the service, its key and a link to get one. It is not shown to someone whose key works or whose service runs on their own computer.
- A key is checked with the service as soon as typing pauses, with a request that costs nothing: "Connected", "Anthropic did not accept this key", or "could not be reached" with Try again. Settings, Model Options uses the same field for every service.
- "Could not be reached" does not stop a story from starting, because a blocked check says nothing about the key.
- The field says where the key is kept: in the app's data folder (`data/settings.json`) when the app runs from its own server, otherwise in the browser. The key goes to its own service only, in a header, and is never logged.
- Picking another main service brings that service's last model along.

Create Story and Start Autopilot can always be pressed. If the key or the concept is missing, they go to that field and say so.

## Before there is a story

The app always holds one story record, which is blank on the first run. `hasStoryStarted` in `src/domain/lifecycle/hydration.ts` tells that record from a real story. While it is false the sidebar has no story pages or Autopilot, the header has no title, and the Bookshelf is empty.

## Code

| Path | Holds |
| --- | --- |
| `src/views/setup/SetupView.tsx` | The page and what the two start buttons check |
| `src/views/setup/SetupService.tsx` | The AI service step |
| `src/views/setup/SetupMoreOptions.tsx`, `SetupLore.tsx` | The folded part |
| `src/components/common/ServiceKeyField.tsx`, `src/hooks/useKeyState.ts` | A key field and its state |
| `src/services/llm/keyCheck.ts` | The four free requests and what their answers mean |
| `src/hooks/mainService.ts` | Which setting holds which key, and changing the main service |
| `src/services/llm/savedModels.ts` | Saved models, each under its own service |

Tests: `tests/unit/new-story.test.tsx`, `tests/unit/service-key.test.tsx`.
