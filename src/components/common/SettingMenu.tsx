/**
 * @module components/common/SettingMenu
 * The menu of a setting: at the right of a `SettingRow`, or as wide as the place it stands in.
 */

import React from 'react';
import { ChevronDown } from '@/components/icons';
import { useSettingHelp } from './SettingRow';

export interface SettingMenuProps {
    /** Read out by screen readers. Leave it out inside a `label`. */
    name?: string;
    value: string | number;
    onChange: (value: string) => void;
    isWide?: boolean;
    /** The `option` elements. */
    children: React.ReactNode;
}

export function SettingMenu({ name, value, onChange, isWide = false, children }: SettingMenuProps) {
    const help = useSettingHelp();
    return (
        <span className={`relative block w-full ${isWide ? '' : 'sm:w-64'}`}>
            <ChevronDown
                size={15}
                aria-hidden="true"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none"
            />
            <select
                aria-label={name}
                aria-describedby={help}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-full appearance-none min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg px-3 pr-9 text-xs max-md:text-base font-normal text-ink-900 text-ellipsis focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors cursor-pointer"
            >
                {children}
            </select>
        </span>
    );
}
