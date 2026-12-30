/**
 * @module hooks/readerUiState
 * Reader view state bundle: page index/total, HUD, TOC, appearance, fullscreen,
 * slide/transition flags, container width, pending navigation targets, layout
 * refs, touch-drag state, and the scroll/page-slide/HUD timer helpers.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/** Owns every Reader UI state slice; takes no external inputs. */
export function useReaderUiState() {
    const [readerPageIndex, setReaderPageIndex] = useState(0);
    const readerPageIndexRef = useRef(readerPageIndex);
    readerPageIndexRef.current = readerPageIndex;
    const [readerTotalPages, setReaderTotalPages] = useState(1);
    const [isReaderHudVisible, setIsReaderHudVisible] = useState(true);
    const [isTocOpen, setIsTocOpen] = useState(false);
    const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
    const [tocSearchQuery, setTocSearchQuery] = useState('');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [pageSlideDirection, setPageSlideDirection] = useState<string | null>(null);
    const [isSceneTransitioning, setIsSceneTransitioning] = useState(false);
    const [readerContainerWidth, setReaderContainerWidth] = useState(0);
    const pendingTargetPageRef = useRef<number | 'last' | null>(null);
    const pendingTargetSceneRef = useRef<{ seqIdx: number; sceneIdx: number } | null>(null);
    const pendingScrollTargetRef = useRef<{
        seqIdx: number;
        scIdx: number | null;
        scrollRatio: number;
    } | null>(null);
    const pageSlideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const readerScrollContainerRef = useRef<HTMLDivElement | null>(null);
    const readerColumnsContainerRef = useRef<HTMLDivElement | null>(null);
    const visibleScrollSceneRef = useRef<{ seqIdx: number; sceneIdx: number }>({
        seqIdx: 0,
        sceneIdx: 0
    });
    const isProgrammaticScrollRef = useRef(false);
    const hudTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const scrollReaderToElement = useCallback((targetEl: HTMLElement | null, smooth = true) => {
        const container = readerScrollContainerRef.current;
        if (!container || !targetEl) return;
        isProgrammaticScrollRef.current = true;
        setTimeout(() => {
            isProgrammaticScrollRef.current = false;
        }, 650);
        const containerRect = container.getBoundingClientRect();
        const targetRect = targetEl.getBoundingClientRect();
        const targetScrollTop = container.scrollTop + (targetRect.top - containerRect.top) - 30;
        container.scrollTo({
            top: Math.max(0, targetScrollTop),
            behavior: smooth ? 'smooth' : 'auto'
        });
    }, []);

    const [touchDragOffset, setTouchDragOffset] = useState(0);
    const [isTouchDragging, setIsTouchDragging] = useState(false);
    const touchHasDraggedRef = useRef(false);
    const touchStartXRef = useRef<number | null>(null);
    const touchStartYRef = useRef<number | null>(null);
    const touchStartTimeRef = useRef(0);
    const justTappedRef = useRef(false);
    const touchLastXRef = useRef(0);
    const touchLastTimeRef = useRef(0);
    const touchVelocityRef = useRef(0);
    const touchIsHorizontalRef = useRef<boolean | null>(null);

    const triggerPageSlide = useCallback((dir: string) => {
        setPageSlideDirection(dir);
        if (pageSlideTimerRef.current) clearTimeout(pageSlideTimerRef.current);
        pageSlideTimerRef.current = setTimeout(() => {
            setPageSlideDirection(null);
        }, 300);
    }, []);
    useEffect(
        () => () => {
            if (pageSlideTimerRef.current) clearTimeout(pageSlideTimerRef.current);
        },
        []
    );

    const toggleReaderHud = useCallback((forceState?: boolean) => {
        if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
        setIsReaderHudVisible((prev) =>
            typeof forceState === 'boolean' ? forceState : !prev
        );
    }, []);

    const resetReaderHudTimer = useCallback(() => {
        if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
        setIsReaderHudVisible(true);
    }, []);

    return {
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
        setPageSlideDirection,
        isSceneTransitioning,
        setIsSceneTransitioning,
        readerContainerWidth,
        setReaderContainerWidth,
        pendingTargetPageRef,
        pendingTargetSceneRef,
        pendingScrollTargetRef,
        pageSlideTimerRef,
        readerScrollContainerRef,
        readerColumnsContainerRef,
        visibleScrollSceneRef,
        isProgrammaticScrollRef,
        hudTimeoutRef,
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
    };
}
