/**
 * @module hooks/readerProgressStorage
 * Reading-progress persistence for the Reader controller: per-story progress
 * state with localStorage hydration, and the saveReadingProgress callback.
 */

import { useCallback, useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { safeLocalStorageSet } from '@/utils';
import type { ReadingProgressState } from './readerControllerTypes';

/** Owns the per-story reading-progress state and re-hydrates it on story switch. */
export function useReaderProgressStorage(activeStoryId: string) {
    const [readingProgress, setReadingProgress] = useState<ReadingProgressState>(() => {
        try {
            const key = `ellipsisprose_reader_progress_${activeStoryId}`;
            const saved = localStorage.getItem(key);
            return saved ? (JSON.parse(saved) as ReadingProgressState) : {};
        } catch {
            return {};
        }
    });

    useEffect(() => {
        try {
            const key = `ellipsisprose_reader_progress_${activeStoryId}`;
            const saved = localStorage.getItem(key);
            if (saved) {
                setReadingProgress(JSON.parse(saved) as ReadingProgressState);
            } else {
                setReadingProgress({});
            }
        } catch {
            // Ignore malformed reading progress cache
        }
    }, [activeStoryId]);

    return { readingProgress, setReadingProgress };
}

export interface UseSaveReadingProgressParams {
    activeStoryId: string;
    setReadingProgress: Dispatch<SetStateAction<ReadingProgressState>>;
}

/** Persists reading progress (including completed scenes) to localStorage. */
export function useSaveReadingProgress({
    activeStoryId,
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
                        [`${seqIdx}-${sceneIdx}`]: true
                    }
                };
                safeLocalStorageSet(
                    `ellipsisprose_reader_progress_${activeStoryId}`,
                    JSON.stringify(updated)
                );
                return updated;
            });
        },
        [activeStoryId]
    );

    return saveReadingProgress;
}
