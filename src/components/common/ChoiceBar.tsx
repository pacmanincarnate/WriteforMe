/**
 * @module components/common/ChoiceBar
 * Pick one of a few short options on one line, every option in view. A radio group, so arrow
 * keys move between segments. For options with long names use `SettingMenu`.
 */

import React, { useId } from 'react';
import { useSettingHelp } from './SettingRow';

export interface ChoiceBarOption<T extends string> {
    value: T;
    label: string;
}

export interface ChoiceBarProps<T extends string> {
    /** What is being chosen, for screen readers. Not shown. */
    name: string;
    value: T;
    options: readonly ChoiceBarOption<T>[];
    onChange: (next: T) => void;
    /** 'sm' for a bar inside a dense list. */
    size?: 'md' | 'sm';
    /** Take the full width of the parent, segments sharing it equally. */
    fill?: boolean;
}

export function ChoiceBar<T extends string>({ name, value, options, onChange, size = 'md', fill = false }: ChoiceBarProps<T>) {
    const group = useId();
    const help = useSettingHelp();
    const segment = size === 'sm' ? 'min-h-11 md:min-h-[2.25rem] px-3 text-xs' : 'min-h-[2.75rem] px-4 text-xs';
    return (
        <div
            role="radiogroup"
            aria-label={name}
            aria-describedby={help}
            className={`${fill ? 'flex w-full' : 'inline-flex shrink-0'} gap-0.5 p-0.5 bg-surface rounded-lg border border-edge-strong`}
        >
            {options.map((option) => (
                <label
                    key={option.value}
                    className={`${segment} ${fill ? 'flex-1' : ''} rounded-md font-bold whitespace-nowrap flex items-center justify-center cursor-pointer transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold ${
                        value === option.value ? 'bg-btn text-btn-ink shadow-2xs' : 'text-ink-600 hover:text-ink-900'
                    }`}
                >
                    <input
                        type="radio"
                        name={group}
                        value={option.value}
                        checked={value === option.value}
                        onChange={() => onChange(option.value)}
                        className="sr-only"
                    />
                    {option.label}
                </label>
            ))}
        </div>
    );
}
