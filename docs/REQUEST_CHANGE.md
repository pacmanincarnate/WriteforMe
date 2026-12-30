# Change

Ask for a change in your own words. The app reads the story, plans the smallest set of changes that does it, and shows every one in full before anything is touched: what stands there now and what will stand there.

## The page

1. **The request.** Once some scenes are written it also asks what may change in them: outline and text, the outline only, or the text only. While there is a plan the request stands above it as plain text; Discard brings the field back with the same words.
2. **The plan.** One card per change. Its box says whether Apply makes it. Under the title stand the fields that change and no others, with the words that go struck through and the new ones marked. A changed scene that is written says that its text will be edited to match. A new scene, person or place shows its first five fields and folds the rest under More fields. The pencil opens the changed fields for editing, with the rest folded the same way. "What should be different?" changes the plan and keeps the parts you did not name. A plan that is replaced or discarded can be brought back.
3. **Apply.** Each change gets a tick as it is made. The edits this led to in written scenes are listed on the same card, each with its own way back. A change that could not be made says why and can be applied again; the ones that are made are never made twice. **Revert** puts the whole story back as it was before the first of them, and a restore point is kept as well (`docs/RESTORE_POINTS.md`). When the story was worked on after the change, Revert asks first, because that work goes back too.

Planning and applying are steps like any other: they show in the header with their time and Stop, and nothing else runs meanwhile. A Stop while applying keeps what is made.

## Rules for the code

- **Nothing changes unseen.** `DIRECTIVE_FIELDS` lists what each kind of change can touch, by the name the author knows. The before and after, the editor and `plainPlanText` all read it. A field the planner is told about must be in that list: `tests/unit/request-change-domain.test.ts` reads the planner's prompt and fails when one is missing.
- **"Before" is what the step will find.** A plan counts positions after the steps before it, so with a scene added at 2, a later step's scene 3 is the old scene 2. `plannedChanges` walks the outline along and pairs each step with it. Use its `story` for a step, not the open story.
- **The planner's words are for the author.** The prompt asks for plain sentences; `plainPlanText` puts any code name that still slips through into the field's name.
- A plan and its Revert belong to one story and are dropped when another one opens.

## Code

| Path | Holds |
| --- | --- |
| `src/views/directive/` | The page: `ChangeRequestCard`, `ChangePlan`, `ChangeCard`, `ChangeRows` (before and after), `ChangeEditor`, `ChangeResult`, `ChangeBar` |
| `src/domain/story/directiveFields.ts` | The fields of each kind of change |
| `src/domain/story/directiveChange.ts` | Title, before and after, what is lost |
| `src/domain/story/directivePlanTargets.ts` | `plannedChanges`: each step with the outline it will find |
| `src/domain/story/directivePlanBuilder.ts` | Reads the planner's XML |
| `src/pipeline/directivePlanner.ts` | Finds the scenes, makes the plan |
| `src/pipeline/directiveExecutor.ts` | Applies, carries on, reverts |
| `src/hooks/useDirectiveWorkspaceState.ts` | The request, the plan and the ones before it |

Tests: `request-change-domain`, `request-change-page`, `pipeline-directive`, `pipeline-directive-runs` in `tests/unit/`.

## Limits

- The edits a changed scene leads to in its text are worked out when the change is applied, so they are shown then and not in the plan.
- The plan lives in the open window. Closing the app drops it; what was applied stays.
