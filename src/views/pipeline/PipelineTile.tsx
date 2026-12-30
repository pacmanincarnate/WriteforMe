/**
 * @module views/pipeline/PipelineTile
 * One sequence or one scene on a map of the story: its name, what is there, and a mark.
 */

import type { ReactNode } from 'react';

export interface PipelineTileProps {
    title: string;
    children: ReactNode;
    mark?: ReactNode;
    isWorking?: boolean;
    /** What a press does, for a screen reader; for the eye the mark says it. */
    action?: string;
    /** Left out while there is nothing to open. */
    onPress?: () => void;
}

export function PipelineTile({ title, children, mark, isWorking, action, onPress }: PipelineTileProps) {
    const look = `min-w-0 p-3 rounded-xl border text-left flex flex-col gap-1.5 ${
        isWorking ? 'border-gold' : 'border-edge bg-inset'
    }`;
    const content = (
        <>
            <span className="flex items-start justify-between gap-2">
                <span className="font-bold text-sm text-ink-900 line-clamp-3 break-words min-w-0">
                    {title}
                </span>
                {mark}
            </span>
            <span className="text-xs text-ink-600 space-y-1.5">{children}</span>
            {action && <span className="sr-only">{action}</span>}
        </>
    );
    return onPress ? (
        <button
            type="button"
            onClick={onPress}
            className={`${look} transition-colors cursor-pointer hover:bg-wash hover:border-edge-strong`}
        >
            {content}
        </button>
    ) : (
        <div className={look}>{content}</div>
    );
}

export const PIPELINE_MAP = 'p-5 sm:p-6 rounded-2xl bg-surface border border-edge shadow-sm space-y-5';
export const PIPELINE_TILES = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5';
