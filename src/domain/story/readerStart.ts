/**
 * @module domain/story/readerStart
 * Where the Reading Room opens. A book that is still being written has chapters without text, and
 * a reader who wants to read is never sent to one while another chapter has some.
 */

import { isSceneWritten } from './nextStep';

type ReadableStory = Parameters<typeof isSceneWritten>[0];

export interface SavedReadingPlace {
    sequenceIndex?: number;
    sceneIndex?: number;
    pageIndex?: number;
    scrollRatio?: number;
}

export interface ReadingStart {
    seqIdx: number;
    sceneIdx: number;
    /** The page and scroll position to go back to; null opens at the start of the scene. */
    saved: { pageIndex: number; scrollRatio: number } | null;
}

/** The saved place, else the last text before it, else the first text there is. */
export function readingStart(story: ReadableStory, place: SavedReadingPlace = {}): ReadingStart {
    const written = (story.sequences || []).flatMap((_, sequence) =>
        (story.scenes?.[String(sequence)] || []).flatMap((_scene, scene) =>
            isSceneWritten(story, { sequence, scene }) ? [{ seqIdx: sequence, sceneIdx: scene }] : []
        )
    );
    const at = place.sequenceIndex;
    if (at !== undefined && written.some((scene) => scene.seqIdx === at)) {
        return {
            seqIdx: at,
            sceneIdx: place.sceneIndex ?? 0,
            saved: { pageIndex: place.pageIndex || 0, scrollRatio: place.scrollRatio || 0 }
        };
    }
    const before = at === undefined ? undefined : written.filter((scene) => scene.seqIdx < at).at(-1);
    const start = before ?? written[0] ?? { seqIdx: 0, sceneIdx: 0 };
    return { ...start, saved: null };
}
