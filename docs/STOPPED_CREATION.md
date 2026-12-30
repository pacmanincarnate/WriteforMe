# A stopped creation

Create Story makes the cast and world, chooses a form, interviews each character, plans the series when there is one, plans the story arc, and puts the first facts of the world into the story's memory. Pressing Stop, or an error, in the middle used to leave a story that looked finished and said nowhere what was missing.

- **Nothing there yet:** the Overview opens with "No cast or world yet" and Create Cast & World, which starts over.
- **The cast is there:** the Overview keeps the list of steps with what is done, and **Go on** makes the rest. Each interview is kept as it comes in, so nobody is asked twice.
- **Autopilot** goes on with the creation before it plans anything.
- Once the story has acts the list is gone. A character without an interview gets one before their first scene, as before.

An arc the author has planned meanwhile is not planned again, and a field the author locked is not changed.

## How it knows

`unfinished_creation` is put on the story together with the cast, and taken off when the creation ends. It holds who has been interviewed and the facts that go into memory last. A story without it is finished, whatever else it lacks: an imported story or an old one never shows the list.

## Code

| Path | Holds |
| --- | --- |
| `src/domain/story/creation.ts` | The steps, and whether a creation is unfinished |
| `src/pipeline/completeCreation.ts` | Everything after the cast, for a new creation and for Go on |
| `src/views/dashboard/DashboardInitializationBanner.tsx` | The list and its button |

Tests: `tests/unit/finish-creation.test.tsx`.
