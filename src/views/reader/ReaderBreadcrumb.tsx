/**
 * @module views/reader/ReaderBreadcrumb
 * Ambient sticky chapter breadcrumb shown while the reader HUD is hidden (scroll mode).
 */

import { useMemo } from 'react';
import { ChevronDown } from '@/components/icons';
import type { ReaderChapterEntry, ReaderViewProps } from './readerTypes';

type ReaderBreadcrumbProps = Pick<
    ReaderViewProps,
    | 'isReaderHudVisible'
    | 'readerSettings'
    | 'toggleReaderHud'
    | 'visibleScrollChapter'
    | 'storyChapters'
> & {
    displayChapter: ReaderChapterEntry | null;
    scrollProgressPct: number;
};

export function ReaderBreadcrumb({
    isReaderHudVisible,
    readerSettings,
    toggleReaderHud,
    visibleScrollChapter = 0,
    storyChapters = [],
    displayChapter,
    scrollProgressPct,
}: ReaderBreadcrumbProps) {
    const chaptersWithProse = useMemo(
        () => storyChapters.filter((ch) => ch.hasAnyProse),
        [storyChapters]
    );

    return (
            <div
                className={`fixed top-0 inset-x-0 z-20 transition-all duration-300 pointer-events-auto ${
                    !isReaderHudVisible &&
                    readerSettings.readingMode === 'scroll' &&
                    chaptersWithProse.length > 0
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 -translate-y-full pointer-events-none'
                }`}
                style={{
                    paddingTop: 'max(0.6rem, calc(env(safe-area-inset-top, 0px) + 0.35rem))',
                    paddingLeft: 'max(0.75rem, calc(env(safe-area-inset-left, 0px) + 0.5rem))',
                    paddingRight: 'max(0.75rem, calc(env(safe-area-inset-right, 0px) + 0.5rem))'
                }}
            >
                <button
                    type="button"
                    onClick={() => toggleReaderHud(true)}
                    className="w-full mx-auto max-w-md px-3.5 py-1.5 rounded-full backdrop-blur-md reader-ui-bg border reader-ui-border shadow-xs flex items-center justify-between gap-2.5 cursor-pointer hover:opacity-90 active:scale-98 transition-all group"
                    aria-label="Show reading controls"
                >
                    <div className="flex items-center gap-2 min-w-0 truncate">
                        <span className="text-xs font-bold text-gold-ink shrink-0">
                            Chapter {displayChapter?.chapterNumber || visibleScrollChapter + 1}
                        </span>
                        {displayChapter?.title && (
                            <>
                                <span className="text-ink-400 text-xs shrink-0">
                                    •
                                </span>
                                <span className="text-xs font-serif font-semibold truncate text-ink-800">
                                    {displayChapter.title}
                                </span>
                            </>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-xs tabular-nums font-semibold opacity-60 group-hover:opacity-100 transition-opacity">
                        <span>{scrollProgressPct}%</span>
                        <ChevronDown size={11} className="text-gold opacity-75" />
                    </div>
                </button>
            </div>
    );
}
