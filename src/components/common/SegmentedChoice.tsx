/**
 * @module components/common/SegmentedChoice
 * Pick one of a few: a labelled stack of options, so a long name or a wide font never truncates. The bar is a
 * radio group, so arrow keys move between segments.
 */

import React, { useId } from 'react';

export interface SegmentedChoiceOption<T extends string> {
    id: T;
    label: string;
    /** Inline style for the segment's text, e.g. to set a font name in its own font. */
    style?: React.CSSProperties;
}

export interface SegmentedChoiceProps<T extends string> {
    label: string;
    value: T;
    options: readonly SegmentedChoiceOption<T>[];
    onChange: (next: T) => void;
}

export function SegmentedChoice<T extends string>({ label, value, options, onChange }: SegmentedChoiceProps<T>) {
    const name = useId();
    return (
        <fieldset className="min-w-0">
            <legend className="mb-2 text-[0.625rem] font-bold text-ink-400 uppercase tracking-wider font-mono">
                {label}
            </legend>
            <div className="grid grid-cols-1 gap-1 p-1 bg-mist-100 rounded-xl border border-edge-strong">
                {options.map((option) => (
                    <label
                        key={option.id}
                        className={`min-w-0 min-h-[2.375rem] px-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center justify-center cursor-pointer transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold ${
                            value === option.id
                                ? 'bg-btn text-btn-ink shadow-2xs'
                                : 'text-ink-600 hover:text-ink-900'
                        }`}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.id}
                            checked={value === option.id}
                            onChange={() => onChange(option.id)}
                            className="sr-only"
                        />
                        <span data-own-font={option.style ? '' : undefined} style={option.style}>
                            {option.label}
                        </span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
