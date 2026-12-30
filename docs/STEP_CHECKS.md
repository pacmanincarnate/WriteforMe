# When a step does not pass its checks

The planning steps and the scene writer check their own work: is the answer whole and readable, does
it fit the plan, does the reviewer agree. A version that does not pass is repaired or written again
with the notes, at most three times (`RETRY_LIMITS.escalationMaxAttempts`).

## While it runs

Nothing pops up. The header and Live Progress name the step and the try. Each check writes one entry to
the Author's Log: what it looked at, what it found, and what was done about it ("It was written
again with these notes"). All of them go through `tryLog` in `src/pipeline/escalationLog.ts`, so they
read alike. Write no `logPipelineValidation` call of your own in an escalation gate.

## After the last try

- **On Autopilot** the last version that can be read is kept, with one notice that opens the log. When
  nothing can be read the run stops and says so. A scene that was kept this way carries what the checks
  found (`failed` and `critique` on its text) and shows "The reviewer still objects" until it is written
  again.
- **Otherwise** the author is asked (`src/components/modals/InterventionModal.tsx`). The dialog shows
  what the checks found and the last version as text, and offers "Discard", "Try again" and "Keep
  it". "Discard" ends the step the way Stop does: quietly, and without this version. What the steps
  before it planned stays: discarding the sequences leaves new acts with no sequences under them.
  "Try again" starts over with everything the step was given. "Keep it" is the author's choice, so
  the scene does not go on about it.

`src/pipeline/escalationIntervention.ts` holds both. The dialog cannot be closed by Escape, because the
step waits for its answer.

## The words

- `tierWork(tierName)` in `src/config/pipelineSteps.ts` names the work ("the acts", "the scene
  plan"). A new tier gets a line there; `tests/unit/pipeline-steps.test.ts` fails without one.
- `readableDraft` (`src/domain/story/stepDraft.ts`) turns a model's answer into text. The parts go by the
  names they have on the Outline and in Scenes: a new tag of a planner gets a line in
  `src/config/planTagLabels.ts`. Ids are left out, and threads go by name.
- `plainFindings` (`src/domain/story/plainFindings.ts`) does the same for what a check found. A check that
  words a finding in a new way gets a line in `SAID_PLAINLY` there. The Author's Log uses it too.

## Planning something again

New acts, new sequences and new scenes each take a restore point first, so their questions say that
History keeps what is there now. `replanFrom` (`src/pipeline/replanFrom.ts`) does it for acts and
sequences: the planner reads the story as if the old plan and all that was made from it were gone, and
the story itself loses them only when the new plan is there. A locked sequence keeps its plan.
