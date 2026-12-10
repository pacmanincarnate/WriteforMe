/**
 * @module hooks/readerTouchGestures
 * Reader touch gestures: drag offset for the paginated swipe preview,
 * tap-to-toggle HUD, and flick/edge page turning.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction, TouchEvent } from 'react';
import type { ReaderSettings } from '@/config';
import type { ReaderChapterItem } from './readerControllerTypes';

export interface UseReaderTouchGesturesParams {
    readerSettings: ReaderSettings;
    readerContainerWidth: number;
    readerPageIndex: number;
    currentChapterIndex: number;
    readerTotalPages: number;
    storyChapters: ReaderChapterItem[];
    toggleReaderHud: (forceState?: boolean) => void;
    turnReaderPage: (delta: number, isProgrammatic?: boolean) => void;
    setIsTouchDragging: Dispatch<SetStateAction<boolean>>;
    setTouchDragOffset: Dispatch<SetStateAction<number>>;
    touchHasDraggedRef: MutableRefObject<boolean>;
    justTappedRef: MutableRefObject<boolean>;
    touchStartXRef: MutableRefObject<number | null>;
    touchStartYRef: MutableRefObject<number | null>;
    touchStartTimeRef: MutableRefObject<number>;
    touchLastXRef: MutableRefObject<number>;
    touchLastTimeRef: MutableRefObject<number>;
    touchVelocityRef: MutableRefObject<number>;
    touchIsHorizontalRef: MutableRefObject<boolean | null>;
}

/** Swipe/drag/tap gesture handling for the Reader view; dependency arrays verbatim. */
export function useReaderTouchGestures({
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
}: UseReaderTouchGesturesParams) {
    const handleReaderTouchStart = useCallback((e: TouchEvent<HTMLElement>) => {
        if (!e.touches || e.touches.length === 0) return;
        const clientX = e.touches[0].clientX;
        const clientY = e.touches[0].clientY;
        touchStartXRef.current = clientX;
        touchStartYRef.current = clientY;
        touchStartTimeRef.current = Date.now();
        touchLastXRef.current = clientX;
        touchLastTimeRef.current = Date.now();
        touchVelocityRef.current = 0;
        touchIsHorizontalRef.current = null;
        touchHasDraggedRef.current = false;
    }, []);

    const handleReaderTouchMove = useCallback(
        (e: TouchEvent<HTMLElement>) => {
            if (touchStartXRef.current === null || !e.touches || e.touches.length === 0) return;
            const clientX = e.touches[0].clientX;
            const clientY = e.touches[0].clientY;
            const diffX = clientX - touchStartXRef.current;
            const diffY = clientY - (touchStartYRef.current ?? clientY);
            const dist = Math.hypot(diffX, diffY);

            if (dist > 8) {
                touchHasDraggedRef.current = true;
            }

            if (touchIsHorizontalRef.current === null) {
                if (dist > 8) {
                    touchIsHorizontalRef.current = Math.abs(diffX) >= Math.abs(diffY);
                    if (
                        touchIsHorizontalRef.current &&
                        readerSettings.readingMode === 'paginated'
                    ) {
                        setIsTouchDragging(true);
                        touchHasDraggedRef.current = true;
                    }
                }
            }

            if (touchIsHorizontalRef.current && readerSettings.readingMode === 'paginated') {
                if (e.cancelable) e.preventDefault();
                touchHasDraggedRef.current = true;

                const width =
                    readerContainerWidth ||
                    (typeof window !== 'undefined' ? window.innerWidth : 600);
                const atStart = readerPageIndex === 0 && currentChapterIndex === 0;
                const atEnd =
                    readerPageIndex >= readerTotalPages - 1 &&
                    currentChapterIndex >= storyChapters.length - 1;

                let offset = diffX;
                if ((diffX > 0 && atStart) || (diffX < 0 && atEnd)) {
                    const constant = 0.35;
                    offset = (diffX * width * constant) / (width + constant * Math.abs(diffX));
                }

                setTouchDragOffset(offset);

                const now = Date.now();
                const dt = Math.max(1, now - touchLastTimeRef.current);
                touchVelocityRef.current = (clientX - touchLastXRef.current) / dt;
                touchLastXRef.current = clientX;
                touchLastTimeRef.current = now;
            }
        },
        [
            currentChapterIndex,
            readerContainerWidth,
            readerPageIndex,
            readerSettings.readingMode,
            readerTotalPages,
            storyChapters.length
        ]
    );

    const handleReaderTouchEnd = useCallback(
        (e: TouchEvent<HTMLElement>) => {
            if (touchStartXRef.current === null) return;
            const endX =
                e.changedTouches && e.changedTouches.length > 0
                    ? e.changedTouches[0].clientX
                    : touchLastXRef.current;
            const endY =
                e.changedTouches && e.changedTouches.length > 0
                    ? e.changedTouches[0].clientY
                    : (touchStartYRef.current ?? 0);
            const diffX = endX - touchStartXRef.current;
            const diffY = endY - (touchStartYRef.current ?? endY);
            const totalDist = Math.hypot(diffX, diffY);
            const dt = Date.now() - (touchStartTimeRef.current || 0);
            const isHorizontal =
                touchIsHorizontalRef.current ??
                (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 20);
            const velocity = touchVelocityRef.current || 0;
            const width =
                readerContainerWidth ||
                (typeof window !== 'undefined' ? window.innerWidth : 600);

            setIsTouchDragging(false);
            setTouchDragOffset(0);

            const wasTap = !touchHasDraggedRef.current && totalDist < 16 && dt < 450;
            const targetEl = e.target as HTMLElement | null;
            const tappedInteractive = Boolean(
                targetEl?.closest?.('button, a, input, select, .reader-ui-card, .studio-top-header')
            );

            if (wasTap && !tappedInteractive) {
                if (e.cancelable) {
                    e.preventDefault();
                }
                const screenW = typeof window !== 'undefined' ? window.innerWidth : 400;
                const screenH = typeof window !== 'undefined' ? window.innerHeight : 800;
                const isMiddleX = endX >= screenW * 0.2 && endX <= screenW * 0.8;
                const isMiddleY = endY >= screenH * 0.12 && endY <= screenH * 0.88;

                justTappedRef.current = true;
                setTimeout(() => {
                    justTappedRef.current = false;
                }, 400);

                if (readerSettings.readingMode === 'paginated') {
                    if (isMiddleX && isMiddleY) {
                        toggleReaderHud();
                    } else if (endX < screenW * 0.2) {
                        turnReaderPage(-1);
                    } else if (endX > screenW * 0.8) {
                        turnReaderPage(1);
                    }
                } else if (isMiddleX && isMiddleY) {
                    toggleReaderHud();
                }
            } else if (!wasTap && readerSettings.readingMode === 'paginated' && isHorizontal) {
                const threshold = Math.min(60, Math.max(35, width * 0.15));
                const isFlickNext = velocity < -0.25 || (diffX < -threshold && velocity <= 0.1);
                const isFlickPrev = velocity > 0.25 || (diffX > threshold && velocity >= -0.1);

                if (isFlickNext) {
                    turnReaderPage(1);
                } else if (isFlickPrev) {
                    turnReaderPage(-1);
                }
            }

            touchStartXRef.current = null;
            touchStartYRef.current = null;
            touchIsHorizontalRef.current = null;
            touchVelocityRef.current = 0;

            setTimeout(() => {
                touchHasDraggedRef.current = false;
            }, 120);
        },
        [readerContainerWidth, readerSettings.readingMode, toggleReaderHud, turnReaderPage]
    );

    return {
        handleReaderTouchStart,
        handleReaderTouchMove,
        handleReaderTouchEnd
    };
}
