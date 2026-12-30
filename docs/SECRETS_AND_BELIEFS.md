# Secrets and beliefs

A card on the Overview that says what the story hides and who knows what. The pipeline keeps this in
`secret_vault` and `epistemic_graph` with codes for machines (`TOLD_BY_AGENT`, `BELIEVES_TRUE`, `char_c2`). The card
never shows those: it reads the story through two reports that speak plainly. Inspector mode adds the codes.

| Tab | Says | From |
| --- | --- | --- |
| Secrets | The truth, how long it stays hidden, what people believe instead, and each clue | `buildSecretReports` in `src/domain/continuity/secretReport.ts` |
| Who knows what | Every fact that holds at the picked scene, and who knows, doubts or has it wrong | `buildKnownFacts` in `src/domain/continuity/beliefReport.ts` |
| What changed | Lies found out and conclusions drawn between scenes; only there when something changed | `beliefChanges`, same file |

- The scene menu opens on the last written scene.
- Only what differs is said: a true fact carries no tag, a fact that always held has no scene, and a clue that waits
  for its sequence shows just the sequence.
- People who think the same for the same reason share a line, which opens the form for one of them.
- Nothing can be edited while a step runs: the step may be writing beliefs of its own.
- **Write it in** adds a clue to the first written scene of its sequence. It takes a restore point first
  (`retroactivelyInjectClue` in `src/pipeline/continuityRsiAndClues.ts`).

## Changing it

The forms are in `src/hooks/useFactEditors.ts`, and use the app's one form dialog (`openFormModal`). They save through
`saveProposition`, `deleteProposition`, `saveBelief` and `saveSecret`, which are pure. A value the form does not show is
kept, and a stored value the menus do not know stays pickable.

A fact that is the truth or the cover of a secret opens that secret, and the lie of a character arc is edited at the
arc. `ensureEpistemicGraph` keeps the graph's copy of both in step with their source, so they cannot be deleted here.

What someone thinks of a fact is a timeline: `saveBelief` ends the belief that stood at the picked scene and leaves
later ones alone.

A new stance or source needs its words in `STANCES` or `sourceWords`. Without them the code is shown as words
("overheard at the door").

How a secret is kept out of the prose before its reveal is in [SECRET_KEEPING.md](SECRET_KEEPING.md).
