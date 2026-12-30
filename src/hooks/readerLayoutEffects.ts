/**
 * @module hooks/readerLayoutEffects
 * Reader layout effects: scroll-mode position restoration, synchronous
 * paginated page-count measurement (useLayoutEffect), and window/observer
 * resize handling.
 */

import { useEffect, useLayoutEffect } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { UI_DELAYS_MS, layoutWidthPx, type ReaderSettings } from '@/config';
import { measureReaderPages } from '@/views/reader/measureReaderPages';
import type { ReaderChapterItem } from './readerControllerTypes';

export interface UseReaderLayoutEffectsParams {
    view: string;
    readerSettings: ReaderSettings;
    selectedSequence: number | null;
    scrollReaderToElement: (targetEl: HTMLElement | null, smooth?: boolean) => void;
    pendingScrollTargetRef: MutableRefObject<{
        seqIdx: number;
        scIdx: number | null;
        scrollRatio: number;
    } | null>;
    readerScrollContainerRef: MutableRefObject<HTMLDivElement | null>;
    readerColumnsContainerRef: MutableRefObject<HTMLDivElement | null>;
    setReaderContainerWidth: Dispatch<SetStateAction<number>>;
    readerContainerWidth: number;
    setReaderTotalPages: Dispatch<SetStateAction<number>>;
    pendingTargetSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    pendingTargetPageRef: MutableRefObject<number | 'last' | null>;
    currentChapter: ReaderChapterItem | null;
    readerPageIndex: number;
    readerPageIndexRef: MutableRefObject<number>;
    setReaderPageIndex: Dispatch<SetStateAction<number>>;
    saveReadingProgress: (
        seqIdx: number | null,
        sceneIdx: number | null,
        pageIdx?: number,
        scrollRatio?: number
    ) => void;
}

/** Restores scroll position, measures paginated pages, and tracks resizes. */
export function useReaderLayoutEffects({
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
}: UseReaderLayoutEffectsParams) {
    // Scroll Mode position restoration effect
    useEffect(() => {
        if (view !== 'reader') return;
        if (readerSettings.readingMode === 'scroll') {
            let attempts = 0;
            const tryScroll = (): void => {
                if (!pendingScrollTargetRef.current) return;
                const { seqIdx, scIdx, scrollRatio } = pendingScrollTargetRef.current;
                let target: HTMLElement | null = null;
                if (scIdx !== null && scIdx !== undefined) {
                    target = document.getElementById(`reader-scene-${seqIdx}-${scIdx}`);
                }
                if (!target && seqIdx !== null && seqIdx !== undefined) {
                    target = document.getElementById(`reader-chapter-${seqIdx}`);
                }
                if (target) {
                    scrollReaderToElement(target, false);
                    pendingScrollTargetRef.current = null;
                } else if (scrollRatio > 0 && readerScrollContainerRef.current) {
                    const el = readerScrollContainerRef.current;
                    const max = el.scrollHeight - el.clientHeight;
                    if (max > 0) {
                        el.scrollTop = Math.round(scrollRatio * max);
                        pendingScrollTargetRef.current = null;
                    } else if (attempts < 5) {
                        attempts++;
                        setTimeout(tryScroll, UI_DELAYS_MS.scrollRetry);
                    }
                } else if (attempts < 5) {
                    attempts++;
                    setTimeout(tryScroll, UI_DELAYS_MS.scrollRetry);
                }
            };
            const timer = setTimeout(tryScroll, UI_DELAYS_MS.scrollRetry);
            return () => clearTimeout(timer);
        }
        return undefined;
    }, [view, readerSettings.readingMode, selectedSequence, scrollReaderToElement]);

    // Dynamic synchronous page count calculation in Paginated Mode
    useLayoutEffect(() => {
        if (view !== 'reader' || readerSettings.readingMode !== 'paginated') return;

        const calculatePages = (): void => {
            if (!readerColumnsContainerRef.current) {
                // A chapter without text is one page.
                if (!currentChapter?.totalWords) setReaderTotalPages(1);
                return;
            }
            const measured = measureReaderPages(readerColumnsContainerRef.current);
            if (!measured) return;
            setReaderContainerWidth(measured.width);
            setReaderTotalPages(measured.pages);
            if (pendingTargetSceneRef.current) {
                const { seqIdx, sceneIdx } = pendingTargetSceneRef.current;
                const sceneEl = document.getElementById(
                    `reader-paginated-scene-${seqIdx}-${sceneIdx}`
                );
                const gap = layoutWidthPx() <= 640 ? 24 : 48;
                if (sceneEl && measured.width > 0) {
                    if (
                        sceneIdx > 0 &&
                        sceneEl.offsetLeft === 0 &&
                        (measured.pages > 1 || (currentChapter?.totalWords ?? 0) > 150)
                    ) {
                        requestAnimationFrame(() => calculatePages());
                        return;
                    }
                    const targetPage = Math.max(
                        0,
                        Math.min(
                            Math.floor(sceneEl.offsetLeft / (measured.width + gap)),
                            measured.pages - 1
                        )
                    );
                    setReaderPageIndex(targetPage);
                    saveReadingProgress(seqIdx, sceneIdx, targetPage);
                    pendingTargetSceneRef.current = null;
                    pendingTargetPageRef.current = null;
                    return;
                }
            }

            if (pendingTargetPageRef.current === 'last') {
                if (measured.pages <= 1 && (currentChapter?.totalWords ?? 0) > 150) {
                    requestAnimationFrame(() => calculatePages());
                    return;
                }
                const lastIdx = Math.max(0, measured.pages - 1);
                setReaderPageIndex(lastIdx);
                pendingTargetPageRef.current = null;
            } else if (typeof pendingTargetPageRef.current === 'number') {
                if (
                    pendingTargetPageRef.current >= measured.pages &&
                    (currentChapter?.totalWords ?? 0) > 150
                ) {
                    requestAnimationFrame(() => calculatePages());
                    return;
                }
                const targetIdx = Math.max(
                    0,
                    Math.min(pendingTargetPageRef.current, measured.pages - 1)
                );
                setReaderPageIndex(targetIdx);
                pendingTargetPageRef.current = null;
            } else if (readerPageIndex >= measured.pages) {
                if (
                    measured.pages > 1 ||
                    !currentChapter?.totalWords ||
                    currentChapter.totalWords <= 150
                ) {
                    setReaderPageIndex(Math.max(0, measured.pages - 1));
                }
            }
        };

        calculatePages();
    }, [
        view,
        readerSettings,
        selectedSequence,
        currentChapter?.totalWords,
        readerContainerWidth,
        readerPageIndex,
        saveReadingProgress
    ]);

    // Window resize handler for reader mode
    useEffect(() => {
        if (view !== 'reader' || readerSettings.readingMode !== 'paginated') return;
        const handleResize = (): void => {
            if (!readerColumnsContainerRef.current) return;
            const measured = measureReaderPages(readerColumnsContainerRef.current);
            if (!measured) return;
            setReaderContainerWidth(measured.width);
            setReaderTotalPages(measured.pages);
            if (readerPageIndexRef.current >= measured.pages) {
                setReaderPageIndex(Math.max(0, measured.pages - 1));
            }
        };

        window.addEventListener('resize', handleResize);
        window.addEventListener('orientationchange', handleResize);

        let ro: ResizeObserver | null = null;
        if (
            typeof ResizeObserver !== 'undefined' &&
            readerColumnsContainerRef.current?.parentElement
        ) {
            ro = new ResizeObserver(() => {
                handleResize();
            });
            ro.observe(readerColumnsContainerRef.current.parentElement);
        }

        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('orientationchange', handleResize);
            if (ro) ro.disconnect();
        };
    }, [view, readerSettings, selectedSequence, currentChapter?.totalWords]);
}
