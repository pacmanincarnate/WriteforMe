/**
 * @module views/reader/ReaderPaginatedView
 * Paginated reading surface: multi-column page layout, per-column prose rendering, and chapter end card.
 */

import { useMemo } from 'react';
import { PenTool } from '@/components/icons';
import { layoutWidthPx } from '@/config';
import { createAudioDramaSpeakerPalette, formatReaderProse } from '@/utils';
import type { ReaderChapterEntry, ReaderSceneEntry, ReaderViewProps } from './readerTypes';

type ReaderPaginatedViewProps = Pick<
    ReaderViewProps,
    | 'story'
    | 'goToNextReaderChapter'
    | 'isSceneTransitioning'
    | 'isTouchDragging'
    | 'pageSlideDirection'
    | 'readerColumnsContainerRef'
    | 'readerContainerWidth'
    | 'readerPageIndex'
    | 'readerSettings'
    | 'setView'
    | 'storyChapters'
    | 'touchDragOffset'
    | 'ttsIsMiniPlayerVisible'
> & {
    activeChapter: ReaderChapterEntry | null;
    activeChapterIdx: number;
    activeChapterScenes: ReaderSceneEntry[];
    hasAnyChapterProse: boolean;
};

export function ReaderPaginatedView({
    story,
    goToNextReaderChapter,
    isSceneTransitioning,
    isTouchDragging,
    pageSlideDirection,
    readerColumnsContainerRef,
    readerContainerWidth,
    readerPageIndex,
    readerSettings,
    setView,
    storyChapters = [],
    touchDragOffset,
    ttsIsMiniPlayerVisible,
    activeChapter,
    activeChapterIdx,
    activeChapterScenes,
    hasAnyChapterProse,
}: ReaderPaginatedViewProps) {
    const isAudioDramaStory = story?.writing_mode === 'audio_drama';
    const dramaSpeakerPalette = useMemo(
        () =>
            createAudioDramaSpeakerPalette(
                Array.isArray(story?.cast)
                    ? story.cast.map((c) => (typeof c?.name === 'string' ? c.name : ''))
                    : []
            ),
        [story?.cast]
    );

    // The column is measured against the page text, which Interface Size does not touch, so its
    // width is divided back out of the root size: a larger interface must not lengthen the line.
    const widthClass =
        readerSettings.contentWidth === 'compact'
            ? 'max-w-[calc(36rem/var(--ui-scale,1))]'
            : readerSettings.contentWidth === 'wide'
              ? 'max-w-[calc(56rem/var(--ui-scale,1))]'
              : readerSettings.contentWidth === 'full'
                ? 'max-w-full px-4 md:px-12'
                : 'max-w-[calc(42rem/var(--ui-scale,1))]';

    const textStyle: React.CSSProperties = {
        fontFamily:
            readerSettings.fontFamily === 'OpenDyslexic'
                ? "'OpenDyslexic', 'Comic Sans MS', sans-serif"
                : readerSettings.fontFamily === 'Inter'
                  ? "'Inter', sans-serif"
                  : readerSettings.fontFamily === 'Plus Jakarta Sans'
                    ? "'Plus Jakarta Sans', sans-serif"
                    : readerSettings.fontFamily === 'JetBrains Mono'
                      ? "'JetBrains Mono', monospace"
                      : readerSettings.fontFamily === 'Cormorant Garamond'
                        ? "'Cormorant Garamond', serif"
                        : readerSettings.fontFamily === 'Newsreader'
                          ? "'Newsreader', serif"
                          : readerSettings.fontFamily === 'Playfair Display'
                            ? "'Playfair Display', serif"
                            : "'Merriweather', Georgia, serif",
        fontSize: `${readerSettings.fontSize}px`,
        lineHeight: readerSettings.lineHeight,
        textAlign: readerSettings.textAlign === 'justify' ? 'justify' : 'left',
        hyphens: readerSettings.textAlign === 'justify' ? 'auto' : 'none'
    };

    return (
                    <div
                        className={`w-full ${widthClass} mx-auto h-full min-h-0 flex flex-col justify-center overflow-hidden relative z-15`}
                        style={{
                            paddingTop: 'max(4.25rem, calc(env(safe-area-inset-top, 0px) + 3rem))',
                            paddingBottom: ttsIsMiniPlayerVisible
                                ? '0.25rem'
                                : 'max(3.75rem, calc(env(safe-area-inset-bottom, 0px) + 2.5rem))',
                            paddingLeft:
                                'max(1.25rem, calc(env(safe-area-inset-left, 0px) + 0.75rem))',
                            paddingRight:
                                'max(1.25rem, calc(env(safe-area-inset-right, 0px) + 0.75rem))'
                        }}
                    >
                        <div
                            className={`reader-spine-depth ${
                                (isTouchDragging && (touchDragOffset || 0) < 0) ||
                                pageSlideDirection === 'next'
                                    ? 'opacity-100'
                                    : 'opacity-0'
                            }`}
                        />
                        <div
                            className={`reader-spine-depth-right ${
                                (isTouchDragging && (touchDragOffset || 0) > 0) ||
                                pageSlideDirection === 'prev'
                                    ? 'opacity-100'
                                    : 'opacity-0'
                            }`}
                        />

                        {isSceneTransitioning && activeChapter && (
                            <div className="absolute inset-0 z-25 flex items-center justify-center pointer-events-none transition-opacity duration-300">
                                <div className="px-6 py-4 rounded-2xl reader-ui-card border reader-ui-border shadow-2xl text-center max-w-sm space-y-1.5 animate-scale-in backdrop-blur-md">
                                    <span className="text-[0.625rem] font-mono uppercase tracking-widest text-gold font-bold block">
                                        Chapter {activeChapter.chapterNumber}
                                    </span>
                                    <h4 className="font-serif font-bold text-base text-ink-900 dark:text-stone-100">
                                        {activeChapter.title}
                                    </h4>
                                </div>
                            </div>
                        )}

                        {hasAnyChapterProse && activeChapter ? (
                            <div
                                className={`w-full h-full overflow-hidden relative ${
                                    pageSlideDirection === 'next'
                                        ? 'reader-page-slide-next'
                                        : pageSlideDirection === 'prev'
                                          ? 'reader-page-slide-prev'
                                          : ''
                                }`}
                            >
                                <div
                                    key={`chapter-${activeChapterIdx}`}
                                    ref={readerColumnsContainerRef}
                                    className={`reader-page-column-container ${
                                        readerSettings.paragraphStyle === 'indented'
                                            ? 'reader-indented'
                                            : ''
                                    } reader-drop-cap reader-prose`}
                                    style={{
                                        ...textStyle,
                                        columnWidth:
                                            readerContainerWidth > 0
                                                ? `${readerContainerWidth}px`
                                                : '100%',
                                        columnGap:
                                            typeof window !== 'undefined' &&
                                            layoutWidthPx() <= 640
                                                ? '24px'
                                                : '48px',
                                        transform: `translateX(${
                                            -(
                                                readerPageIndex *
                                                ((readerContainerWidth || 600) +
                                                    (typeof window !== 'undefined' &&
                                                    layoutWidthPx() <= 640
                                                        ? 24
                                                        : 48))
                                            ) + (isTouchDragging ? touchDragOffset || 0 : 0)
                                        }px)`,
                                        transition:
                                            isTouchDragging || isSceneTransitioning
                                                ? 'none'
                                                : typeof window !== 'undefined' &&
                                                    layoutWidthPx() <= 640
                                                  ? 'transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1)'
                                                  : 'transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1)'
                                    }}
                                >
                                    <div className="reader-chapter-header space-y-1.5 text-center">
                                        <div className="inline-block px-3.5 py-1 rounded-full reader-ui-card border reader-ui-border text-[0.6875rem] font-mono font-bold uppercase tracking-widest text-gold shadow-2xs mb-2">
                                            <span className="reader-chapter-number">
                                                Chapter {activeChapter.chapterNumber}
                                            </span>
                                        </div>
                                        <h2 className="reader-chapter-title font-serif font-bold text-2xl sm:text-3xl text-ink-900 dark:text-stone-100 tracking-tight leading-tight">
                                            {activeChapter.title}
                                        </h2>
                                    </div>

                                    {activeChapterScenes.map((sc, scIdx) => {
                                        if (!sc.proseText) return null;
                                        const showDividerBefore =
                                            scIdx > 0 &&
                                            activeChapterScenes
                                                .slice(0, scIdx)
                                                .some((prevSc) => prevSc.hasProse);
                                        return (
                                            <div
                                                key={sc.sceneKey}
                                                id={`reader-paginated-scene-${activeChapterIdx}-${sc.sceneIdx}`}
                                                className="reader-scene-paginated-block"
                                            >
                                                {showDividerBefore && (
                                                    <div
                                                        className="reader-scene-divider-line"
                                                        role="separator"
                                                        aria-label="Scene break"
                                                    />
                                                )}
                                                <div
                                                    className="reader-text"
                                                    dangerouslySetInnerHTML={{
                                                        __html: formatReaderProse(sc.proseText, {
                                                            isAudioDrama:
                                                                isAudioDramaStory || undefined,
                                                            speakerPalette: dramaSpeakerPalette
                                                        })
                                                    }}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : (
                            <div className="text-center my-auto p-8 rounded-2xl reader-ui-card max-w-md mx-auto space-y-4 border">
                                <div className="w-12 h-12 rounded-2xl bg-gold-tint text-gold flex items-center justify-center mx-auto">
                                    <PenTool size={22} />
                                </div>
                                <h3 className="text-lg font-bold font-serif">
                                    Prose Not Yet Drafted
                                </h3>
                                <p className="text-xs opacity-70 leading-relaxed">
                                    Chapter {activeChapter?.chapterNumber || 1} has not been written
                                    yet.
                                </p>
                                <div className="flex gap-2 justify-center pt-2">
                                    <button
                                        onClick={() => setView('writer')}
                                        className="px-4 py-2 bg-btn text-btn-ink rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                                    >
                                        Draft in Studio
                                    </button>
                                    {activeChapterIdx < storyChapters.length - 1 && (
                                        <button
                                            onClick={goToNextReaderChapter}
                                            className="px-4 py-2 reader-ui-card rounded-xl text-xs font-bold border shadow-2xs cursor-pointer"
                                        >
                                            Next Chapter
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
    );
}
