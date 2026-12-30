/**
 * @module views/pipeline/PipelineHero
 * The top of a tab: how far it is, what runs now or comes next, and the one button that moves it on.
 */

import type { ReactNode } from 'react';
import { ChevronRight } from '@/components';

const BUTTON =
    'max-sm:w-full min-h-11 md:min-h-10 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer';

export const HERO_BUTTON = `${BUTTON} bg-btn hover:bg-btn-hover text-btn-ink shadow-sm disabled:opacity-50 disabled:cursor-not-allowed`;
export const HERO_STOP_BUTTON = `${BUTTON} bg-surface hover:bg-wash border border-edge-strong text-ink-800`;

export interface PipelineHeroProps {
    /** Left out while there is nothing to measure. */
    progress?: {
        pct: number;
        /** Where the bar is, when it shows more than what is finished. */
        barPct?: number;
        /** "written · 3 of 16 scenes" */
        text: string;
        amount: string;
    };
    when?: 'Now' | 'Next';
    title: string;
    detail?: string;
    /** Opens what the title names. */
    onOpen?: () => void;
    /** The button. */
    children?: ReactNode;
}

const LINE = 'min-h-11 min-w-0 flex-1 basis-64 flex items-center text-left';

export function PipelineHero({ progress, when, title, detail, onOpen, children }: PipelineHeroProps) {
    const line = (
        <span className="flex items-baseline gap-2 min-w-0">
            {when && <span className="text-sm text-ink-500 shrink-0">{when}</span>}
            <span className="min-w-0">
                <span className="font-bold text-ink-900 break-words group-hover:underline">{title}</span>
                {detail && <span className="block text-sm text-ink-600 break-words">{detail}</span>}
            </span>
            {onOpen && <ChevronRight size={14} className="text-ink-500 shrink-0 self-center" />}
        </span>
    );
    return (
        <section className="p-5 sm:p-6 rounded-2xl bg-surface border border-edge shadow-sm space-y-4">
            {progress && (
                <>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <p className="text-ink-600 text-sm">
                            <strong className="text-2xl sm:text-3xl font-serif text-ink-900 tabular-nums">
                                {progress.pct}%
                            </strong>{' '}
                            {progress.text}
                        </p>
                        <p className="text-ink-600 text-sm tabular-nums">{progress.amount}</p>
                    </div>
                    <div className="w-full h-2 bg-mist-200 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-gold rounded-full transition-all duration-700 ease-out"
                            style={{ width: `${progress.barPct ?? progress.pct}%` }}
                        />
                    </div>
                </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                {onOpen ? (
                    <button type="button" onClick={onOpen} className={`${LINE} group cursor-pointer`}>
                        {line}
                    </button>
                ) : (
                    <div className={LINE}>{line}</div>
                )}
                {children}
            </div>
        </section>
    );
}
