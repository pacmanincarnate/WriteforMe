// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    followScrollDelta,
    isWithSpokenLine,
    nextTtsSpeed,
    readerAudioActionForKey,
    TTS_SPEED_STEPS
} from '@/domain/audio';
import { useReaderAudioFollow, type SpokenLocationState } from '@/hooks/useReaderAudioFollow';
import { useReaderAudioHotkeys } from '@/hooks/useReaderAudioHotkeys';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('speed steps', () => {
    it('steps 1, 1.1, 1.25, 1.5, 0.8 and back to 1', () => {
        const seen: number[] = [];
        let speed = 1.0;
        for (let i = 0; i < TTS_SPEED_STEPS.length; i++) {
            speed = nextTtsSpeed(speed);
            seen.push(speed);
        }
        expect(seen).toEqual([1.1, 1.25, 1.5, 0.8, 1.0]);
    });

    it('restarts at 1 from a speed that is not a step', () => {
        expect(nextTtsSpeed(2)).toBe(1.0);
    });
});

describe('keys', () => {
    it('maps Space and the left/right arrows to audio', () => {
        expect(readerAudioActionForKey({ key: ' ' })).toBe('toggle');
        expect(readerAudioActionForKey({ key: 'ArrowLeft' })).toBe('back');
        expect(readerAudioActionForKey({ key: 'ArrowRight' })).toBe('forward');
    });

    it('leaves page keys and modified keys to the page', () => {
        expect(readerAudioActionForKey({ key: ' ', shiftKey: true })).toBeNull();
        expect(readerAudioActionForKey({ key: 'ArrowRight', ctrlKey: true })).toBeNull();
        expect(readerAudioActionForKey({ key: 'ArrowDown' })).toBeNull();
        expect(readerAudioActionForKey({ key: 'PageDown' })).toBeNull();
    });
});

describe('follow geometry', () => {
    const view = { viewTop: 0, viewBottom: 800 };

    it('centres a spoken line in the readable area', () => {
        expect(followScrollDelta({ ...view, lineTop: 600, lineBottom: 660 })).toBe(230);
        expect(followScrollDelta({ ...view, lineTop: 100, lineBottom: 160 })).toBe(-270);
    });

    it('does not scroll for a line that is already centred', () => {
        expect(followScrollDelta({ ...view, lineTop: 372, lineBottom: 432 })).toBe(0);
    });

    it('shows a passage taller than the screen from its top', () => {
        expect(followScrollDelta({ ...view, lineTop: 500, lineBottom: 1300 })).toBe(380);
    });

    it('leaves on a scroll of a paragraph and rejoins only near the middle', () => {
        // Readable area 0..800: leaving past 96px from the middle, rejoining within 48px.
        expect(isWithSpokenLine({ ...view, lineTop: 430, lineBottom: 490 }, true)).toBe(true);
        expect(isWithSpokenLine({ ...view, lineTop: 500, lineBottom: 560 }, true)).toBe(false);
        expect(isWithSpokenLine({ ...view, lineTop: 430, lineBottom: 490 }, false)).toBe(false);
        expect(isWithSpokenLine({ ...view, lineTop: 380, lineBottom: 440 }, false)).toBe(true);
    });
});

describe('hooks', () => {
    let host: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it('runs audio actions on keys and keeps them from the page-turn handler', () => {
        const handlers = { toggle: vi.fn(), back: vi.fn(), forward: vi.fn() };
        const pageTurn = vi.fn();
        window.addEventListener('keydown', pageTurn);
        function Player({ arrows = true }: { arrows?: boolean }) {
            useReaderAudioHotkeys(arrows ? handlers : { toggle: handlers.toggle });
            return (
                <>
                    <input />
                    <button type="button">Next scene</button>
                </>
            );
        }
        act(() => root.render(<Player />));

        const press = (key: string, target: EventTarget = document.body) =>
            target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        press(' ');
        press('ArrowLeft');
        press('ArrowRight');
        expect(handlers.toggle).toHaveBeenCalledTimes(1);
        expect(handlers.back).toHaveBeenCalledTimes(1);
        expect(handlers.forward).toHaveBeenCalledTimes(1);
        expect(pageTurn).not.toHaveBeenCalled();

        press('ArrowDown');
        expect(pageTurn).toHaveBeenCalledTimes(1);

        press(' ', host.querySelector('input') as HTMLInputElement);
        expect(handlers.toggle).toHaveBeenCalledTimes(1);

        // A button reached with Tab keeps Space for itself, without turning the page.
        const button = host.querySelector('button') as HTMLButtonElement;
        pageTurn.mockClear();
        press(' ', button);
        expect(handlers.toggle).toHaveBeenCalledTimes(1);
        expect(pageTurn).not.toHaveBeenCalled();

        // A button that was clicked does not swallow Space.
        button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        press(' ', button);
        expect(handlers.toggle).toHaveBeenCalledTimes(2);

        // Without a handler the arrows stay with the page.
        pageTurn.mockClear();
        act(() => root.render(<Player arrows={false} />));
        press('ArrowRight');
        expect(handlers.forward).toHaveBeenCalledTimes(1);
        expect(pageTurn).toHaveBeenCalledTimes(1);

        act(() => root.unmount());
        root = createRoot(host);
        handlers.toggle.mockClear();
        press(' ');
        expect(handlers.toggle).not.toHaveBeenCalled();
        window.removeEventListener('keydown', pageTurn);
    });

    it('centres each new spoken line, stops when it is scrolled away and resumes when it is back', () => {
        const scroller = document.createElement('div');
        const line = document.createElement('p');
        scroller.appendChild(line);
        document.body.appendChild(scroller);
        Object.defineProperty(window, 'innerHeight', {
            value: 900,
            configurable: true
        });
        scroller.getBoundingClientRect = () => ({ top: 0, bottom: 900 }) as DOMRect;
        let lineTop = 700;
        line.getBoundingClientRect = () => ({ top: lineTop, bottom: lineTop + 60 }) as DOMRect;
        const scrollTo = vi.fn();
        scroller.scrollTo = scrollTo as unknown as typeof scroller.scrollTo;

        const locRef = {
            current: {
                seqIdx: 0,
                sceneIdx: 0,
                chunkIdx: 0,
                pageIndex: 0,
                inDom: true,
                rangeStartEl: line
            } as SpokenLocationState
        };
        const programmatic = { current: false };
        const setFollowing = vi.fn();
        let note: () => void = () => {};
        function Harness({ tick, following }: { tick: number; following: boolean }) {
            note = useReaderAudioFollow({
                ttsStatus: 'playing',
                isFollowingAudio: following,
                setIsFollowingAudio: setFollowing,
                autoFollow: true,
                readingMode: 'scroll',
                activeChapterIdx: 0,
                readerTotalPages: 1,
                readerPageIndex: 0,
                turnReaderPage: () => {},
                readerScrollContainerRef: { current: scroller },
                isProgrammaticScrollRef: programmatic,
                activeSpokenLocationRef: locRef,
                spokenFollowTick: tick,
                returnToAudioNonce: 0,
                audioClearancePx: 100
            }).noteManualScroll;
            return null;
        }

        act(() => root.render(<Harness tick={1} following />));
        // Readable area is 0..800 (the bar covers the last 100px); the line is centred on 730.
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 330, behavior: 'smooth' });
        expect(programmatic.current).toBe(true);

        lineTop = -500;
        act(() => note());
        expect(setFollowing).toHaveBeenLastCalledWith(false);

        scrollTo.mockClear();
        act(() => root.render(<Harness tick={2} following={false} />));
        expect(scrollTo).not.toHaveBeenCalled();

        lineTop = 380;
        act(() => note());
        expect(setFollowing).toHaveBeenLastCalledWith(true);
        scroller.remove();
    });
});
