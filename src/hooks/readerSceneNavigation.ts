/**
 * @module hooks/readerSceneNavigation
 * Scene/page-level Reader navigation: scene jumps, page turning, and
 * return-to-active-audio synchronization.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { UI_DELAYS_MS, layoutWidthPx, type ReaderSettings } from '@/config';
import { measureReaderPages } from '@/views/reader/measureReaderPages';
import type { ReaderChapterItem } from './readerControllerTypes';

export interface UseReaderSceneNavigationParams {
    isTtsSessionActive: () => boolean;
    goToNextReaderChapter: (isProgrammatic?: boolean) => void;
    goToPrevReaderChapter: (isProgrammatic?: boolean) => void;
    storyChapters: ReaderChapterItem[];
    setIsFollowingAudio: (following: boolean) => void;
    isFollowingAudioRef: MutableRefObject<boolean>;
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
    selectedSequence: number | null;
    selectedScene: number | null;
    readerColumnsContainerRef: MutableRefObject<HTMLDivElement | null>;
    readerContainerWidth: number;
    readerTotalPages: number;
    readerPageIndexRef: MutableRefObject<number>;
    setReaderPageIndex: Dispatch<SetStateAction<number>>;
    pendingTargetSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    currentChapter: ReaderChapterItem | null;
    isReaderHudVisible: boolean;
    isTocOpen: boolean;
    isAppearanceOpen: boolean;
    setIsReaderHudVisible: Dispatch<SetStateAction<boolean>>;
    readerScrollContainerRef: MutableRefObject<HTMLDivElement | null>;
    readerSettingsRef: MutableRefObject<ReaderSettings>;
    ttsPlayingSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    setReturnToAudioNonce: Dispatch<SetStateAction<number>>;
}

/** Scene jumps, page turning, and return-to-active-audio; dependency arrays verbatim. */
export function useReaderSceneNavigation({
    isTtsSessionActive,
    goToNextReaderChapter,
    goToPrevReaderChapter,
    storyChapters,
    setIsFollowingAudio,
    isFollowingAudioRef,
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
    selectedSequence,
    selectedScene,
    readerColumnsContainerRef,
    readerContainerWidth,
    readerTotalPages,
    readerPageIndexRef,
    setReaderPageIndex,
    pendingTargetSceneRef,
    currentChapter,
    isReaderHudVisible,
    isTocOpen,
    isAppearanceOpen,
    setIsReaderHudVisible,
    readerScrollContainerRef,
    readerSettingsRef,
    ttsPlayingSceneRef,
    setReturnToAudioNonce
}: UseReaderSceneNavigationParams) {
    const jumpToReaderScene = useCallback(
        (
            seqIdx: number,
            sceneIdx: number,
            dir: 'next' | 'prev' = 'next',
            isProgrammatic = false
        ) => {
            if (seqIdx < 0 || seqIdx >= storyChapters.length) return;
            if (!isProgrammatic && isTtsSessionActive()) {
                setIsFollowingAudio(false);
                isFollowingAudioRef.current = false;
            }
            triggerMicroHaptic([6, 30, 6]);
            setIsSceneTransitioning(true);
            triggerPageSlide(dir);
            setSelectedSequence(seqIdx);
            setSelectedScene(sceneIdx);
            setVisibleScrollChapter(seqIdx);
            setIsTocOpen(false);

            if (readerSettings.readingMode === 'scroll') {
                setTimeout(() => {
                    const targetEl =
                        document.getElementById(`reader-scene-${seqIdx}-${sceneIdx}`) ||
                        document.getElementById(`reader-chapter-${seqIdx}`);
                    if (targetEl) {
                        scrollReaderToElement(targetEl, true);
                    }
                }, UI_DELAYS_MS.scrollRetry);
                saveReadingProgress(seqIdx, sceneIdx, 0);
            } else {
                if (seqIdx === selectedSequence && readerColumnsContainerRef.current) {
                    const sceneEl = document.getElementById(
                        `reader-paginated-scene-${seqIdx}-${sceneIdx}`
                    );
                    const gap = layoutWidthPx() <= 640 ? 24 : 48;
                    const width =
                        readerContainerWidth ||
                        measureReaderPages(readerColumnsContainerRef.current)?.width ||
                        600;
                    if (sceneEl && width > 0 && (sceneIdx === 0 || sceneEl.offsetLeft > 0)) {
                        const targetPage = Math.max(
                            0,
                            Math.min(
                                Math.floor(sceneEl.offsetLeft / (width + gap)),
                                Math.max(1, readerTotalPages) - 1
                            )
                        );
                        readerPageIndexRef.current = targetPage;
                        setReaderPageIndex(targetPage);
                        saveReadingProgress(seqIdx, sceneIdx, targetPage);
                    } else {
                        pendingTargetSceneRef.current = { seqIdx, sceneIdx };
                    }
                } else {
                    readerPageIndexRef.current = 0;
                    setReaderPageIndex(0);
                    pendingTargetSceneRef.current = { seqIdx, sceneIdx };
                }
            }
            setTimeout(() => setIsSceneTransitioning(false), UI_DELAYS_MS.sceneTransition);
        },
        [
            isFollowingAudioRef,
            isTtsSessionActive,
            readerContainerWidth,
            readerSettings.readingMode,
            readerTotalPages,
            saveReadingProgress,
            scrollReaderToElement,
            selectedSequence,
            setIsFollowingAudio,
            setSelectedScene,
            setSelectedSequence,
            storyChapters.length,
            triggerMicroHaptic,
            triggerPageSlide
        ]
    );

    const goToNextReaderScene = useCallback(() => {
        goToNextReaderChapter();
    }, [goToNextReaderChapter]);

    const turnReaderPage = useCallback(
        (delta: number, isProgrammatic = false) => {
            if (isReaderHudVisible && !isTocOpen && !isAppearanceOpen && !isProgrammatic) {
                setIsReaderHudVisible(false);
            }
            if (!isProgrammatic && isTtsSessionActive()) {
                setIsFollowingAudio(false);
                isFollowingAudioRef.current = false;
            }
            if (readerSettings.readingMode === 'scroll') {
                if (readerScrollContainerRef.current) {
                    const el = readerScrollContainerRef.current;
                    const scrollAmount = Math.max(150, el.clientHeight - 48);
                    el.scrollBy({
                        top: delta > 0 ? scrollAmount : -scrollAmount,
                        behavior: 'smooth'
                    });
                }
                return;
            }

            const findSceneForPage = (targetPg: number): number => {
                if (!readerColumnsContainerRef.current) return selectedScene || 0;
                const scenes = currentChapter?.scenes || [];
                const gap = layoutWidthPx() <= 640 ? 24 : 48;
                const width = readerContainerWidth || 600;
                const pageLeft = targetPg * (width + gap);
                let foundSc = 0;
                for (let i = 0; i < scenes.length; i++) {
                    const s = scenes[i];
                    const sEl = document.getElementById(
                        `reader-paginated-scene-${selectedSequence}-${s.sceneIdx}`
                    );
                    if (sEl && sEl.offsetLeft <= pageLeft + width / 2) {
                        foundSc = s.sceneIdx;
                    }
                }
                return foundSc;
            };

            if (isProgrammatic || Math.abs(delta) > 1) {
                const currentPg = readerPageIndexRef.current;
                const nextPg = Math.max(
                    0,
                    Math.min(Math.max(1, readerTotalPages) - 1, currentPg + delta)
                );
                if (nextPg !== currentPg) {
                    triggerMicroHaptic(8);
                    triggerPageSlide(delta > 0 ? 'next' : 'prev');
                    readerPageIndexRef.current = nextPg;
                    setReaderPageIndex(nextPg);
                    const currentSc = findSceneForPage(nextPg);
                    setSelectedScene(currentSc);
                    saveReadingProgress(selectedSequence, currentSc, nextPg);
                }
                return;
            }

            if (delta > 0) {
                if (readerPageIndexRef.current + 1 < readerTotalPages) {
                    triggerMicroHaptic(8);
                    triggerPageSlide('next');
                    const next = readerPageIndexRef.current + 1;
                    readerPageIndexRef.current = next;
                    setReaderPageIndex(next);
                    const currentSc = findSceneForPage(next);
                    setSelectedScene(currentSc);
                    saveReadingProgress(selectedSequence, currentSc, next);
                } else {
                    goToNextReaderChapter(false);
                }
            } else if (delta < 0) {
                if (readerPageIndexRef.current > 0) {
                    triggerMicroHaptic(8);
                    triggerPageSlide('prev');
                    const next = readerPageIndexRef.current - 1;
                    readerPageIndexRef.current = next;
                    setReaderPageIndex(next);
                    const currentSc = findSceneForPage(next);
                    setSelectedScene(currentSc);
                    saveReadingProgress(selectedSequence, currentSc, next);
                } else {
                    goToPrevReaderChapter(false);
                }
            }
        },
        [
            currentChapter?.scenes,
            goToNextReaderChapter,
            goToPrevReaderChapter,
            isAppearanceOpen,
            isFollowingAudioRef,
            isReaderHudVisible,
            isTocOpen,
            isTtsSessionActive,
            readerContainerWidth,
            readerSettings.readingMode,
            readerTotalPages,
            saveReadingProgress,
            selectedScene,
            selectedSequence,
            setIsFollowingAudio,
            setSelectedScene,
            triggerMicroHaptic,
            triggerPageSlide
        ]
    );

    const returnToActiveAudio = useCallback(() => {
        const active = ttsPlayingSceneRef.current;
        setIsFollowingAudio(true);
        isFollowingAudioRef.current = true;
        if (active) {
            if (readerSettingsRef.current?.readingMode === 'paginated') {
                if (active.seqIdx !== selectedSequence) {
                    jumpToReaderScene(active.seqIdx, active.sceneIdx, 'next', true);
                }
            } else {
                const targetEl =
                    document.getElementById(`reader-scene-${active.seqIdx}-${active.sceneIdx}`) ||
                    document.getElementById(`reader-chapter-${active.seqIdx}`);
                if (targetEl) {
                    scrollReaderToElement(targetEl, true);
                }
            }
        }
        setReturnToAudioNonce((n) => n + 1);
    }, [
        isFollowingAudioRef,
        jumpToReaderScene,
        scrollReaderToElement,
        selectedSequence,
        setIsFollowingAudio,
        setReturnToAudioNonce,
        ttsPlayingSceneRef
    ]);

    return {
        jumpToReaderScene,
        goToNextReaderScene,
        turnReaderPage,
        returnToActiveAudio
    };
}
