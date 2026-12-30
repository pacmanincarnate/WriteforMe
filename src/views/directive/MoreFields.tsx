/**
 * @module views/directive/MoreFields
 * The fields of a change that are not needed to judge it, one press away.
 */

import type React from 'react';
import { ChevronDown } from '@/components';

export function MoreFields({ children }: { children: React.ReactNode }) {
    return (
        <details className="group">
            <summary className="list-none [&::-webkit-details-marker]:hidden inline-flex items-center gap-1 min-h-11 md:min-h-0 text-xs font-bold text-ink-700 hover:text-ink-900 cursor-pointer">
                More fields
                <ChevronDown size={14} aria-hidden="true" className="transition-transform group-open:rotate-180" />
            </summary>
            <div className="pt-3">{children}</div>
        </details>
    );
}
