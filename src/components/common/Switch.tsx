/**
 * @module components/common/Switch
 * The on/off switch used by settings rows. `name` is what it turns on; screen readers hear
 * "Toggle <name>".
 */

import React from 'react';

export interface SwitchProps {
    checked: boolean;
    onChange: (next: boolean) => void;
    name: string;
    disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({ checked, onChange, name, disabled }) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={`Toggle ${name}`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
            checked ? 'bg-btn' : 'bg-mist-300'
        }`}
    >
        <span
            className={`inline-block h-4 w-4 rounded-full bg-surface transition-transform shadow-sm ${
                checked ? 'translate-x-6' : 'translate-x-1'
            }`}
        />
    </button>
);
