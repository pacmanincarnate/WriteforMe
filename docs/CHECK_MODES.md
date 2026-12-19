# Off, Flag, Auto-Fix

Every check that can find a problem and put it right has the same three states, in the same
order, on the same control:

| State | What the check does |
| --- | --- |
| **Off** | Does not look. |
| **Flag** | Looks, writes what it found to the Author's Log, and leaves the text as written. |
| **Auto-Fix** | Looks, and puts it right. |

The type is `CheckMode` (`'off' | 'flag' | 'fix'`) in `src/domain/checks/checkMode.ts`. The control
is `ChoiceBar` in `src/components/common`, fed `CHECK_MODE_CHOICES`, so the labels and their order
come from one place. A switch stays a switch only where there is nothing to find (Bookends
Outline, Style Polish).

## Which settings use it

| Setting (Settings, Pipeline) | Stored as | Flag does |
| --- | --- | --- |
| Secret Leak Check | `featureOptions.secretLeakCheck` | One judge call; leaks are logged with a warning toast; no rewrite call. |
| Dead Character Check | `featureOptions.deadCharacterCheck` | Found in code; logged with a warning toast; no model call at all. |
| Repeated Phrase Watch | `featureOptions.phraseHabitWatch` | Habits from the last six scenes are logged after the scene is written; the writer prompt gets no `<phrase_habits>` block. |
| Stock Names & Places | `slopConfig.enableUpstreamNameAudit` + `upstreamNameAuditFlagOnly` | `repairBannedEntitiesWithAI` logs the names and returns an empty rename map; no model call. |
| Pipeline Review Agents | `enableReview` + `featureOptions.reviewFlagOnly` | See below. |
| Each slop category | `slopConfig.categorySeverities` (`'off' \| 'flag' \| 'hard'`) | Unchanged: counted, and cleaned up only when clustered. `'hard'` is shown as Auto-Fix. |

The default for each is Auto-Fix, which is what "on" did before.

## Old values

The first three were on/off switches. `normalizeFeatureOptions` reads a stored `true` as Auto-Fix
and `false` as Off (`checkModeFromStored`). Stock names keep their old boolean and add a second
one, so exported slop packs still import; read them through `nameAuditMode()` and write them with
`nameAuditSwitches()`, never one by one.

## Adding a check

1. Store a `CheckMode`, default `'fix'` or `'off'`.
2. In the pipeline, return early on `'off'`; on `'flag'` stop after finding, before any call that
   exists only to repair, and report through `ctx.logPipelineValidation` with
   `actionTaken: 'Flag only: ...'`. A toast for a flag uses `{ goTo: 'logs' }` (see `docs/TOASTS.md`).
3. In Settings, add a row to `CHECKS` in `SettingsFeatureOptions.tsx` with one help line each for Flag and Auto-Fix. Off shows none.

## Pipeline Review Agents

Stored as the shell's `enableReview` switch plus `featureOptions.reviewFlagOnly`; read and write
the pair through `reviewMode()` and `reviewSwitches()`. Set to Flag:

- **Review loop** (`runEscalation`, every tier): the reviewer runs once; a FAIL is logged with its
  reasons and the output is accepted. No RSI, no Surgical Editor, no regeneration.
- **Slop gate** after a scene: the audit is logged; the Surgical Editor is not called.
- **Continuity Auditor**: it still runs (finding and patching are one call), its patch is
  discarded and the count is logged.
- **Scene boundary audit**: the auditor's summary is logged; planned scenes are not changed.
- **Directive reviews** already only report, so Flag and Auto-Fix behave the same there.
