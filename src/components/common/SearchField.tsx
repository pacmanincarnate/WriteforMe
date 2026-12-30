/**
 * @module components/common/SearchField
 * A field that narrows the list under it while the author types.
 */

import { Search } from '@/components/icons';

export interface SearchFieldProps {
    /** What is looked for. Shown in the empty field and read out by screen readers. */
    name: string;
    value: string;
    onChange: (value: string) => void;
}

export function SearchField({ name, value, onChange }: SearchFieldProps) {
    return (
        <div className="relative">
            <Search
                size={14}
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 pointer-events-none"
            />
            <input
                type="search"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={name}
                aria-label={name}
                className="w-full min-w-0 min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg pl-8 pr-3 text-xs max-md:text-base text-ink-900 focus:border-gold focus:ring-1 focus:ring-gold-edge outline-none"
            />
        </div>
    );
}
