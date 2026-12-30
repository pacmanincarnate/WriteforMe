/**
 * @module hooks/readerNavigation
 * Chapter-level Reader navigation: the TTS-session-active check, chapter jumps,
 * and next/previous chapter stepping with audio-follow interruption.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { UI_DELAYS_MS, type ReaderSettings } from '@/config';
import type { ReaderChapterItem } from './readerControllerTypes';
import { readerScrollTarget } from './readerScrollTarget';

export interface UseReaderChapterNavigationParams {
    ttsStatusRef: MutableRefObject<string>;
    ttsPlayingSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    setIsFollowingAudio: (following: boolean) => void;
    isFollowingAudioRef: MutableRefObject<boolean>;
    showToast: (message: string, variant?: 'success' | 'error' | 'info' | 'warning') => void;
    triggerMicroHaptic: (pattern: number | number[]) => void;
    setIsSceneTransitioning: Dispatch<SetStateAction<boolean>>;
    triggerPageSlide: (dir: string) => void;
    setSelectedSequence: (val: number | null) => void;
    setSelectedScene: (val: number | null) => void;
    setVisibleScrollChapter: Dispatch<SetStateAction<number>>;
    setIsTocOpen: Dispatch<SetStateAction<boolean>>;
    readerSettings: ReaderSettings;
    scrollReaderToElement: (targetEl: HTMLElement | null, smooth?: boolean) => void;
    saveReadingProgress: (
        seqIdx: number | null,
        sceneIdx: number | null,
        pageIdx?: number,
        scrollRatio?: number
    ) => void;
    pendingTargetPageRef: MutableRefObject<number | 'last' | null>;
    readerPageIndexRef: MutableRefObject<number>;
    setReaderPageIndex: Dispatch<SetStateAction<number>>;
    currentChapterIndex: number;
    storyChapters: ReaderChapterItem[];
    /** Every planned scene has text. */
    isFinished: boolean;
}

/** Chapter jumps and next/previous stepping; interrupts Audio-Follow on manual navigation. */
export function useReaderChapterNavigation({
    ttsStatusRef,
    ttsPlayingSceneRef,
    setIsFollowingAudio,
    isFollowingAudioRef,
    showToast,
    triggerMicroHaptic,
    setIsSceneTransitioning,
    triggerPageSlide,
    setSelectedSequence,
    setSelectedScene,
    setVisibleScrollChapter,
    setIsTocOpen,
    readerSettings,
    scrollReaderToElement,
    saveReadingProgress,
    pendingTargetPageRef,
    readerPageIndexRef,
    setReaderPageIndex,
    currentChapterIndex,
    storyChapters,
    isFinished
}: UseReaderChapterNavigationParams) {
    const isTtsSessionActive = useCallback(
        () =>
            ['playing', 'paused', 'generating', 'loading-model', 'loading-library'].includes(
                ttsStatusRef.current
            ) || Boolean(ttsPlayingSceneRef.current),
        [ttsPlayingSceneRef, ttsStatusRef]
    );

    const jumpToReaderChapter = useCallback(
        (
            chapterIdx: number,
            initialPage: number | 'last' = 0,
            dir: 'next' | 'prev' = 'next',
            isProgrammatic = false
        ) => {
            if (chapterIdx < 0 || chapterIdx >= storyChapters.length) return;
            if (!isProgrammatic && isTtsSessionActive()) {
                setIsFollowingAudio(false);
                isFollowingAudioRef.current = false;
            }
            triggerMicroHaptic([6, 30, 6]);
            setIsSceneTransitioning(true);
            triggerPageSlide(dir);
            setSelectedSequence(chapterIdx);
            setSelectedScene(0);
            if (storyChapters[chapterIdx]?.hasAnyProse) setVisibleScrollChapter(chapterIdx);
            setIsTocOpen(false);

            if (readerSettings.readingMode === 'scroll') {
                setTimeout(() => {
                    const targetEl = readerScrollTarget(chapterIdx);
                    if (targetEl) {
                        scrollReaderToElement(targetEl, true);
                    }
                }, UI_DELAYS_MS.scrollRetry);
                saveReadingProgress(chapterIdx, 0, 0);
            } else {
                if (initialPage === -1 || initialPage === 'last') {
                    pendingTargetPageRef.current = 'last';
                } else {
                    pendingTargetPageRef.current = initialPage;
                    readerPageIndexRef.current = initialPage;
                    setReaderPageIndex(initialPage);
                }
                if (initialPage !== -1 && initialPage !== 'last') {
                    saveReadingProgress(chapterIdx, 0, initialPage);
                }
            }
            setTimeout(() => setIsSceneTransitioning(false), UI_DELAYS_MS.sceneTransition);
        },
        [
            isFollowingAudioRef,
            isTtsSessionActive,
            readerSettings.readingMode,
            saveReadingProgress,
            scrollReaderToElement,
            setIsFollowingAudio,
            setSelectedScene,
            setSelectedSequence,
            storyChapters,
            triggerMicroHaptic,
            triggerPageSlide
        ]
    );

    // Turning the page stops once where the text stops. From there it goes on to the next chapter
    // with text, so nobody pages through a row of empty ones.
    const goToNextReaderChapter = useCallback(
        (isProgrammatic = false) => {
            const isWritten = storyChapters[currentChapterIndex]?.hasAnyProse;
            const next = storyChapters.findIndex(
                (chapter, index) => index > currentChapterIndex && (isWritten || chapter.hasAnyProse)
            );
            if (next >= 0) {
                jumpToReaderChapter(next, 0, 'next', isProgrammatic);
            } else if (isWritten) {
                triggerMicroHaptic([6, 30, 6]);
                showToast(isFinished ? 'The end' : 'The rest is not written yet', 'info');
            }
        },
        [
            currentChapterIndex,
            isFinished,
            jumpToReaderChapter,
            showToast,
            storyChapters,
            triggerMicroHaptic
        ]
    );

    const goToPrevReaderChapter = useCallback(
        (isProgrammatic = false) => {
            const isWritten = storyChapters[currentChapterIndex]?.hasAnyProse;
            const previous = storyChapters.findLastIndex(
                (chapter, index) => index < currentChapterIndex && (isWritten || chapter.hasAnyProse)
            );
            if (previous >= 0) {
                jumpToReaderChapter(previous, 'last', 'prev', isProgrammatic);
            } else {
                triggerMicroHaptic([6, 30, 6]);
            }
        },
        [currentChapterIndex, jumpToReaderChapter, storyChapters, triggerMicroHaptic]
    );

    return {
        isTtsSessionActive,
        jumpToReaderChapter,
        goToNextReaderChapter,
        goToPrevReaderChapter
    };
}
