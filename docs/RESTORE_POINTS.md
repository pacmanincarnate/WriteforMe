# Restore points and daily backups

A model can rewrite a scene worse than it was, and a reset throws work away on purpose. Until now
the only ways back were the Revert button on the Change page and the rolling files the local disk
vault keeps, which the app has no screen for. Restore points give every story a way back that
works in the browser alone.

## What is kept

A restore point is a whole copy of the story.

- **Undo points** are taken just before something rewrites the story:
  rewriting a scene that already has prose, patching a scene's prose, planning the arc, the acts, the
  sequences or the scenes of a sequence again, replacing the story with an import, an editorial pass, applying or reverting a requested change, a manual slop clean, removing a character, deleting a scene, deleting a
  part under Reset story, and restoring an earlier version. The newest 10 are kept.
- **Daily backups.** The first save of each day keeps the story as it stood before that save.
  One a day is kept for the last seven days that have one, then one a week for the four weeks
  before those.
- **Saved by you.** "Save this version" keeps a copy on request and lets it be named;
  the name can be changed in the list later. Ten are kept, and the ones with a name go last.

An empty story is never copied. Taking a restore point never calls a model.

## Restoring

History, at the foot of the Overview's left column, lists the open story's versions with their age
and word count. Restore asks once, then puts the story back. The version being
replaced is kept first as its own undo point, so a restore can be undone.

## Where they live

In this browser, in the IndexedDB database `EllipsisRestoreStore`. They do not travel with a JSON
export and are not written to the local disk vault (which keeps its own rolling files under
`data/backups`). Deleting a story deletes its restore points; "Delete all stories" deletes them all.
If the browser runs out of room, the oldest half of that story's points are given up to make space,
and if that is not enough the new point is skipped. A failed restore point never blocks the save
or the step it was protecting.

## Where the code is

- `src/domain/story/restorePoints.ts`: which points to keep, when a daily backup is due.
- `src/services/storage/restorePointStore.ts`: the store.
- `src/pipeline/restorePoint.ts`: `markRestorePoint`, called by the steps listed above.
- `src/views/dashboard/StoryHistoryDialog.tsx`: the History button and its dialog.
- `tests/unit/restore-points.test.tsx`.

## Limits

- Scene audio and images are not part of a restore point. A picture that was drawn again, or deleted,
  is not brought back. The others are: see `docs/SCENE_MEDIA.md`. A recording that was replaced is not.
- Copies are whole stories, so a long novel's points can add up to tens of megabytes.
