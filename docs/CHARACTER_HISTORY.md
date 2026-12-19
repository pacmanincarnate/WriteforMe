# Character history

A character's "Current Status & Arc" stays short however long the book runs.

## Why

After every scene the Archivist adds a line to each character who was in it. By the last act a
lead had a line for every scene of the book, and anything that read the field read all of them.

## What happens

Once a character has 10 story events that are not yet condensed, the Character Record Keeper
writes one short paragraph from the record so far plus only the new events. On the card:

```
A miller in Vell.
[So far]: Kai borrowed from the river guild, failed to repay, and lost the mill to them...
- Kai left Vell on the night boat.
```

The first line is the character's own baseline. `[So far]:` is the condensed record. The dashes
are events since.

- It runs after a scene is filed, beside the Story So Far compressors
  (`condenseDueCastEvents` in `src/pipeline/castDigest.ts`), for at most 2 characters per scene.
  One model call each, on the review model.
- Each rewrite reads the old record and the new events only, never the whole book again.
- The record keeps what stays true (turning points, debts, how relationships came to stand). It
  leaves out where the character is, what they wear and their mood: the state tracker has those.

## Nothing is lost

The events stay in `details.story_event_entries`; the record is a separate
`details.story_events_digest` (`text`, `through`, `count`) and only changes what is listed.

| When | Then |
| --- | --- |
| A scene inside the condensed span is rewritten | The record is dropped and the events are listed again; it is rewritten when next due. |
| The story is rolled back to before the record's last event | Same. |
| The writer edits the field by hand | Their text becomes the baseline, the `[So far]:` mark goes, and it is never condensed. |
| The call fails | Nothing changes; the next scene tries again. |

Logic is in `src/domain/cast/eventsDigest.ts`; the numbers are `CAST_DIGEST` in
`src/config/limits.ts`; the prompt is `castEventsDigestAgent`.
