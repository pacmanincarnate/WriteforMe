/**
 * @module hooks/readerControllerTypes
 * Public contracts for the e-book Reader controller: scene/chapter/flat-scene
 * items, reading-progress state, and the useReaderController parameter/result
 * interfaces.
 */

import type { Dispatch, MutableRefObject, SetStateAction, TouchEvent } from 'react';
import type { ReaderSettings } from '@/config';
import type { OpenedStory } from './readerModeEntry';

export interface ReaderSceneItem {
    seqIdx: number;
    sceneIdx: number;
    scene: Record<string, unknown>;
    sceneKey: string;
    hasProse: boolean;
    proseText: string;
    wordCount: number;
    readingTime: number;
}

export interface ReaderChapterItem {
    chapterIndex: number;
    seqIdx: number;
    chapterNumber: string | number;
    title: string;
    summary: string;
    sequence: Record<string, unknown>;
    scenes: ReaderSceneItem[];
    totalWords: number;
    hasAnyProse: boolean;
}

export interface FlatReaderSceneItem extends ReaderSceneItem {
    sequence: Record<string, unknown>;
}

export interface ReadingProgressState {
    storyId?: string;
    sequenceIndex?: number;
    sceneIndex?: number;
    pageIndex?: number;
    scrollRatio?: number;
    timestamp?: string;
    completedScenes?: Record<string, boolean>;
}

export interface UseReaderControllerParams {
    activeStoryId: string;
    story: Record<string, unknown> | null | undefined;
    selectedSequence: number | null;
    setSelectedSequence: (val: number | null) => void;
    selectedScene: number | null;
    setSelectedScene: (val: number | null) => void;
    view: string;
    setView: (nextView: string | ((prev: string) => string)) => void;
    theme: string;
    setIsSidebarOpen: (open: boolean) => void;
    showToast: (message: string, variant?: 'success' | 'error' | 'info' | 'warning') => void;
    ttsStatusRef: MutableRefObject<string>;
    ttsPlayingSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    setIsFollowingAudio: (following: boolean) => void;
    isFollowingAudioRef: MutableRefObject<boolean>;
    setReturnToAudioNonce: Dispatch<SetStateAction<number>>;
}

export interface UseReaderControllerResult {
    readerSettings: ReaderSettings;
    setReaderSettings: Dispatch<SetStateAction<ReaderSettings>>;
    readerSettingsRef: MutableRefObject<ReaderSettings>;
    updateReaderSetting: <K extends keyof ReaderSettings>(key: K, val: ReaderSettings[K]) => void;
    readingProgress: ReadingProgressState;
    setReadingProgress: Dispatch<SetStateAction<ReadingProgressState>>;
    readerPageIndex: number;
    setReaderPageIndex: Dispatch<SetStateAction<number>>;
    readerPageIndexRef: MutableRefObject<number>;
    readerTotalPages: number;
    setReaderTotalPages: Dispatch<SetStateAction<number>>;
    isReaderHudVisible: boolean;
    setIsReaderHudVisible: Dispatch<SetStateAction<boolean>>;
    isTocOpen: boolean;
    setIsTocOpen: Dispatch<SetStateAction<boolean>>;
    isAppearanceOpen: boolean;
    setIsAppearanceOpen: Dispatch<SetStateAction<boolean>>;
    tocSearchQuery: string;
    setTocSearchQuery: Dispatch<SetStateAction<string>>;
    isFullscreen: boolean;
    pageSlideDirection: string | null;
    isSceneTransitioning: boolean;
    readerContainerWidth: number;
    visibleScrollChapter: number;
    setVisibleScrollChapter: Dispatch<SetStateAction<number>>;
    readerScrollContainerRef: MutableRefObject<HTMLDivElement | null>;
    readerColumnsContainerRef: MutableRefObject<HTMLDivElement | null>;
    visibleScrollSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number }>;
    isProgrammaticScrollRef: MutableRefObject<boolean>;
    flatStoryScenesRef: MutableRefObject<FlatReaderSceneItem[]>;
    touchDragOffset: number;
    isTouchDragging: boolean;
    touchHasDraggedRef: MutableRefObject<boolean>;
    justTappedRef: MutableRefObject<boolean>;
    storyChapters: ReaderChapterItem[];
    currentChapterIndex: number;
    currentChapter: ReaderChapterItem | null;
    flatStoryScenes: FlatReaderSceneItem[];
    currentFlatSceneIndex: number;
    currentReaderSceneItem: FlatReaderSceneItem | null;
    scrollReaderToElement: (targetEl: HTMLElement | null, smooth?: boolean) => void;
    toggleReaderHud: (forceState?: boolean) => void;
    resetReaderHudTimer: () => void;
    saveReadingProgress: (
        seqIdx: number | null,
        sceneIdx: number | null,
        pageIdx?: number,
        scrollRatio?: number
    ) => void;
    triggerMicroHaptic: (pattern: number | number[]) => void;
    jumpToReaderChapter: (
        chapterIdx: number,
        initialPage?: number | 'last',
        dir?: 'next' | 'prev',
        isProgrammatic?: boolean
    ) => void;
    goToNextReaderChapter: (isProgrammatic?: boolean) => void;
    goToPrevReaderChapter: (isProgrammatic?: boolean) => void;
    jumpToReaderScene: (
        seqIdx: number,
        sceneIdx: number,
        dir?: 'next' | 'prev',
        isProgrammatic?: boolean
    ) => void;
    goToNextReaderScene: () => void;
    turnReaderPage: (delta: number, isProgrammatic?: boolean) => void;
    returnToActiveAudio: () => void;
    enterReaderMode: (seqIdx?: number | null, scIdx?: number | null, opened?: OpenedStory) => void;
    toggleFullscreen: () => void;
    handleReaderTouchStart: (e: TouchEvent<HTMLElement>) => void;
    handleReaderTouchMove: (e: TouchEvent<HTMLElement>) => void;
    handleReaderTouchEnd: (e: TouchEvent<HTMLElement>) => void;
}
