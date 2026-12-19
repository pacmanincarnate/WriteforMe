/**
 * @module hooks/readerModeEntry
 * Reader mode entry: resolves the target sequence/scene/page from reading
 * progress or the current selection, queues pending scroll/page targets, and
 * switches the view to Reader.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { ReaderSettings } from '@/config';
import type { ReadingProgressState, ReaderChapterItem } from './readerControllerTypes';

export interface UseReaderModeEntryParams {
    readingProgress: ReadingProgressState;
    selectedSequence: number | null;
    selectedScene: number | null;
    readerPageIndex: number;
    storyChapters: ReaderChapterItem[];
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

/** Resumes or starts Reader mode at the saved progress or current selection. */
export function useReaderModeEntry({
    readingProgress,
    selectedSequence,
    selectedScene,
    readerPageIndex,
    storyChapters,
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
        (seqIdx: number | null = null, scIdx: number | null = null) => {
            let targetSeq = seqIdx;
            let targetSc = scIdx;
            let targetPage: number | null = null;

            if (targetSeq === null) {
                if (readingProgress.sequenceIndex !== undefined) {
                    targetSeq = readingProgress.sequenceIndex;
                    targetSc =
                        readingProgress.sceneIndex !== undefined ? readingProgress.sceneIndex : 0;
                    targetPage = readingProgress.pageIndex || 0;
                } else if (selectedSequence !== null && selectedSequence !== undefined) {
                    targetSeq = selectedSequence;
                    targetSc =
                        selectedScene !== null && selectedScene !== undefined ? selectedScene : 0;
                    targetPage = readerPageIndex || 0;
                } else {
                    const firstWithProse =
                        storyChapters.find((ch) => ch.hasAnyProse) || storyChapters[0];
                    targetSeq = firstWithProse ? firstWithProse.seqIdx : 0;
                    targetSc = 0;
                    targetPage = 0;
                }
            }

            setSelectedSequence(targetSeq);
            setSelectedScene(targetSc !== null && targetSc !== undefined ? targetSc : 0);
            setVisibleScrollChapter(targetSeq);

            if (readerSettings.readingMode === 'scroll') {
                pendingScrollTargetRef.current = {
                    seqIdx: targetSeq,
                    scIdx: targetSc,
                    scrollRatio:
                        seqIdx === null && readingProgress.scrollRatio
                            ? readingProgress.scrollRatio
                            : 0
                };
            } else if (seqIdx === null) {
                if (targetPage !== null && targetPage !== undefined) {
                    pendingTargetPageRef.current = targetPage;
                    setReaderPageIndex(targetPage);
                } else {
                    pendingTargetPageRef.current = 0;
                    setReaderPageIndex(0);
                }
                pendingTargetSceneRef.current = null;
            } else if (targetSc !== null && targetSc !== undefined && targetSc > 0) {
                pendingTargetSceneRef.current = { seqIdx: targetSeq, sceneIdx: targetSc };
                pendingTargetPageRef.current = null;
            } else if (targetPage !== null && targetPage !== undefined) {
                pendingTargetPageRef.current = targetPage;
                setReaderPageIndex(targetPage);
                pendingTargetSceneRef.current = null;
            } else {
                pendingTargetPageRef.current = 0;
                setReaderPageIndex(0);
                pendingTargetSceneRef.current = null;
            }

            setView('reader');
            setIsSidebarOpen(false);
            resetReaderHudTimer();
        },
        [
            readerPageIndex,
            readerSettings.readingMode,
            readingProgress.pageIndex,
            readingProgress.sceneIndex,
            readingProgress.scrollRatio,
            readingProgress.sequenceIndex,
            resetReaderHudTimer,
            selectedScene,
            selectedSequence,
            setIsSidebarOpen,
            setSelectedScene,
            setSelectedSequence,
            setView,
            storyChapters
        ]
    );

    return { enterReaderMode };
}
