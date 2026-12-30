/**
 * @module hooks/useSettingsMirror
 * Copies the services, keys and models picked in Settings to `useSettingsStore`, which pipeline code
 * reads outside React, so a key works as soon as it is typed and not only after a reload.
 */

import { useEffect } from 'react';
import { useSettingsStore, type SettingsState } from '@/stores';

/** `values` must name the same settings on every render. */
export function useSettingsMirror(values: Partial<SettingsState>): void {
    useEffect(() => {
        useSettingsStore.setState(values);
    }, Object.values(values));
}
