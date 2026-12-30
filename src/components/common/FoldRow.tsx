/**
 * @module components/common/FoldRow
 * A row of a list that opens on what is in it. For a card that folds, see `FoldedSection`.
 */

import React, { useId, useState } from 'react';
import { ChevronDown } from '@/components/icons';

export interface FoldRowProps {
    /** What the row says while it is closed. It stays as the heading of what opens. */
    heading: React.ReactNode;
    /** A button at the left that works without opening the row. */
    action?: React.ReactNode;
    startsOpen?: boolean;
    children: React.ReactNode;
}

export function FoldRow({ heading, action, startsOpen = false, children }: FoldRowProps) {
    const [isOpen, setIsOpen] = useState(startsOpen);
    const contentId = useId();
    return (
        <div>
            <div className="flex items-center gap-2">
                {action}
                <button
                    type="button"
                    onClick={() => setIsOpen(!isOpen)}
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? contentId : undefined}
                    className="flex-1 min-w-0 min-h-[3.25rem] py-2.5 flex items-center gap-3 text-left text-sm font-semibold text-ink-900 cursor-pointer"
                >
                    <span className="flex-1 min-w-0">{heading}</span>
                    <ChevronDown
                        size={16}
                        aria-hidden="true"
                        className={`shrink-0 text-ink-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                </button>
            </div>
            {isOpen && <div id={contentId}>{children}</div>}
        </div>
    );
}
