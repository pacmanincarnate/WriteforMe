/**
 * @module views/reader/ReaderBottomChrome
 * Bottom floating chrome: progress bar, TOC drawer, and appearance drawer with manuscript stats.
 */

import { useMemo } from 'react';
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
    | 'setIsAppearanceOpen'
    | 'setIsTocOpen'
    | 'setTocSearchQuery'
    | 'stopAllAudioPlayback'
    | 'story'
    | 'storyChapters'
    | 'tocSearchQuery'
    | 'updateReaderSetting'
    | 'visibleScrollChapter'
> & {
    activeChapter: ReaderChapterEntry | null;
    activeChapterIdx: number;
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
    setIsAppearanceOpen,
    setIsTocOpen,
    setTocSearchQuery,
    stopAllAudioPlayback,
    story,
    storyChapters = [],
    tocSearchQuery,
    updateReaderSetting,
    visibleScrollChapter = 0,
    activeChapter,
    activeChapterIdx,
    overallProgressPct,
    scrollProgressPct,
}: ReaderBottomChromeProps) {
    const chapterProgressPct =
        readerTotalPages > 1
            ? Math.min(100, Math.round(((readerPageIndex + 1) / readerTotalPages) * 100))
            : 100;

    const totalManuscriptWords = useMemo(
        () => storyChapters.reduce((acc, ch) => acc + ch.totalWords, 0),
        [storyChapters]
    );

    // Pages count down the chapter; scrolling counts down the book.
    const isPaginated = readerSettings.readingMode === 'paginated';
    const wordsLeft = isPaginated
        ? (activeChapter?.totalWords || 0) * (1 - readerPageIndex / Math.max(1, readerTotalPages))
        : totalManuscriptWords * (1 - scrollProgressPct / 100);
    const hasText = isPaginated ? (activeChapter?.totalWords || 0) > 0 : totalManuscriptWords > 0;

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
                    <div className={hasText ? 'space-y-1' : 'hidden'}>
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

                        {isPaginated && readerTotalPages > 1 && (
                            <div
                                className="w-full bg-wash h-0.5 rounded-full overflow-hidden"
                                title={`Chapter progress: ${chapterProgressPct}%`}
                            >
                                <div
                                    className="h-full bg-ink-500 rounded-full transition-all duration-200"
                                    style={{ width: `${chapterProgressPct}%` }}
                                />
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between text-xs tabular-nums opacity-70">
                        <span className="truncate max-w-[8.75rem] sm:max-w-[15rem]">
                            {story.title || 'Untitled'}
                        </span>

                        {hasText && (
                            <>
                                <span className="font-bold shrink-0 px-2">
                                    {isPaginated
                                        ? `Page ${readerPageIndex + 1} of ${readerTotalPages}`
                                        : `${scrollProgressPct}% read`}
                                </span>
                                <span className="shrink-0 text-right">
                                    {wordsLeft > 0 && `~${readingMinutes(wordsLeft)} min left`}
                                </span>
                            </>
                        )}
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
                activeChapterIdx={activeChapterIdx}
                readingProgress={readingProgress}
                jumpToReaderChapter={jumpToReaderChapter}
                jumpToReaderScene={jumpToReaderScene}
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
