/**
 * @module components/plan/PlanFold
 * A part of a page folded to one row, which says in a line what is in it.
 */

import type { ReactNode } from 'react';
import { ChevronDown } from '@/components/icons';

export interface PlanFoldProps {
    title: string;
    /** What is inside, while it is folded. */
    line: string;
    children: ReactNode;
}

export function PlanFold({ title, line, children }: PlanFoldProps) {
    return (
        <details className="group/plan">
            <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer min-h-11 flex items-center gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
                <span className="shrink-0 text-sm font-semibold text-ink-900">{title}</span>
                <span className="flex-1 min-w-0 truncate text-xs text-ink-500 group-open/plan:invisible">
                    {line || 'Nothing yet'}
                </span>
                <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-ink-400 transition-transform group-open/plan:rotate-180"
                />
            </summary>
            <div className="pt-2 pb-4">{children}</div>
        </details>
    );
}
