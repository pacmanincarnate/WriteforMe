/**
 * @module components/cover/StylizedBlankCover
 * 8 editorial typographic book cover compositions with adaptive font scaling.
 */

import { prefersReducedMotion } from '@/config';
import type React from 'react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Shuffle } from '@/components/icons';
import { UI_DELAYS_MS } from '@/config';
import { getAdaptiveCoverTypography, getCoverStyleIndex } from '@/domain/story';
import { useDebounce } from '@/hooks/useDebounce';
import { ensureCoverFontsLoaded } from '@/services/browser';
import { fitCoverTitle } from './fitCoverTitle';
import {
    ArchitecturalMonolithComposition,
    GraphicChunkComposition,
    MonumentalSpineComposition,
    TiltedScriptComposition
} from './CoverStyleCompositionsA';
import {
    BauhausRotationComposition,
    CrescentDriftComposition,
    DropInitialMonogramComposition,
    VintageSashComposition
} from './CoverStyleCompositionsB';

export interface CoverStoryInput {
    id?: string;
    title?: string;
    coverStyle?: number;
}

export interface StylizedBlankCoverProps {
    story?: CoverStoryInput;
    theme?: 'light' | 'dark' | string;
    isLarge?: boolean;
    onCycleStyle?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * The cover. Its title follows the story's title once typing pauses, fades in when it
 * changes, and is shrunk to fit whenever the title, style, fonts or cover size change.
 */
export function StylizedBlankCover(props: StylizedBlankCoverProps) {
    const frame = useRef<HTMLDivElement>(null);
    const { story, isLarge } = props;
    const title = useDebounce(story?.title, UI_DELAYS_MS.coverTitleSettle);
    const shownTitle = useRef(title);

    useEffect(() => {
        ensureCoverFontsLoaded();
    }, []);

    useLayoutEffect(() => {
        const el = frame.current;
        if (!el) return;
        let live = true;
        const fit = () => {
            if (live) el.querySelectorAll<HTMLElement>('h2').forEach(fitCoverTitle);
        };
        fit();
        // The cover fonts are fetched on demand, so they can land after `ready` has resolved,
        // and the real face is wider than the fallback the title was first fitted in.
        const fonts = document.fonts;
        fonts?.ready.then(fit);
        fonts?.addEventListener?.('loadingdone', fit);
        const host = el.parentElement;
        const observer =
            host && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
        if (observer && host) observer.observe(host);
        return () => {
            live = false;
            fonts?.removeEventListener?.('loadingdone', fit);
            observer?.disconnect();
        };
    }, [title, story?.coverStyle, story?.id, isLarge]);

    useLayoutEffect(() => {
        if (shownTitle.current === title) return;
        shownTitle.current = title;
        const still = prefersReducedMotion();
        if (still) return;
        frame.current?.querySelectorAll<HTMLElement>('h2').forEach((heading) => {
            heading.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
        });
    }, [title]);

    return (
        <div ref={frame} className="contents">
            <CoverComposition {...props} story={{ ...story, title }} />
        </div>
    );
}

function CoverComposition({
    story = {},
    theme = 'light',
    isLarge = false,
    onCycleStyle
}: StylizedBlankCoverProps) {
    const title = (story.title || 'Untitled Novel').trim();
    const styleIdx =
        typeof story.coverStyle === 'number'
            ? Math.abs(story.coverStyle) % 8
            : getCoverStyleIndex(story.id || title);
    const isDark = theme === 'dark';
    const typo = getAdaptiveCoverTypography(styleIdx, title, isLarge);

    const cycleBtn = onCycleStyle ? (
        <button
            onClick={onCycleStyle}
            className="absolute top-2 right-2 z-20 p-1.5 rounded-full bg-black/20 hover:bg-black/50 text-white/80 hover:text-white backdrop-blur-xs opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
            title="Change cover style"
            aria-label="Change cover style"
        >
            <Shuffle size={11} />
        </button>
    ) : null;

    if (styleIdx === 0) {
        return <MonumentalSpineComposition typo={typo} title={title} isDark={isDark} cycleBtn={cycleBtn} />;
    }

    if (styleIdx === 1) {
        return <GraphicChunkComposition typo={typo} title={title} isDark={isDark} cycleBtn={cycleBtn} />;
    }

    if (styleIdx === 2) {
        return <TiltedScriptComposition typo={typo} title={title} isDark={isDark} cycleBtn={cycleBtn} />;
    }

    if (styleIdx === 3) {
        return <ArchitecturalMonolithComposition typo={typo} title={title} isDark={isDark} cycleBtn={cycleBtn} />;
    }

    if (styleIdx === 4) {
        return <DropInitialMonogramComposition typo={typo} title={title} isDark={isDark} cycleBtn={cycleBtn} />;
    }

    if (styleIdx === 5) {
        return <BauhausRotationComposition typo={typo} title={title} isDark={isDark} isLarge={isLarge} cycleBtn={cycleBtn} />;
    }

    if (styleIdx === 6) {
        return <CrescentDriftComposition typo={typo} title={title} isDark={isDark} cycleBtn={cycleBtn} />;
    }

    return <VintageSashComposition typo={typo} title={title} isDark={isDark} cycleBtn={cycleBtn} />;
}
