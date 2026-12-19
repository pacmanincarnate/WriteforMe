/**
 * @module views/reader/ReaderBottomChrome
 * Bottom floating chrome: progress bar, TOC drawer, and appearance drawer with manuscript stats.
 */

import { useCallback, useMemo } from 'react';
import { readingMinutes } from '@/utils';
import { ReaderAppearanceDrawer } from './ReaderAppearanceDrawer';
import { ReaderTocDrawer } from './ReaderTocDrawer';
import type { ReaderChapterEntry, ReaderViewProps } from './readerTypes';

type ReaderBottomChromeProps = Pick<
    ReaderViewProps,
    | 'availableSceneAudioMap'
    | 'flatStoryScenes'
    | 'getSceneAudioStatus'
    | 'isAnyAudioPlaying'
    | 'isAppearanceOpen'
    | 'isReaderHudVisible'
    | 'isTocOpen'
    | 'jumpToReaderChapter'
    | 'jumpToReaderScene'
    | 'playSceneAudio'
    | 'playStoredOrLiveSceneAudio'
    | 'readerPageIndex'
    | 'readerSettings'
    | 'readerTotalPages'
    | 'readingProgress'
    | 'saveReadingProgress'
    | 'setIsAppearanceOpen'
    | 'setIsTocOpen'
    | 'setTocSearchQuery'
    | 'setVisibleScrollChapter'
    | 'stopAllAudioPlayback'
    | 'story'
    | 'storyChapters'
    | 'tocSearchQuery'
    | 'updateReaderSetting'
    | 'visibleScrollChapter'
    | 'scrollReaderToElement'
    | 'readerScrollContainerRef'
    | 'isProgrammaticScrollRef'
> & {
    activeChapter: ReaderChapterEntry | null;
    activeChapterIdx: number;
    displayChapter: ReaderChapterEntry | null;
    overallProgressPct: number;
    scrollProgressPct: number;
};

export function ReaderBottomChrome({
    availableSceneAudioMap = {},
    flatStoryScenes = [],
    getSceneAudioStatus,
    isAnyAudioPlaying = false,
    isAppearanceOpen,
    isReaderHudVisible,
    isTocOpen,
    jumpToReaderChapter,
    jumpToReaderScene,
    playSceneAudio,
    playStoredOrLiveSceneAudio,
    readerPageIndex,
    readerSettings,
    readerTotalPages,
    readingProgress,
    saveReadingProgress,
    setIsAppearanceOpen,
    setIsTocOpen,
    setTocSearchQuery,
    setVisibleScrollChapter,
    stopAllAudioPlayback,
    story,
    storyChapters = [],
    tocSearchQuery,
    updateReaderSetting,
    visibleScrollChapter = 0,
    scrollReaderToElement,
    readerScrollContainerRef,
    isProgrammaticScrollRef,
    activeChapter,
    activeChapterIdx,
    displayChapter,
    overallProgressPct,
    scrollProgressPct,
}: ReaderBottomChromeProps) {
    const scrollToElement = useCallback(
        (targetEl: HTMLElement, smooth = true) => {
            if (scrollReaderToElement) {
                scrollReaderToElement(targetEl, smooth);
                return;
            }
            const container = readerScrollContainerRef?.current;
            if (!container || !targetEl) return;
            if (isProgrammaticScrollRef) {
                isProgrammaticScrollRef.current = true;
                setTimeout(() => {
                    isProgrammaticScrollRef.current = false;
                }, 650);
            }
            const containerRect = container.getBoundingClientRect();
            const targetRect = targetEl.getBoundingClientRect();
            const targetScrollTop = container.scrollTop + (targetRect.top - containerRect.top) - 30;
            container.scrollTo({
                top: Math.max(0, targetScrollTop),
                behavior: smooth ? 'smooth' : 'auto'
            });
        },
        [scrollReaderToElement, readerScrollContainerRef, isProgrammaticScrollRef]
    );

    const chapterProgressPct =
        readerTotalPages > 1
            ? Math.min(100, Math.round(((readerPageIndex + 1) / readerTotalPages) * 100))
            : 100;

    const totalManuscriptWords = useMemo(
        () => storyChapters.reduce((acc, ch) => acc + ch.totalWords, 0),
        [storyChapters]
    );

    const totalManuscriptMinutes = readingMinutes(totalManuscriptWords);

    return (
        <>
            <div
                className={`fixed bottom-0 inset-x-0 z-30 transition-all duration-300 ${
                    isReaderHudVisible
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 translate-y-full pointer-events-none'
                }`}
            >
                <div
                    className="mx-auto max-w-4xl px-3 sm:px-6 pt-2.5 pb-[max(1rem,calc(env(safe-area-inset-bottom,0px)+0.5rem))] backdrop-blur-md reader-ui-bg border-t reader-ui-border rounded-t-2xl shadow-md space-y-2"
                    style={{
                        paddingLeft: 'max(0.75rem, calc(env(safe-area-inset-left, 0px) + 0.5rem))',
                        paddingRight: 'max(0.75rem, calc(env(safe-area-inset-right, 0px) + 0.5rem))'
                    }}
                >
                    <div className="space-y-1">
                        <div
                            className="w-full bg-wash-strong h-1 rounded-full overflow-hidden"
                            title={`Overall Progress: ${
                                readerSettings.readingMode === 'paginated'
                                    ? overallProgressPct
                                    : scrollProgressPct
                            }%`}
                        >
                            <div
                                className="h-full bg-gold rounded-full transition-all duration-300"
                                style={{
                                    width: `${
                                        readerSettings.readingMode === 'paginated'
                                            ? overallProgressPct
                                            : scrollProgressPct
                                    }%`
                                }}
                            />
                        </div>

                        {readerSettings.readingMode === 'paginated' && readerTotalPages > 1 && (
                            <div
                                className="w-full bg-wash h-0.5 rounded-full overflow-hidden"
                                title={`Chapter Progress: ${chapterProgressPct}%`}
                            >
                                <div
                                    className="h-full bg-stone-500 dark:bg-stone-300 rounded-full transition-all duration-200"
                                    style={{ width: `${chapterProgressPct}%` }}
                                />
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between text-[0.65625rem] font-mono opacity-70">
                        <span className="truncate max-w-[8.75rem] sm:max-w-[15rem]">
                            {story.title ? story.title : 'Manuscript'} • Chapter{' '}
                            {displayChapter?.chapterNumber || activeChapterIdx + 1}
                        </span>

                        {readerSettings.readingMode === 'paginated' ? (
                            <span className="font-bold shrink-0 px-2">
                                Page {readerPageIndex + 1} of {readerTotalPages}
                            </span>
                        ) : (
                            <span className="font-bold shrink-0 px-2">
                                {scrollProgressPct}% Read
                            </span>
                        )}

                        <span className="shrink-0 text-right">
                            ~
                            {readerSettings.readingMode === 'paginated'
                                ? activeChapter?.totalReadingTime || 1
                                : totalManuscriptMinutes}{' '}
                            min left
                        </span>
                    </div>
                </div>
            </div>

            <ReaderTocDrawer
                isOpen={isTocOpen}
                onClose={() => setIsTocOpen(false)}
                tocSearchQuery={tocSearchQuery}
                setTocSearchQuery={setTocSearchQuery}
                storyChapters={storyChapters}
                flatStoryScenes={flatStoryScenes}
                readerSettings={readerSettings}
                visibleScrollChapter={visibleScrollChapter}
                setVisibleScrollChapter={setVisibleScrollChapter}
                activeChapterIdx={activeChapterIdx}
                readingProgress={readingProgress}
                saveReadingProgress={saveReadingProgress}
                jumpToReaderChapter={jumpToReaderChapter}
                jumpToReaderScene={jumpToReaderScene}
                scrollToElement={scrollToElement}
                getSceneAudioStatus={getSceneAudioStatus}
                availableSceneAudioMap={availableSceneAudioMap}
                playSceneAudio={playSceneAudio}
                playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
                isAnyAudioPlaying={isAnyAudioPlaying}
                stopAllAudioPlayback={stopAllAudioPlayback}
            />

            <ReaderAppearanceDrawer
                isOpen={isAppearanceOpen}
                onClose={() => setIsAppearanceOpen(false)}
                readerSettings={readerSettings}
                updateReaderSetting={updateReaderSetting}
            />
        </>
    );
}
