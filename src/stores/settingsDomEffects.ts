/**
 * @module stores/settingsDomEffects
 * DOM side effects for settings: theme class/attribute painting, interface font
 * loading, and colour-scheme application with persistence.
 */

import {
    STORAGE_KEYS,
    applyInterfaceFontToDom,
    type InterfaceFont
} from '@/config';
import { loadAtkinson, loadOpenDyslexic } from '@/services/fonts';
import { applyColorSchemeToDom, resolveColorScheme } from './colorSchemeDom';
import type { SettingsState, SettingsStore, ThemeMode } from './settingsStoreTypes';
import { writeStorageValue } from './storageHelpers';

/** Applies light/dark class and `data-theme` attribute cleanly to `document.documentElement`. */
export function applyThemeToDom(theme: ThemeMode): void {
    if (typeof document === 'undefined' || !document.documentElement) return;
    if (theme === 'dark') {
        document.documentElement.classList.add('dark');
        document.documentElement.setAttribute('data-theme', 'dark');
    } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.setAttribute('data-theme', 'light');
    }
}

/** Fetches the typeface the first time it is chosen, then points the interface at it. */
export function showInterfaceFont(font: InterfaceFont): void {
    if (font === 'atkinson') void loadAtkinson();
    if (font === 'opendyslexic') void loadOpenDyslexic();
    applyInterfaceFontToDom(font);
}

/** Draws a scheme and remembers it; a dark one also becomes what the light/dark button returns to. */
export function showColorScheme(
    id: string,
    get: () => SettingsStore,
    set: (partial: Partial<SettingsState>) => void
): void {
    const resolved = resolveColorScheme(id, get().customPalette, get().theme === 'dark');
    const darkScheme = resolved.theme === 'dark' ? resolved.id : get().darkScheme;
    set({ colorScheme: resolved.id, theme: resolved.theme, darkScheme });
    applyColorSchemeToDom(resolved);
    writeStorageValue(STORAGE_KEYS.colorScheme, resolved.id);
    writeStorageValue(STORAGE_KEYS.darkScheme, darkScheme);
    writeStorageValue(STORAGE_KEYS.theme, resolved.theme);
}
