/**
 * @module components/common/ProviderSelect
 * The model service picker, in Settings and on New Story. A list rather than a row of
 * buttons: there are eight services and the row wrapped onto two or three lines.
 */

import React from 'react';
import { PROVIDER_NAMES, type ProviderId } from '@/types';
import { SettingMenu } from './SettingMenu';

export interface ProviderOption {
    id: string;
    label: string;
}

export const PROVIDER_TABS: readonly ProviderOption[] = (Object.keys(PROVIDER_NAMES) as ProviderId[]).map(
    (id) => ({
        id,
        label: PROVIDER_NAMES[id]
    })
);

export interface ProviderSelectProps {
    /** What the list is for; read out by screen readers and not shown. */
    name: string;
    value: string;
    options: readonly ProviderOption[];
    onChange: (id: string) => void;
}

export const ProviderSelect: React.FC<ProviderSelectProps> = ({ name, value, options, onChange }) => (
    <SettingMenu name={name} value={value} onChange={onChange}>
        {options.map((option) => (
            <option key={option.id} value={option.id}>
                {option.label}
            </option>
        ))}
    </SettingMenu>
);
