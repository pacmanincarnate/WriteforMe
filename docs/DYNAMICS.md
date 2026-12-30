# Dynamics

How each character sees the others. Feelings run one way: Maren's view of Tomas and his of her are two records, stored on the story under `"<from>-><to>"`.

- **Choosing a pair:** the grid has a row for who feels and a column for whom it is about. The list holds the same pairs, for phones and long feelings. The page opens on the first pair that has a feeling.
- **An empty pair** asks for its feeling straight away.
- **The pair's card** sits beside the grid or list. On a narrow screen the list opens it under the row that was tapped, and a second tap folds it.
- **Editing** changes the feeling, what is unspoken and the trust together, and files all three in the history under the chapter name `Manual`. A story reset goes back to the last such entry, and the scene updates treat it as part of the starting point, so the name must not change.
- **Trust** shows only where it was set. There is no default score.
- **Save as diagram** writes a Mermaid `.mmd` file.

| Part | Where |
| --- | --- |
| Which pair is shown, hand edits, the history in plain words | `src/domain/story/relationshipEdits.ts` |
| The chosen pair, grid scroll edges | `src/hooks/useRelationshipMatrix.ts` |
| Page, grid, list, the pair's card | `src/views/relationships/` |
| What a reset keeps | `cleanRelationshipsForRollback` in `src/domain/lifecycle/rollbackPreservation.ts` |
| Tests | `tests/unit/relationships-view.test.tsx` |

The page never copies a relationship into its own state. It keeps the two names and reads the rest from the story, so a pair stays current while a scene is being written.
