/**
 * @module hooks/readerProgressStorage
 * Reading-progress persistence for the Reader controller: per-story progress
 * state with localStorage hydration, and the saveReadingProgress callback.
 */

import { useCallback, useEffect, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { safeLocalStorageSet } from '@/utils';
import type { FlatReaderSceneItem, ReadingProgressState } from './readerControllerTypes';

const progressKey = (storyId: string): string => `ellipsisprose_reader_progress_${storyId}`;

/** The place saved for a story, or an empty one. */
export function readSavedProgress(storyId: string): ReadingProgressState {
    try {
        const saved = localStorage.getItem(progressKey(storyId));
        return saved ? (JSON.parse(saved) as ReadingProgressState) : {};
    } catch {
        return {};
    }
}

/** Owns the per-story reading-progress state and re-hydrates it on story switch. */
export function useReaderProgressStorage(activeStoryId: string) {
    const [readingProgress, setReadingProgress] = useState(() => readSavedProgress(activeStoryId));

    useEffect(() => {
        setReadingProgress(readSavedProgress(activeStoryId));
    }, [activeStoryId]);

    return { readingProgress, setReadingProgress };
}

export interface UseSaveReadingProgressParams {
    activeStoryId: string;
    flatStoryScenesRef: MutableRefObject<FlatReaderSceneItem[]>;
    setReadingProgress: Dispatch<SetStateAction<ReadingProgressState>>;
}

/** Saves where the reader is, and which scenes they opened. A chapter without text is no place. */
export function useSaveReadingProgress({
    activeStoryId,
    flatStoryScenesRef,
    setReadingProgress
}: UseSaveReadingProgressParams) {
    const saveReadingProgress = useCallback(
        (
            seqIdx: number | null,
            sceneIdx: number | null,
            pageIdx = 0,
            scrollRatio = 0
        ) => {
            if (seqIdx === null || sceneIdx === null) return;
            const readable = flatStoryScenesRef.current.filter((sc) => sc.seqIdx === seqIdx && sc.hasProse);
            if (readable.length === 0) return;
            const isRead = readable.some((sc) => sc.sceneIdx === sceneIdx);
            setReadingProgress((prev) => {
                const updated: ReadingProgressState = {
                    storyId: activeStoryId,
                    sequenceIndex: seqIdx,
                    sceneIndex: sceneIdx,
                    pageIndex: pageIdx,
                    scrollRatio,
                    timestamp: new Date().toISOString(),
                    completedScenes: {
                        ...(prev.completedScenes || {}),
                        ...(isRead ? { [`${seqIdx}-${sceneIdx}`]: true } : {})
                    }
                };
                safeLocalStorageSet(progressKey(activeStoryId), JSON.stringify(updated));
                return updated;
            });
        },
        [activeStoryId]
    );

    return saveReadingProgress;
}
