/**
 * @module hooks/readerModeEntry
 * Reader mode entry: opens the scene asked for, or the place the reader left off
 * at, queues pending scroll/page targets, and switches the view to Reader.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { ReaderSettings } from '@/config';
import { readingStart, type ReadingStart } from '@/domain/story';
import type { ReadingProgressState } from './readerControllerTypes';
import { readSavedProgress } from './readerProgressStorage';

/** A story being opened from the Bookshelf, before the app has switched to it. */
export interface OpenedStory {
    id: string;
    story: Parameters<typeof readingStart>[0];
}

export interface UseReaderModeEntryParams {
    story: OpenedStory['story'] | null | undefined;
    readingProgress: ReadingProgressState;
    pendingScrollTargetRef: MutableRefObject<{
        seqIdx: number;
        scIdx: number | null;
        scrollRatio: number;
    } | null>;
    pendingTargetPageRef: MutableRefObject<number | 'last' | null>;
    pendingTargetSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    setReaderPageIndex: Dispatch<SetStateAction<number>>;
    setVisibleScrollChapter: Dispatch<SetStateAction<number>>;
    setSelectedSequence: (val: number | null) => void;
    setSelectedScene: (val: number | null) => void;
    setView: (nextView: string | ((prev: string) => string)) => void;
    setIsSidebarOpen: (open: boolean) => void;
    resetReaderHudTimer: () => void;
    readerSettings: ReaderSettings;
}

/** Opens Reader mode at a given scene, or where the reader left off. */
export function useReaderModeEntry({
    story,
    readingProgress,
    pendingScrollTargetRef,
    pendingTargetPageRef,
    pendingTargetSceneRef,
    setReaderPageIndex,
    setVisibleScrollChapter,
    setSelectedSequence,
    setSelectedScene,
    setView,
    setIsSidebarOpen,
    resetReaderHudTimer,
    readerSettings
}: UseReaderModeEntryParams) {
    const enterReaderMode = useCallback(
        (seqIdx: number | null = null, scIdx: number | null = null, opened?: OpenedStory) => {
            const start: ReadingStart =
                seqIdx !== null
                    ? { seqIdx, sceneIdx: scIdx ?? 0, saved: null }
                    : opened
                      ? readingStart(opened.story, readSavedProgress(opened.id))
                      : readingStart(story || {}, readingProgress);

            setSelectedSequence(start.seqIdx);
            setSelectedScene(start.sceneIdx);
            setVisibleScrollChapter(start.seqIdx);

            if (readerSettings.readingMode === 'scroll') {
                pendingScrollTargetRef.current = {
                    seqIdx: start.seqIdx,
                    scIdx: start.sceneIdx,
                    scrollRatio: start.saved?.scrollRatio ?? 0
                };
            } else if (!start.saved && start.sceneIdx > 0) {
                pendingTargetSceneRef.current = { seqIdx: start.seqIdx, sceneIdx: start.sceneIdx };
                pendingTargetPageRef.current = null;
            } else {
                const page = start.saved?.pageIndex ?? 0;
                pendingTargetPageRef.current = page;
                setReaderPageIndex(page);
                pendingTargetSceneRef.current = null;
            }

            setView('reader');
            setIsSidebarOpen(false);
            resetReaderHudTimer();
        },
        [
            readerSettings.readingMode,
            readingProgress,
            resetReaderHudTimer,
            setIsSidebarOpen,
            setSelectedScene,
            setSelectedSequence,
            setView,
            story
        ]
    );

    return { enterReaderMode };
}
