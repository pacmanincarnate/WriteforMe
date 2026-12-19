import { vi } from 'vitest';
import { createRef } from 'react';
import type { ReaderViewProps } from '@/views';

function buildReaderProps(overrides: Partial<ReaderViewProps> = {}): ReaderViewProps {
    const sampleChapter = {
        chapterIndex: 0,
        chapterNumber: 1,
        seqIdx: 0,
        title: 'Harbor Fog',
        summary: 'Mara searches the docks.',
        hasAnyProse: true,
        totalWords: 120,
        totalReadingTime: 1,
        scenes: [
            {
                sceneKey: '0-0',
                seqIdx: 0,
                sceneIdx: 0,
                hasProse: true,
                proseText: 'Lantern light pooled across wet timber.',
                title: 'Pier Nine',
                wordCount: 60,
                scene: { title: 'Pier Nine' }
            },
            {
                sceneKey: '0-1',
                seqIdx: 0,
                sceneIdx: 1,
                hasProse: true,
                proseText: 'Footsteps echoed behind the warehouse.',
                title: 'Warehouse Alley',
                wordCount: 60,
                scene: { title: 'Warehouse Alley' }
            }
        ]
    };

    return {
        story: { id: 'story-r1', title: 'Salt & Lantern', writing_mode: 'novel' },
        selectedSequence: 0,
        selectedScene: 0,
        currentReaderSceneItem: sampleChapter.scenes[0],
        flatStoryScenes: sampleChapter.scenes,
        storyChapters: [sampleChapter],
        currentChapterIndex: 0,
        currentChapter: sampleChapter,
        visibleScrollChapter: 0,
        jumpToReaderChapter: vi.fn(),
        goToNextReaderChapter: vi.fn(),
        readerSettings: {
            readerTheme: 'light',
            readingMode: 'paginated',
            fontFamily: 'Merriweather',
            fontSize: 18,
            lineHeight: 1.75,
            contentWidth: 'standard',
            textAlign: 'left',
            paragraphStyle: 'indented',
            ttsSpeed: 1.0,
            ttsDevice: 'wasm',
            ttsDtype: 'q8',
            ttsAutoFollow: true,
            ttsVoice: 'af_heart'
        },
        updateReaderSetting: vi.fn(),
        readerPageIndex: 0,
        readerTotalPages: 3,
        readerContainerWidth: 640,
        readingProgress: { completedScenes: { '0-0': true } },
        saveReadingProgress: vi.fn(),
        isReaderHudVisible: true,
        toggleReaderHud: vi.fn(),
        isTocOpen: false,
        setIsTocOpen: vi.fn(),
        isAppearanceOpen: false,
        setIsAppearanceOpen: vi.fn(),
        tocSearchQuery: '',
        setTocSearchQuery: vi.fn(),
        isFullscreen: false,
        toggleFullscreen: vi.fn(),
        pageSlideDirection: null,
        isSceneTransitioning: false,
        readerColumnsContainerRef: createRef<HTMLDivElement>(),
        readerScrollContainerRef: createRef<HTMLDivElement>(),
        turnReaderPage: vi.fn(),
        jumpToReaderScene: vi.fn(),
        setView: vi.fn(),
        ttsStatus: 'idle',
        ttsProgress: 0,
        ttsIsMiniPlayerVisible: false,
        ttsQueue: [],
        ttsCurrentChunkIndex: 0,
        ttsCurrentTime: 0,
        ttsDuration: 0,
        toggleTtsPlayPause: vi.fn(),
        stopTtsPlayback: vi.fn(),
        skipTtsChunk: vi.fn(),
        ttsAudioRef: createRef<HTMLAudioElement>(),
        ...overrides
    };
}
export { buildReaderProps };
