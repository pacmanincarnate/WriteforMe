/**
 * @module views/reader/ReaderScrollView
 * Continuous scroll reading surface: prose stream, scroll-driven chapter detection, progress + reading-progress persistence.
 */

import type { Dispatch, SetStateAction } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { createAudioDramaSpeakerPalette, formatReaderProse } from '@/utils';
import type { ReaderViewProps } from './readerTypes';

type ReaderScrollViewProps = Pick<
    ReaderViewProps,
    | 'story'
    | 'storyChapters'
    | 'isProgrammaticScrollRef'
    | 'isReaderHudVisible'
    | 'isTocOpen'
    | 'isAppearanceOpen'
    | 'justTappedRef'
    | 'readerScrollContainerRef'
    | 'readerSettings'
    | 'saveReadingProgress'
    | 'setView'
    | 'toggleReaderHud'
    | 'touchHasDraggedRef'
    | 'ttsIsMiniPlayerVisible'
    | 'ttsStatus'
    | 'visibleScrollChapter'
    | 'setVisibleScrollChapter'
    | 'visibleScrollSceneRef'
> & {
    noteManualScroll: () => void;
    setScrollProgressPct: Dispatch<SetStateAction<number>>;
};

export function ReaderScrollView({
    story,
    storyChapters = [],
    isProgrammaticScrollRef,
    isReaderHudVisible,
    isTocOpen,
    isAppearanceOpen,
    justTappedRef,
    readerScrollContainerRef,
    readerSettings,
    saveReadingProgress,
    setView,
    toggleReaderHud,
    touchHasDraggedRef,
    ttsIsMiniPlayerVisible,
    ttsStatus,
    visibleScrollChapter = 0,
    setVisibleScrollChapter,
    visibleScrollSceneRef,
    noteManualScroll,
    setScrollProgressPct,
}: ReaderScrollViewProps) {
    const chaptersWithProse = useMemo(
        () => storyChapters.filter((ch) => ch.hasAnyProse),
        [storyChapters]
    );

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

    const lastScrollTopRef = useRef(0);
    const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (isReaderHudVisible && readerScrollContainerRef.current) {
            lastScrollTopRef.current = readerScrollContainerRef.current.scrollTop;
        }
    }, [isReaderHudVisible, readerScrollContainerRef]);

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        if (!el) return;
        const maxScroll = el.scrollHeight - el.clientHeight;
        const ratio = maxScroll > 0 ? el.scrollTop / maxScroll : 0;
        setScrollProgressPct(Math.round(ratio * 100));

        const lastScroll = lastScrollTopRef.current ?? el.scrollTop;
        if (
            !isProgrammaticScrollRef?.current &&
            (ttsStatus === 'playing' || ttsStatus === 'paused')
        ) {
            noteManualScroll();
        }
        if (Math.abs(el.scrollTop - lastScroll) > 25) {
            if (isReaderHudVisible && !isTocOpen && !isAppearanceOpen) {
                toggleReaderHud(false);
            }
            lastScrollTopRef.current = el.scrollTop;
        }

        if (chaptersWithProse.length > 0) {
            const containerTop = el.getBoundingClientRect().top;
            let detectedSeq = visibleScrollChapter;
            for (let i = chaptersWithProse.length - 1; i >= 0; i--) {
                const ch = chaptersWithProse[i];
                const chEl = document.getElementById(`reader-chapter-${ch.seqIdx}`);
                if (chEl) {
                    const rect = chEl.getBoundingClientRect();
                    if (rect.top <= containerTop + 200) {
                        detectedSeq = ch.seqIdx;
                        if (setVisibleScrollChapter && visibleScrollChapter !== ch.seqIdx) {
                            setVisibleScrollChapter(ch.seqIdx);
                        }
                        break;
                    }
                }
            }

            let detectedScIdx = 0;
            const curChObj = storyChapters[detectedSeq];
            if (curChObj && curChObj.scenes) {
                for (let sIdx = curChObj.scenes.length - 1; sIdx >= 0; sIdx--) {
                    const sc = curChObj.scenes[sIdx];
                    const scEl = document.getElementById(
                        `reader-scene-${detectedSeq}-${sc.sceneIdx}`
                    );
                    if (scEl) {
                        const scRect = scEl.getBoundingClientRect();
                        if (scRect.top <= containerTop + 260) {
                            detectedScIdx = sc.sceneIdx;
                            break;
                        }
                    }
                }
            }

            if (visibleScrollSceneRef) {
                visibleScrollSceneRef.current = { seqIdx: detectedSeq, sceneIdx: detectedScIdx };
            }

            if (scrollSaveTimerRef.current) clearTimeout(scrollSaveTimerRef.current);
            scrollSaveTimerRef.current = setTimeout(() => {
                if (saveReadingProgress) {
                    saveReadingProgress(detectedSeq, detectedScIdx, 0, ratio);
                }
            }, 400);
        }
    };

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
                        ref={readerScrollContainerRef}
                        onScroll={handleScroll}
                        onClick={(e) => {
                            if (
                                justTappedRef?.current ||
                                (touchHasDraggedRef && touchHasDraggedRef.current)
                            ) {
                                return;
                            }
                            if ((e.target as HTMLElement).closest('button, a, input, select')) {
                                return;
                            }
                            const screenW =
                                typeof window !== 'undefined' ? window.innerWidth : 400;
                            const screenH =
                                typeof window !== 'undefined' ? window.innerHeight : 800;
                            if (
                                e.clientX >= screenW * 0.18 &&
                                e.clientX <= screenW * 0.82 &&
                                e.clientY >= screenH * 0.12 &&
                                e.clientY <= screenH * 0.88
                            ) {
                                toggleReaderHud();
                            }
                        }}
                        className={`w-full ${widthClass} mx-auto h-full overflow-y-auto z-10 touch-scroll touch-scroll-y`}
                        style={{
                            WebkitOverflowScrolling: 'touch',
                            touchAction: 'pan-y',
                            paddingTop: 'max(5rem, calc(env(safe-area-inset-top, 0px) + 3.5rem))',
                            paddingBottom: ttsIsMiniPlayerVisible
                                ? '1.5rem'
                                : 'max(5rem, calc(env(safe-area-inset-bottom, 0px) + 3.5rem))',
                            paddingLeft:
                                'max(1.25rem, calc(env(safe-area-inset-left, 0px) + 0.75rem))',
                            paddingRight:
                                'max(1.25rem, calc(env(safe-area-inset-right, 0px) + 0.75rem))'
                        }}
                    >
                        {chaptersWithProse.length > 0 ? (
                            <div
                                className={`space-y-16 sm:space-y-24 ${
                                    readerSettings.paragraphStyle === 'indented'
                                        ? 'reader-indented'
                                        : ''
                                } reader-drop-cap reader-prose`}
                                style={textStyle}
                            >
                                {chaptersWithProse.map((ch, chIdx) => (
                                    <article
                                        key={`scroll-ch-${ch.seqIdx}`}
                                        id={`reader-chapter-${ch.seqIdx}`}
                                        className={`reader-chapter-container ${
                                            chIdx > 0
                                                ? 'mt-24 sm:mt-32 pt-16 border-t border-gold/20'
                                                : ''
                                        }`}
                                    >
                                        {chIdx > 0 && (
                                            <div className="flex items-center justify-center gap-3 mb-12 sm:mb-16 opacity-60">
                                                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-gold/40 to-transparent" />
                                                <span className="text-gold text-xs tracking-widest font-serif">
                                                    ✦ &nbsp; ✦ &nbsp; ✦
                                                </span>
                                                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-gold/40 to-transparent" />
                                            </div>
                                        )}

                                        <div className="reader-chapter-header space-y-2 text-center">
                                            <div className="inline-block px-3.5 py-1 rounded-full reader-ui-card border reader-ui-border text-[0.6875rem] font-mono font-bold uppercase tracking-widest text-gold shadow-2xs mb-2">
                                                <span className="reader-chapter-number">
                                                    Chapter {ch.chapterNumber}
                                                </span>
                                            </div>
                                            <h2 className="reader-chapter-title font-serif font-bold text-2xl sm:text-3xl md:text-4xl text-ink-900 dark:text-stone-100 tracking-tight leading-tight">
                                                {ch.title}
                                            </h2>
                                        </div>

                                        {ch.scenes.map((sc, scIdx) => {
                                            if (!sc.proseText) return null;
                                            const showDividerBefore =
                                                scIdx > 0 &&
                                                ch.scenes
                                                    .slice(0, scIdx)
                                                    .some((prev) => prev.hasProse);
                                            return (
                                                <div
                                                    key={sc.sceneKey}
                                                    id={`reader-scene-${ch.seqIdx}-${sc.sceneIdx}`}
                                                >
                                                    {showDividerBefore && (
                                                        <div
                                                            className="reader-scene-divider-line my-10 sm:my-14"
                                                            role="separator"
                                                            aria-label={`Scene ${scIdx + 1}`}
                                                        >
                                                            <div className="flex items-center justify-center gap-3 opacity-70">
                                                                <div className="h-px w-10 sm:w-16 bg-gold/40" />
                                                                <span className="text-[0.625rem] font-mono font-bold uppercase tracking-widest text-gold">
                                                                    Scene {scIdx + 1}
                                                                    {sc.title
                                                                        ? ` • ${sc.title}`
                                                                        : ''}
                                                                </span>
                                                                <div className="h-px w-10 sm:w-16 bg-gold/40" />
                                                            </div>
                                                        </div>
                                                    )}
                                                    <div
                                                        className="reader-text"
                                                        dangerouslySetInnerHTML={{
                                                            __html: formatReaderProse(
                                                                sc.proseText,
                                                                {
                                                                    isAudioDrama:
                                                                        isAudioDramaStory ||
                                                                        undefined,
                                                                    speakerPalette:
                                                                        dramaSpeakerPalette
                                                                }
                                                            )
                                                        }}
                                                    />
                                                </div>
                                            );
                                        })}
                                    </article>
                                ))}

                                <div className="pt-20 pb-16 text-center text-xs font-mono opacity-50 uppercase tracking-widest">
                                    End of Manuscript
                                </div>
                            </div>
                        ) : (
                            <div className="text-center my-auto p-8 rounded-2xl reader-ui-card max-w-md mx-auto space-y-4 border">
                                <h3 className="text-lg font-bold font-serif">
                                    Prose Not Yet Drafted
                                </h3>
                                <p className="text-xs opacity-70 leading-relaxed">
                                    No chapters have been drafted yet.
                                </p>
                                <button
                                    onClick={() => setView('writer')}
                                    className="px-4 py-2 bg-btn text-btn-ink rounded-xl text-xs font-bold cursor-pointer"
                                >
                                    Draft in Studio
                                </button>
                            </div>
                        )}
                    </div>
    );
}
