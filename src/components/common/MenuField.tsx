/**
 * @module components/common/MenuField
 * A menu as wide as the form it stands in.
 */

import React from 'react';
import { ChevronDown } from '@/components/icons';

export interface MenuFieldProps {
    /** Read out by screen readers; the picked option has to say enough on its own. */
    name: string;
    value: string;
    onChange: (value: string) => void;
    /** The `option` elements. */
    children: React.ReactNode;
}

export function MenuField({ name, value, onChange, children }: MenuFieldProps) {
    return (
        <div className="relative min-w-0">
            <ChevronDown
                size={15}
                aria-hidden="true"
                className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none"
            />
            <select
                aria-label={name}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-full min-h-11 bg-surface border border-edge-strong rounded-xl px-4 py-3 pr-10 text-sm max-md:text-base text-ink-900 text-ellipsis focus:border-gold outline-none appearance-none cursor-pointer hover:bg-lift transition-colors shadow-2xs"
            >
                {children}
            </select>
        </div>
    );
}
