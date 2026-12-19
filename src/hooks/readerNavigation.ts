/**
 * @module hooks/readerNavigation
 * Chapter-level Reader navigation: the TTS-session-active check, chapter jumps,
 * and next/previous chapter stepping with audio-follow interruption.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { UI_DELAYS_MS, type ReaderSettings } from '@/config';
import type { ReaderChapterItem } from './readerControllerTypes';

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
    storyChapters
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
            setVisibleScrollChapter(chapterIdx);
            setIsTocOpen(false);

            if (readerSettings.readingMode === 'scroll') {
                setTimeout(() => {
                    const targetEl = document.getElementById(`reader-chapter-${chapterIdx}`);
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
            storyChapters.length,
            triggerMicroHaptic,
            triggerPageSlide
        ]
    );

    const goToNextReaderChapter = useCallback(
        (isProgrammatic = false) => {
            if (currentChapterIndex < storyChapters.length - 1) {
                jumpToReaderChapter(currentChapterIndex + 1, 0, 'next', isProgrammatic);
            } else {
                triggerMicroHaptic([6, 30, 6]);
                showToast("You've reached the end of the manuscript!", 'info');
            }
        },
        [
            currentChapterIndex,
            jumpToReaderChapter,
            showToast,
            storyChapters.length,
            triggerMicroHaptic
        ]
    );

    const goToPrevReaderChapter = useCallback(
        (isProgrammatic = false) => {
            if (currentChapterIndex > 0) {
                jumpToReaderChapter(currentChapterIndex - 1, 'last', 'prev', isProgrammatic);
            } else {
                triggerMicroHaptic([6, 30, 6]);
            }
        },
        [currentChapterIndex, jumpToReaderChapter, triggerMicroHaptic]
    );

    return {
        isTtsSessionActive,
        jumpToReaderChapter,
        goToNextReaderChapter,
        goToPrevReaderChapter
    };
}
