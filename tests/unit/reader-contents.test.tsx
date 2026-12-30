import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useReaderController, type UseReaderControllerResult } from '@/hooks';
import { ReaderView } from '@/views';
import { buildReaderProps } from './helpers/readerTestFixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const chapterOf = (seqIdx: number, title: string, scenes: string[]) => ({
    chapterIndex: seqIdx,
    chapterNumber: seqIdx + 1,
    seqIdx,
    title,
    totalWords: 1200,
    hasAnyProse: true,
    scenes: scenes.map((name, sceneIdx) => ({
        sceneKey: `${seqIdx}-${sceneIdx}`,
        seqIdx,
        sceneIdx,
        hasProse: true,
        proseText: 'The tide came in.',
        wordCount: 600,
        scene: { title: name }
    }))
});
const chapters = [chapterOf(0, 'Low Water', ['The Slip', 'The Rope']), chapterOf(1, 'High Water', ['The Bell'])];

let host: HTMLDivElement;
let root: Root;
const scrollIntoView = vi.fn();

beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    scrollIntoView.mockClear();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

describe('the contents of the Reading Room', () => {
    const show = (props: Record<string, unknown>) => {
        const all = buildReaderProps({
            storyChapters: chapters,
            flatStoryScenes: chapters.flatMap((chapter) => chapter.scenes),
            currentChapterIndex: 1,
            currentChapter: chapters[1],
            playSceneAudio: vi.fn(),
            ...props
        });
        act(() => root.render(<ReaderView {...all} />));
        return host.querySelector<HTMLElement>('[role="dialog"][aria-label="Contents"]');
    };

    it('open at the chapter being read, with the keyboard on it', () => {
        const contents = show({ isTocOpen: true });
        expect(document.activeElement?.textContent).toContain('High Water');
        expect(document.activeElement?.getAttribute('aria-current')).toBe('true');
        expect(scrollIntoView.mock.contexts.at(-1)).toBe(document.activeElement?.parentElement);
        expect(contents?.querySelector('[title="Listen from The Bell"]')).not.toBeNull();
    });

    it('start without the last search, and say when nothing fits', () => {
        const setTocSearchQuery = vi.fn();
        const contents = show({ isTocOpen: true, tocSearchQuery: ' rope ', setTocSearchQuery });
        expect(contents?.textContent).toContain('Low Water');
        expect(contents?.textContent).not.toContain('High Water');
        expect(contents?.textContent).not.toContain('Listen from the start');
        expect(show({ isTocOpen: true, tocSearchQuery: 'zebra', setTocSearchQuery })?.textContent).toContain('No matches');
        expect(setTocSearchQuery).not.toHaveBeenCalled();
        show({ isTocOpen: false, tocSearchQuery: 'zebra', setTocSearchQuery });
        expect(setTocSearchQuery).toHaveBeenLastCalledWith('');
    });
});

describe('keys while the contents are open', () => {
    let reader: UseReaderControllerResult;
    const setView = vi.fn();
    const story = {
        sequences: [{ number: 1, title: 'Low Water' }],
        scenes: { 0: [{ number: '1.1' }] },
        prose: { '0-0': { final: 'The tide came in.' } }
    };
    function Probe(): JSX.Element {
        reader = useReaderController({
            activeStoryId: 'open',
            story,
            selectedSequence: 0,
            setSelectedSequence: vi.fn(),
            selectedScene: 0,
            setSelectedScene: vi.fn(),
            view: 'reader',
            setView,
            theme: 'light',
            setIsSidebarOpen: vi.fn(),
            showToast: vi.fn(),
            ttsStatusRef: { current: 'idle' },
            ttsPlayingSceneRef: { current: null },
            setIsFollowingAudio: vi.fn(),
            isFollowingAudioRef: { current: false },
            setReturnToAudioNonce: vi.fn()
        });
        return <input />;
    }
    const press = (key: string, target: EventTarget = document.body) => {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        act(() => void target.dispatchEvent(event));
        return event;
    };

    it('Escape closes them from the search box too, and the arrows leave the page alone', () => {
        act(() => root.render(<Probe />));
        press('t');
        expect(reader.isTocOpen).toBe(true);
        expect(press('ArrowRight').defaultPrevented).toBe(false);
        press('Escape', host.querySelector('input')!);
        expect(reader.isTocOpen).toBe(false);
        expect(setView).not.toHaveBeenCalled();
        expect(press('ArrowRight').defaultPrevented).toBe(true);
    });
});
