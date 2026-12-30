# Pictures and recordings of a scene

Scenes move: one is added before them, one is deleted, the Board puts them in another sequence, the
plan is made again, History brings an older version back. The picture and the recording of a scene go
with it, and never show up on the scene that takes its place.

## Pictures

A scene names its own picture: `illustration` holds the end of the name it is stored under
(`scene_<story>_<illustration>`). Whatever moves the scene moves the picture with it, a newly planned
scene has none, and an older version from History still names the one it had. Nothing else has to be
done when code moves scenes, as long as it moves the whole scene.

A picture takes a while to draw. It goes to the scene it was drawn for (`placeOfScene`), wherever that
is by then, also when another story was opened meanwhile.

Read it with `scenePictureKey` and set it with `withScenePicture` (`src/domain/story/scenePictures.ts`),
never from the place of the scene.

Stories from before this kept a picture by the place of its scene (`scene_<story>_2-0`). They are read
that way until they are open with a text, when `useStoryImages` hands each picture to the scene that
is there and marks the story (`has_scene_pictures`).

## Recordings

Recordings are stored by place, on the disk too, but each keeps a mark of the text it was made from.
`useRecordingsFollowScenes` looks whenever the scenes or the list of recordings change, and moves each
recording to its scene (`recordingMoves`, `src/domain/audio`): the one that has its text, or, when the
scene was written again since, the one it was at before the change. It keeps its date.

A recording whose scene is gone waits at a place no scene ever has (from 1000 on) and goes back when
an undo or History brings the scene back. Nothing is moved while something is being recorded.

A scene without a text has no recording, whatever is stored at its place.

## Where the code is

- `src/domain/story/scenePictures.ts`, `src/hooks/useStoryImages.ts`, `src/hooks/useSceneImages.ts`
- `src/domain/audio/recordingMoves.ts`, `src/hooks/useRecordingsFollowScenes.ts`
- `tests/unit/scene-media.test.tsx`
