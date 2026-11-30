/**
 * @module views/settings/ProviderSelect
 * The model service picker in Model Options. A list rather than a row of buttons: there are
 * seven services and the row wrapped onto two or three lines.
 */

import React from 'react';

export interface ProviderOption {
    id: string;
    label: string;
}

export interface ProviderSelectProps {
    /** What the list is for; read out by screen readers and not shown. */
    name: string;
    value: string;
    options: readonly ProviderOption[];
    onChange: (id: string) => void;
}

export const ProviderSelect: React.FC<ProviderSelectProps> = ({ name, value, options, onChange }) => (
    <select
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full sm:w-64 bg-surface border border-edge-strong rounded-xl px-3.5 py-2 text-xs font-bold text-ink-900 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors cursor-pointer"
    >
        {options.map((option) => (
            <option key={option.id} value={option.id}>
                {option.label}
            </option>
        ))}
    </select>
);
