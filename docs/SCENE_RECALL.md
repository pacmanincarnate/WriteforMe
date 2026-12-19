# Scene recall

Before a scene is written, the app looks back through the book for earlier scenes that bear on it
and reminds the writer of them. Nothing to turn on, and no extra model call.

## Why

Story So Far keeps the prompt short by folding finished sequences into summaries, and finished
acts into shorter ones. A detail from chapter 2 reached chapter 20 only if it was a continuity fact
or survived both rounds. The note the Archivist writes for every scene is kept, though, so the
detail is still there to be found.

## What happens

1. The Archivist's scene note now also carries an importance from 1 to 10 (`scene_importance`, in
   the same call), plus who was in the scene and where, taken from its blueprint.
2. When a scene in sequence 2 or later is about to be written, `recallEarlierScenes`
   (`src/pipeline/sceneRecall.ts`) compares its title, goal, events and setting with the notes of
   every scene in earlier sequences: by words always, and by meaning when an embedding provider is
   set. The current sequence is skipped because Story So Far still lists its scenes one by one.
3. `rankSceneRecall` (`src/domain/continuity/sceneRecall.ts`) keeps only relevant scenes, then
   orders them by relevance (0.7), importance (0.2), shared plot threads (0.15) and shared cast
   (0.1). Recency earns nothing: recent scenes are the ones Story So Far still spells out.
4. The best 8 go into the writing prompt in story order, right after Story So Far:

```
<earlier_scenes_this_one_builds_on>
- Scene 1.2 (The Loan; at Vell docks) [thread: Kai's debt]: Kai borrowed forty crowns...
</earlier_scenes_this_one_builds_on>
```

## Plot threads

The outline already says which threads each scene moves (`thread_storylines` and
`active_thread_ids` on its blueprint). An earlier scene that moves a thread the new scene also
moves counts as relevant even when neither search matched it, and ranks higher. So a payoff scene
is handed the steps of its setup in order, each labelled with the thread's name.

The threads are read from the outline at recall time, not stored on the scene note, so they follow
edits to the outline and work for scenes written before this existed.

## The index

Scene notes are embedded lazily into their own IndexedDB database (`EllipsisSceneVectorStore`),
apart from the lore index, which is cleared on every lore rebuild. A note is embedded the first
time recall needs it and again when its text or the embedding model changes
(`src/services/rag/sceneMemoryIndex.ts`). At most 40 notes are embedded per scene written, so a long
imported story catches up over a few scenes; the word search covers the rest meanwhile.

Recall never blocks writing. If embedding fails it uses the word search alone, and if anything
else fails the scene is written without the block.

The numbers are `SCENE_RECALL` in `src/config/limits.ts`.
