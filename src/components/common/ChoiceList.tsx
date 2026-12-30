/**
 * @module components/common/ChoiceList
 * Pick one of a few options that need a line to tell them apart. Rows of a `SettingGroup`, one per
 * option. A radio group, so arrow keys move between them. For short options use `ChoiceBar`.
 */

import { useId } from 'react';

export interface ChoiceListOption<T extends string | number> {
    value: T;
    label: string;
    detail: string;
}

export interface ChoiceListProps<T extends string | number> {
    /** What is being chosen, for screen readers. Not shown. */
    name: string;
    value: T;
    options: readonly ChoiceListOption<T>[];
    onChange: (next: T) => void;
}

export function ChoiceList<T extends string | number>({
    name,
    value,
    options,
    onChange
}: ChoiceListProps<T>) {
    const group = useId();
    return (
        <div role="radiogroup" aria-label={name} className="py-2">
            {options.map((option) => (
                <label
                    key={option.value}
                    className="flex items-start gap-3 -mx-3 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-wash transition-colors"
                >
                    <input
                        type="radio"
                        name={group}
                        checked={value === option.value}
                        onChange={() => onChange(option.value)}
                        className="mt-0.5 w-4 h-4 shrink-0 accent-gold-ink dark:[color-scheme:dark] cursor-pointer"
                    />
                    <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink-900">{option.label}</span>
                        <span className="block text-[0.8125rem] leading-relaxed text-ink-500">
                            {option.detail}
                        </span>
                    </span>
                </label>
            ))}
        </div>
    );
}
