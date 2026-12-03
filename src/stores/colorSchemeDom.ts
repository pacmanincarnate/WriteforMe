/**
 * @module stores/colorSchemeDom
 * Works out what a chosen colour scheme means (light or dark base, plus any token overrides) and
 * writes it to the page root, so every screen, dialog and portal follows it.
 */

import { CUSTOM_SCHEME, DEFAULT_DARK_SCHEME, LIGHT_SCHEME, findColorScheme } from '@/config';
import { isDarkPalette, isPalette, paletteTokens, type Palette } from '@/domain/appearance';

export interface ResolvedScheme {
    id: string;
    theme: 'light' | 'dark';
    tokens: Record<string, string>;
}

/** An unknown id, or Custom with no usable palette, falls back to the base for `fallbackDark`. */
export function resolveColorScheme(
    id: string,
    customPalette: Palette | null,
    fallbackDark = false
): ResolvedScheme {
    if (id === CUSTOM_SCHEME && isPalette(customPalette)) {
        return {
            id,
            theme: isDarkPalette(customPalette) ? 'dark' : 'light',
            tokens: paletteTokens(customPalette)
        };
    }
    const scheme =
        (id !== CUSTOM_SCHEME && findColorScheme(id)) ||
        findColorScheme(fallbackDark ? DEFAULT_DARK_SCHEME : LIGHT_SCHEME);
    if (!scheme) return { id: LIGHT_SCHEME, theme: 'light', tokens: {} };
    return {
        id: scheme.id,
        theme: scheme.dark ? 'dark' : 'light',
        tokens: scheme.palette ? paletteTokens(scheme.palette) : {}
    };
}

let written: string[] = [];

export function applyColorSchemeToDom(resolved: ResolvedScheme): void {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement;
    root.classList.toggle('dark', resolved.theme === 'dark');
    root.setAttribute('data-theme', resolved.theme);
    root.setAttribute('data-scheme', resolved.id);
    for (const name of written) root.style.removeProperty(name);
    written = Object.keys(resolved.tokens);
    for (const name of written) root.style.setProperty(name, resolved.tokens[name]);
}

export const systemPrefersDark = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
