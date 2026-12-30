import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readingStart } from '@/domain/story';
import { useReaderController, type UseReaderControllerResult } from '@/hooks';
import { useUiStore } from '@/stores';
import { ReaderView } from '@/views';
import { buildReaderProps } from './helpers/readerTestFixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Three chapters of two scenes; `written` names the scenes with text. */
const bookOf = (written: string[]) => ({
    sequences: [1, 2, 3].map((number) => ({ number, title: `Sequence ${number}: Tide ${number}` })),
    scenes: Object.fromEntries([0, 1, 2].map((i) => [i, [{ number: `${i + 1}.1` }, { number: `${i + 1}.2` }]])),
    prose: Object.fromEntries(written.map((key) => [key, { final: 'The tide came in.' }]))
});

const progressKey = (id: string) => `ellipsisprose_reader_progress_${id}`;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    localStorage.clear();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
});

describe('readingStart', () => {
    it('opens a new reader on the first text', () => {
        expect(readingStart(bookOf(['0-0', '0-1']))).toEqual({ seqIdx: 0, sceneIdx: 0, saved: null });
        expect(readingStart(bookOf(['1-1']))).toEqual({ seqIdx: 1, sceneIdx: 1, saved: null });
        expect(readingStart(bookOf([]))).toEqual({ seqIdx: 0, sceneIdx: 0, saved: null });
        expect(readingStart({})).toEqual({ seqIdx: 0, sceneIdx: 0, saved: null });
    });

    it('goes back to the saved page', () => {
        const place = { sequenceIndex: 1, sceneIndex: 1, pageIndex: 4, scrollRatio: 0.5 };
        expect(readingStart(bookOf(['0-0', '1-0', '1-1']), place)).toEqual({
            seqIdx: 1,
            sceneIdx: 1,
            saved: { pageIndex: 4, scrollRatio: 0.5 }
        });
    });

    it('opens on the last text before a saved place that has none', () => {
        expect(readingStart(bookOf(['0-0', '0-1']), { sequenceIndex: 2, pageIndex: 3 })).toEqual({
            seqIdx: 0,
            sceneIdx: 1,
            saved: null
        });
        expect(readingStart(bookOf(['2-0']), { sequenceIndex: 1 })).toMatchObject({ seqIdx: 2, sceneIdx: 0 });
    });
});

describe('opening and leaving the Reading Room', () => {
    const setSelectedSequence = vi.fn();
    const setSelectedScene = vi.fn();
    const showToast = vi.fn();
    let reader: UseReaderControllerResult;

    function Probe({ story, chapter = 2 }: { story: Record<string, unknown>; chapter?: number }): null {
        reader = useReaderController({
            activeStoryId: 'open',
            story,
            // The studio stands on a chapter without text.
            selectedSequence: chapter,
            setSelectedSequence,
            selectedScene: 0,
            setSelectedScene,
            view: 'reader',
            setView: vi.fn(),
            theme: 'light',
            setIsSidebarOpen: vi.fn(),
            showToast,
            ttsStatusRef: { current: 'idle' },
            ttsPlayingSceneRef: { current: null },
            setIsFollowingAudio: vi.fn(),
            isFollowingAudioRef: { current: false },
            setReturnToAudioNonce: vi.fn()
        });
        return null;
    }
    beforeEach(() => {
        setSelectedSequence.mockClear();
        setSelectedScene.mockClear();
        act(() => root.render(<Probe story={bookOf(['0-0', '0-1'])} />));
    });

    it('opens on text, not on the scene the studio stands on', () => {
        act(() => reader.enterReaderMode());
        expect(setSelectedSequence).toHaveBeenLastCalledWith(0);
    });

    it('opens a story from the Bookshelf at its own saved place', () => {
        localStorage.setItem(progressKey('open'), JSON.stringify({ sequenceIndex: 0 }));
        localStorage.setItem(progressKey('other'), JSON.stringify({ sequenceIndex: 1, sceneIndex: 1 }));
        act(() => reader.enterReaderMode(null, null, { id: 'other', story: bookOf(['0-0', '1-1']) }));
        expect(setSelectedSequence).toHaveBeenLastCalledWith(1);
        expect(setSelectedScene).toHaveBeenLastCalledWith(1);
    });

    it('does not count a chapter without text as read', () => {
        act(() => reader.saveReadingProgress(0, 1, 2));
        act(() => reader.saveReadingProgress(1, 0, 0));
        const saved = JSON.parse(localStorage.getItem(progressKey('open')) || '{}');
        expect(saved).toMatchObject({ sequenceIndex: 0, pageIndex: 2, completedScenes: { '0-1': true } });
    });

    it('stops once where the text stops, then turns to the next chapter with text', () => {
        const from = (chapter: number, written: string[], turn: 'goToNextReaderChapter' | 'goToPrevReaderChapter') => {
            act(() => root.render(<Probe story={bookOf(written)} chapter={chapter} />));
            setSelectedSequence.mockClear();
            act(() => reader[turn]());
            return setSelectedSequence.mock.calls.at(-1)?.[0];
        };
        expect(from(0, ['0-0', '2-0'], 'goToNextReaderChapter')).toBe(1);
        expect(from(1, ['0-0', '2-0'], 'goToNextReaderChapter')).toBe(2);
        expect(from(1, ['0-0'], 'goToNextReaderChapter')).toBeUndefined();
        expect(from(2, ['0-0'], 'goToPrevReaderChapter')).toBe(0);
    });

    it('says at the last page whether that is the end', () => {
        act(() => root.render(<Probe story={bookOf(['2-0'])} />));
        act(() => reader.goToNextReaderChapter());
        expect(showToast).toHaveBeenLastCalledWith('The rest is not written yet', 'info');
    });

    it('goes to the end of the text for a chapter without any, and keeps the name of the one shown', () => {
        vi.useFakeTimers();
        const end = document.body.appendChild(document.createElement('div'));
        end.id = 'reader-text-end';
        const page = document.createElement('div');
        page.scrollTo = vi.fn();
        act(() => {
            reader.updateReaderSetting('readingMode', 'scroll');
            reader.readerScrollContainerRef.current = page;
        });
        act(() => reader.jumpToReaderChapter(2));
        act(() => void vi.runAllTimers());
        expect(reader.visibleScrollChapter).toBe(0);
        expect(page.scrollTo).toHaveBeenCalled();
        end.remove();
        vi.useRealTimers();
    });

    it('lets Space press the button that has the focus', () => {
        const button = host.appendChild(document.createElement('button'));
        const space = () => new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
        const onButton = space();
        const onPage = space();
        act(() => void button.dispatchEvent(onButton));
        act(() => void document.body.dispatchEvent(onPage));
        expect([onButton.defaultPrevented, onPage.defaultPrevented]).toEqual([false, true]);
    });

    it('names a chapter without repeating the number its plan carries', () => {
        expect(reader.storyChapters.map((chapter) => chapter.title)).toEqual(['Tide 1', 'Tide 2', 'Tide 3']);
    });
});

describe('where the text stops', () => {
    const [written] = buildReaderProps().storyChapters!;
    const unwritten = {
        ...written,
        chapterIndex: 1,
        chapterNumber: 2,
        seqIdx: 1,
        title: 'High Water',
        hasAnyProse: false,
        totalWords: 0,
        scenes: [
            { ...written.scenes[0], sceneKey: '1-0', seqIdx: 1, hasProse: false, proseText: '', wordCount: 0 }
        ]
    };
    const setView = vi.fn();
    const stoppedAt = (mode: 'paginated' | 'scroll', story: object, extra: object = {}) => {
        const base = buildReaderProps();
        act(() =>
            root.render(
                <ReaderView
                    {...base}
                    story={{ id: 'open', title: 'Salt', ...story }}
                    storyChapters={[written, unwritten]}
                    currentChapterIndex={1}
                    currentChapter={unwritten}
                    selectedSequence={1}
                    readerSettings={{ ...base.readerSettings, readingMode: mode }}
                    setView={setView}
                    {...extra}
                />
            )
        );
    };
    const button = (label: string) =>
        Array.from(host.querySelectorAll('button')).find((item) => item.textContent === label);

    it('says what is being written, and offers no button meanwhile', () => {
        stoppedAt('paginated', bookOf(['0-0']), { runningStep: 'Writing scene 1.2' });
        expect(host.textContent).toContain('The rest is not written yet');
        expect(host.querySelector('[role="status"]')?.textContent).toBe('Writing scene 1.2');
        expect(button('Open Scene 1.2')).toBeUndefined();
    });

    it('names the chapter only when it is a gap between written ones', () => {
        stoppedAt('paginated', bookOf(['0-0', '2-0']), {
            storyChapters: [written, unwritten, { ...written, chapterIndex: 2, seqIdx: 2 }]
        });
        expect(host.textContent).toContain('Chapter 2 is not written yet');
    });

    it('opens the scene the story goes on with', () => {
        const nineSequences = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, title: `Tide ${i + 1}` }));
        stoppedAt('paginated', { ...bookOf(['0-0']), sequences: nineSequences });
        act(() => button('Open Scene 1.2')!.click());
        expect(setView).toHaveBeenLastCalledWith('writer');
        expect(useUiStore.getState()).toMatchObject({ selectedSequence: 0, selectedScene: 1 });
    });

    it('calls the end the end only when the book is finished', () => {
        stoppedAt('scroll', bookOf(['0-0']));
        expect(host.textContent).toContain('The rest is not written yet');
        const count = 9;
        stoppedAt('scroll', {
            sequences: Array.from({ length: count }, (_, i) => ({ number: i + 1 })),
            scenes: Object.fromEntries(Array.from({ length: count }, (_, i) => [i, [{ title: 'Only' }]])),
            prose: Object.fromEntries(Array.from({ length: count }, (_, i) => [`${i}-0`, 'Text.']))
        });
        expect(host.textContent).toContain('The end');
        expect(host.textContent).not.toContain('not written yet');
    });

    it('counts pages and minutes only where there is text', () => {
        stoppedAt('paginated', bookOf(['0-0']));
        expect(host.textContent).not.toMatch(/Page \d|min left|Listen/);
        const base = buildReaderProps();
        const long = { ...written, totalWords: 2250 };
        act(() => root.render(<ReaderView {...base} storyChapters={[long]} currentChapter={long} readerPageIndex={2} />));
        expect(host.textContent).toContain('Page 3 of 3');
        // A third of ten minutes.
        expect(host.textContent).toContain('~3 min left');
        expect(host.textContent).toContain('Listen');
    });

    it('ticks only scenes with text in the contents', () => {
        stoppedAt('paginated', bookOf(['0-0']), {
            isTocOpen: true,
            readingProgress: { completedScenes: { '0-0': true, '1-0': true } }
        });
        const rows = Array.from(host.querySelectorAll('.text-emerald-500'));
        expect(rows).toHaveLength(1);
    });
});
