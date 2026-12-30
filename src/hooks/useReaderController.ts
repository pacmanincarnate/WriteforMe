/**
 * @module hooks/useReaderController
 * E-book Reader state machine orchestrator: composes the reader UI state,
 * progress storage, chapter model, navigation, mode entry, environment/layout
 * effects, and touch gesture sub-hooks; keeps settings state, haptics,
 * fullscreen, and the keyboard effect inline.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_READER_SETTINGS, STORAGE_KEYS, type ReaderSettings } from '@/config';
import { nextOutlineStep } from '@/domain/story';
import { safeLocalStorageSet } from '@/utils';
import { useReaderChapterModel } from './readerChapterModel';
import { useReaderChapterNavigation } from './readerNavigation';
import { useReaderEnvironmentEffects } from './readerEnvironmentEffects';
import { useReaderLayoutEffects } from './readerLayoutEffects';
import { useReaderModeEntry } from './readerModeEntry';
import { useReaderProgressStorage, useSaveReadingProgress } from './readerProgressStorage';
import { useReaderSceneNavigation } from './readerSceneNavigation';
import { useReaderTouchGestures } from './readerTouchGestures';
import { useReaderUiState } from './readerUiState';
import type {
    FlatReaderSceneItem,
    UseReaderControllerParams,
    UseReaderControllerResult
} from './readerControllerTypes';

export type {
    FlatReaderSceneItem,
    ReaderChapterItem,
    ReaderSceneItem,
    ReadingProgressState,
    UseReaderControllerParams,
    UseReaderControllerResult
} from './readerControllerTypes';

export function useReaderController({
    activeStoryId,
    story,
    selectedSequence,
    setSelectedSequence,
    selectedScene,
    setSelectedScene,
    view,
    setView,
    theme,
    setIsSidebarOpen,
    showToast,
    ttsStatusRef,
    ttsPlayingSceneRef,
    setIsFollowingAudio,
    isFollowingAudioRef,
    setReturnToAudioNonce
}: UseReaderControllerParams): UseReaderControllerResult {
    const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() => {
        try {
            const saved = localStorage.getItem(STORAGE_KEYS.readerSettings);
            if (saved) {
                const parsed = JSON.parse(saved) as Partial<ReaderSettings>;
                if ((parsed.ttsDevice as string | undefined) === 'auto') {
                    parsed.ttsDevice = 'wasm';
                }
                return { ...DEFAULT_READER_SETTINGS, ...parsed };
            }
            return DEFAULT_READER_SETTINGS;
        } catch {
            return DEFAULT_READER_SETTINGS;
        }
    });

    useEffect(() => {
        safeLocalStorageSet(STORAGE_KEYS.readerSettings, JSON.stringify(readerSettings));
    }, [readerSettings]);
    const readerSettingsRef = useRef<ReaderSettings>(readerSettings);
    readerSettingsRef.current = readerSettings;

    const updateReaderSetting = useCallback(
        <K extends keyof ReaderSettings>(key: K, val: ReaderSettings[K]): void => {
            setReaderSettings((prev) => ({ ...prev, [key]: val }));
        },
        []
    );

    const flatStoryScenesRef = useRef<FlatReaderSceneItem[]>([]);

    const { readingProgress, setReadingProgress } = useReaderProgressStorage(activeStoryId);

    const {
        readerPageIndex,
        setReaderPageIndex,
        readerPageIndexRef,
        readerTotalPages,
        setReaderTotalPages,
        isReaderHudVisible,
        setIsReaderHudVisible,
        isTocOpen,
        setIsTocOpen,
        isAppearanceOpen,
        setIsAppearanceOpen,
        tocSearchQuery,
        setTocSearchQuery,
        isFullscreen,
        setIsFullscreen,
        pageSlideDirection,
        isSceneTransitioning,
        setIsSceneTransitioning,
        readerContainerWidth,
        setReaderContainerWidth,
        pendingTargetPageRef,
        pendingTargetSceneRef,
        pendingScrollTargetRef,
        readerScrollContainerRef,
        readerColumnsContainerRef,
        visibleScrollSceneRef,
        isProgrammaticScrollRef,
        scrollReaderToElement,
        touchDragOffset,
        setTouchDragOffset,
        isTouchDragging,
        setIsTouchDragging,
        touchHasDraggedRef,
        touchStartXRef,
        touchStartYRef,
        touchStartTimeRef,
        justTappedRef,
        touchLastXRef,
        touchLastTimeRef,
        touchVelocityRef,
        touchIsHorizontalRef,
        triggerPageSlide,
        toggleReaderHud,
        resetReaderHudTimer,
    } = useReaderUiState();

    const isFinished = nextOutlineStep(story || {}).kind === 'done';
    const saveReadingProgress = useSaveReadingProgress({ activeStoryId, flatStoryScenesRef, setReadingProgress });

    const {
        storyChapters,
        currentChapterIndex,
        currentChapter,
        visibleScrollChapter,
        setVisibleScrollChapter,
        flatStoryScenes,
        currentFlatSceneIndex,
        currentReaderSceneItem
    } = useReaderChapterModel({ story, selectedSequence, selectedScene, flatStoryScenesRef });

    const triggerMicroHaptic = useCallback((pattern: number | number[]) => {
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(pattern);
            }
        } catch {
            // Ignore environments without vibration API support
        }
    }, []);

    useReaderEnvironmentEffects({ view, theme, readerSettings });

    const {
        isTtsSessionActive,
        jumpToReaderChapter,
        goToNextReaderChapter,
        goToPrevReaderChapter
    } = useReaderChapterNavigation({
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
    });

    const {
        jumpToReaderScene,
        goToNextReaderScene,
        turnReaderPage,
        returnToActiveAudio
    } = useReaderSceneNavigation({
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
    });

    const { enterReaderMode } = useReaderModeEntry({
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
    });

    const toggleFullscreen = useCallback(() => {
        if (!document.fullscreenElement) {
            document.documentElement
                .requestFullscreen()
                .then(() => setIsFullscreen(true))
                .catch(() => {});
        } else if (document.exitFullscreen) {
            document
                .exitFullscreen()
                .then(() => setIsFullscreen(false))
                .catch(() => {});
        }
    }, []);

    useReaderLayoutEffects({
        view,
        readerSettings,
        selectedSequence,
        scrollReaderToElement,
        pendingScrollTargetRef,
        readerScrollContainerRef,
        readerColumnsContainerRef,
        setReaderContainerWidth,
        readerContainerWidth,
        setReaderTotalPages,
        pendingTargetSceneRef,
        pendingTargetPageRef,
        currentChapter,
        readerPageIndex,
        readerPageIndexRef,
        setReaderPageIndex,
        saveReadingProgress
    });

    // Keyboard listener for reader mode
    useEffect(() => {
        if (view !== 'reader') return;

        const handleKeyDown = (e: KeyboardEvent): void => {
            if (isTocOpen && e.key === 'Escape') {
                setIsTocOpen(false);
                return;
            }
            const targetEl = e.target as HTMLElement | null;
            if (
                targetEl &&
                (targetEl.tagName === 'INPUT' ||
                    targetEl.tagName === 'TEXTAREA' ||
                    targetEl.isContentEditable)
            ) {
                return;
            }
            // The contents lie over the page: only their own key works.
            if (isTocOpen && e.key.toLowerCase() !== 't') return;
            // Space presses the button that has the focus.
            if (e.key === ' ' && targetEl?.closest?.('button, a, [role="button"]')) return;

            const isNextPage =
                e.key === 'ArrowRight' ||
                e.key === 'PageDown' ||
                e.key === 'ArrowDown' ||
                (e.key === ' ' && !e.shiftKey) ||
                e.code === 'PageDown' ||
                e.code === 'ArrowRight';
            const isPrevPage =
                e.key === 'ArrowLeft' ||
                e.key === 'PageUp' ||
                e.key === 'ArrowUp' ||
                (e.key === ' ' && e.shiftKey) ||
                e.code === 'PageUp' ||
                e.code === 'ArrowLeft';

            if (isNextPage) {
                e.preventDefault();
                turnReaderPage(1);
            } else if (isPrevPage) {
                e.preventDefault();
                turnReaderPage(-1);
            } else if (e.key === 'Escape') {
                if (isAppearanceOpen) setIsAppearanceOpen(false);
                else setView('writer');
            } else if (e.key === 't' || e.key === 'T') {
                setIsTocOpen((prev) => !prev);
                setIsAppearanceOpen(false);
            } else if (e.key === 'a' || e.key === 'A') {
                setIsAppearanceOpen((prev) => !prev);
                setIsTocOpen(false);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [
        view,
        readerPageIndex,
        readerTotalPages,
        isTocOpen,
        isAppearanceOpen,
        currentChapterIndex,
        storyChapters,
        readerSettings.readingMode,
        setView,
        turnReaderPage
    ]);

    const {
        handleReaderTouchStart,
        handleReaderTouchMove,
        handleReaderTouchEnd
    } = useReaderTouchGestures({
        readerSettings,
        readerContainerWidth,
        readerPageIndex,
        currentChapterIndex,
        readerTotalPages,
        storyChapters,
        toggleReaderHud,
        turnReaderPage,
        setIsTouchDragging,
        setTouchDragOffset,
        touchHasDraggedRef,
        justTappedRef,
        touchStartXRef,
        touchStartYRef,
        touchStartTimeRef,
        touchLastXRef,
        touchLastTimeRef,
        touchVelocityRef,
        touchIsHorizontalRef
    });

    return {
        readerSettings,
        setReaderSettings,
        readerSettingsRef,
        updateReaderSetting,
        readingProgress,
        setReadingProgress,
        readerPageIndex,
        setReaderPageIndex,
        readerPageIndexRef,
        readerTotalPages,
        setReaderTotalPages,
        isReaderHudVisible,
        setIsReaderHudVisible,
        isTocOpen,
        setIsTocOpen,
        isAppearanceOpen,
        setIsAppearanceOpen,
        tocSearchQuery,
        setTocSearchQuery,
        isFullscreen,
        pageSlideDirection,
        isSceneTransitioning,
        readerContainerWidth,
        visibleScrollChapter,
        setVisibleScrollChapter,
        readerScrollContainerRef,
        readerColumnsContainerRef,
        visibleScrollSceneRef,
        isProgrammaticScrollRef,
        flatStoryScenesRef,
        touchDragOffset,
        isTouchDragging,
        touchHasDraggedRef,
        justTappedRef,
        storyChapters,
        currentChapterIndex,
        currentChapter,
        flatStoryScenes,
        currentFlatSceneIndex,
        currentReaderSceneItem,
        scrollReaderToElement,
        toggleReaderHud,
        resetReaderHudTimer,
        saveReadingProgress,
        triggerMicroHaptic,
        jumpToReaderChapter,
        goToNextReaderChapter,
        goToPrevReaderChapter,
        jumpToReaderScene,
        goToNextReaderScene,
        turnReaderPage,
        returnToActiveAudio,
        enterReaderMode,
        toggleFullscreen,
        handleReaderTouchStart,
        handleReaderTouchMove,
        handleReaderTouchEnd
    };
}
