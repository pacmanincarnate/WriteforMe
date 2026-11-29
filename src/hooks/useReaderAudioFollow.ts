/**
 * @module hooks/useReaderAudioFollow
 * Keeps the Reading Room on the line being spoken: turns the page in paginated mode and,
 * in scroll mode, holds the spoken line in the middle of the screen. Scrolling the line
 * away by hand stops it; scrolling it back, or Return to audio, picks it up again.
 */

import { useCallback, useEffect, useRef } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { followScrollDelta, isWithSpokenLine, type FollowGeometry } from '@/domain/audio';

export interface SpokenLocationState {
    seqIdx: number;
    sceneIdx: number;
    chunkIdx: number;
    pageIndex: number;
    inDom: boolean;
    rangeStartEl?: Element | null;
    /** The exact words being spoken; the paragraph in `rangeStartEl` can be much taller. */
    range?: Range | null;
}

interface ReaderAudioFollowOptions {
    ttsStatus: string;
    isFollowingAudio: boolean;
    setIsFollowingAudio?: (following: boolean) => void;
    autoFollow: boolean;
    readingMode: string;
    activeChapterIdx: number;
    readerTotalPages: number;
    readerPageIndex: number;
    readerPageIndexRef?: MutableRefObject<number>;
    turnReaderPage: (delta: number, fromAudio?: boolean) => void;
    readerScrollContainerRef?: RefObject<HTMLDivElement | null>;
    isProgrammaticScrollRef?: MutableRefObject<boolean>;
    activeSpokenLocationRef: MutableRefObject<SpokenLocationState | null>;
    spokenFollowTick: number;
    returnToAudioNonce: number;
    /** Height of the floating audio bar, which covers the bottom of the page. */
    audioClearancePx: number | null;
}

const PAUSED_OR_LOADING = ['paused', 'generating', 'loading-model', 'loading-library'];
/** Longest a smooth scroll is given before scrolling counts as the reader's own again. */
const PROGRAMMATIC_SCROLL_MS = 900;
/** After the reader's own wheel or touch, the page is left alone for this long. */
const HANDS_OFF_MS = 1000;

function prefersReducedMotion(): boolean {
    return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
}

function spokenRect(loc: SpokenLocationState): { top: number; bottom: number } | null {
    try {
        const r = loc.range?.getBoundingClientRect();
        if (r && (r.width > 0 || r.height > 0)) return r;
    } catch {
        // A detached range has no box; fall back to the paragraph.
    }
    const el = loc.rangeStartEl;
    if (el && el.isConnected) return el.getBoundingClientRect();
    return null;
}

export function useReaderAudioFollow({
    ttsStatus,
    isFollowingAudio,
    setIsFollowingAudio,
    autoFollow,
    readingMode,
    activeChapterIdx,
    readerTotalPages,
    readerPageIndex,
    readerPageIndexRef,
    turnReaderPage,
    readerScrollContainerRef,
    isProgrammaticScrollRef,
    activeSpokenLocationRef,
    spokenFollowTick,
    returnToAudioNonce,
    audioClearancePx
}: ReaderAudioFollowOptions): { noteManualScroll: () => void } {
    const lastReturnNonceRef = useRef(returnToAudioNonce);
    const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isFollowingRef = useRef(isFollowingAudio);
    isFollowingRef.current = isFollowingAudio;
    const clearanceRef = useRef(audioClearancePx);
    clearanceRef.current = audioClearancePx;

    const measure = useCallback((): FollowGeometry | null => {
        const scrollEl = readerScrollContainerRef?.current;
        const loc = activeSpokenLocationRef.current;
        if (!scrollEl || !loc || !loc.inDom) return null;
        const line = spokenRect(loc);
        if (!line) return null;
        const view = scrollEl.getBoundingClientRect();
        const barTop = window.innerHeight - (clearanceRef.current ?? 0);
        return {
            viewTop: view.top,
            viewBottom: Math.min(view.bottom, barTop),
            lineTop: line.top,
            lineBottom: line.bottom
        };
    }, [readerScrollContainerRef, activeSpokenLocationRef]);

    const touchingRef = useRef(false);
    const lastHandScrollAtRef = useRef(0);

    // The reader's own wheel and touch: the page never moves under their hand, and a
    // scroll they start while the page is still gliding counts as theirs.
    useEffect(() => {
        const scrollEl = readerScrollContainerRef?.current;
        if (!scrollEl) return;
        const endProgrammatic = (): void => {
            if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
            programmaticTimerRef.current = null;
            if (isProgrammaticScrollRef) isProgrammaticScrollRef.current = false;
        };
        const onHand = (): void => {
            lastHandScrollAtRef.current = Date.now();
            endProgrammatic();
        };
        const onTouchStart = (): void => {
            touchingRef.current = true;
            onHand();
        };
        const onTouchEnd = (): void => {
            touchingRef.current = false;
            lastHandScrollAtRef.current = Date.now();
        };
        const passive = { passive: true } as const;
        scrollEl.addEventListener('wheel', onHand, passive);
        scrollEl.addEventListener('touchstart', onTouchStart, passive);
        scrollEl.addEventListener('touchmove', onHand, passive);
        scrollEl.addEventListener('touchend', onTouchEnd, passive);
        scrollEl.addEventListener('touchcancel', onTouchEnd, passive);
        scrollEl.addEventListener('scrollend', endProgrammatic);
        return () => {
            scrollEl.removeEventListener('wheel', onHand);
            scrollEl.removeEventListener('touchstart', onTouchStart);
            scrollEl.removeEventListener('touchmove', onHand);
            scrollEl.removeEventListener('touchend', onTouchEnd);
            scrollEl.removeEventListener('touchcancel', onTouchEnd);
            scrollEl.removeEventListener('scrollend', endProgrammatic);
            endProgrammatic();
        };
    }, [readerScrollContainerRef, isProgrammaticScrollRef, readingMode]);

    // Deliberately not keyed on isFollowingAudio: when following picks up again mid-scroll
    // the page waits for the next spoken line instead of pulling against the reader's hand.
    useEffect(() => {
        const returnForced = returnToAudioNonce !== lastReturnNonceRef.current;
        if (returnForced) lastReturnNonceRef.current = returnToAudioNonce;
        if (ttsStatus !== 'playing' && !(returnForced && PAUSED_OR_LOADING.includes(ttsStatus))) {
            return;
        }
        if (!returnForced && (!isFollowingRef.current || !autoFollow)) return;
        const loc = activeSpokenLocationRef.current;
        if (!loc || !loc.inDom) return;

        if (readingMode === 'paginated') {
            if (loc.seqIdx !== activeChapterIdx || typeof loc.pageIndex !== 'number') return;
            const currentPage = readerPageIndexRef ? readerPageIndexRef.current : readerPageIndex;
            if (
                loc.pageIndex !== currentPage &&
                loc.pageIndex >= 0 &&
                loc.pageIndex < readerTotalPages
            ) {
                turnReaderPage(loc.pageIndex - currentPage, true);
            }
            return;
        }

        const handsOn =
            touchingRef.current || Date.now() - lastHandScrollAtRef.current < HANDS_OFF_MS;
        if (handsOn && !returnForced) return;
        const scrollEl = readerScrollContainerRef?.current;
        const geometry = measure();
        if (!scrollEl || !geometry) return;
        const delta = followScrollDelta(geometry);
        if (delta === 0) return;
        if (isProgrammaticScrollRef) {
            isProgrammaticScrollRef.current = true;
            if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
            programmaticTimerRef.current = setTimeout(() => {
                isProgrammaticScrollRef.current = false;
            }, PROGRAMMATIC_SCROLL_MS);
        }
        scrollEl.scrollTo({
            top: Math.max(0, scrollEl.scrollTop + delta),
            behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
    }, [
        ttsStatus,
        autoFollow,
        readingMode,
        activeChapterIdx,
        readerTotalPages,
        spokenFollowTick,
        returnToAudioNonce,
        readerPageIndex,
        readerPageIndexRef,
        turnReaderPage,
        readerScrollContainerRef,
        isProgrammaticScrollRef,
        activeSpokenLocationRef,
        measure
    ]);

    /** Call on every scroll the reader made themselves while audio is playing or paused. */
    const noteManualScroll = useCallback(() => {
        if (!setIsFollowingAudio) return;
        const geometry = measure();
        const following = geometry ? isWithSpokenLine(geometry, isFollowingRef.current) : false;
        if (following !== isFollowingRef.current) {
            isFollowingRef.current = following;
            setIsFollowingAudio(following);
        }
    }, [measure, setIsFollowingAudio]);

    return { noteManualScroll };
}
