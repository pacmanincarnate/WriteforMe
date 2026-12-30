/**
 * @module config/colorSchemes
 * The colour schemes on Settings > Appearance. Folio Bianca and Atelier Nuit are the light and
 * dark bases written out in `src/styles/tokens.css`; every other scheme is four colours that
 * `domain/appearance/palette` turns into tokens over one of those bases. See
 * docs/COLOR_SCHEMES.md.
 */

import type { Palette } from '@/domain/appearance';

export const LIGHT_SCHEME = 'folio';
export const DEFAULT_DARK_SCHEME = 'atelier';
export const CUSTOM_SCHEME = 'custom';

export interface ColorScheme {
    id: string;
    label: string;
    dark: boolean;
    /** What the picker's dot is filled with: a mid-tone of the scheme, so dark schemes tell apart. */
    swatch: string;
    /** Absent for the two bases, which tokens.css draws. */
    palette?: Palette;
}

const GOLD = '#C9A96E';

const tinted = (
    id: string,
    label: string,
    swatch: string,
    background: string,
    surface: string,
    text: string
): ColorScheme => ({
    id,
    label,
    dark: true,
    swatch,
    palette: { accent: GOLD, background, surface, text }
});

export const COLOR_SCHEMES: ColorScheme[] = [
    { id: LIGHT_SCHEME, label: 'Folio Bianca', dark: false, swatch: '#FFFFFF' },
    { id: DEFAULT_DARK_SCHEME, label: 'Atelier Nuit', dark: true, swatch: '#3A3A44' },
    tinted('slate', 'Slate', '#3B4C66', '#0F151E', '#18212E', '#E9EDF2'),
    tinted('umber', 'Umber', '#6A4A30', '#1D150F', '#2A1F16', '#F3EADD'),
    tinted('moss', 'Moss', '#42583A', '#101A12', '#18261B', '#EDF0E6'),
    tinted('wine', 'Wine', '#6B3347', '#1E0F17', '#2B1722', '#F4EAEC'),
    tinted('ash', 'Ash', '#6B6B6B', '#1F1F1F', '#2B2B2B', '#EDEDED')
];

export const COLOR_SCHEME_TITLE = 'Colours';

export const COLOR_SCHEME_LABELS = {
    system: 'Match system',
    custom: 'Custom'
} as const;

/** What a new custom palette starts from: Atelier Nuit's and Folio Bianca's own four colours. */
export const DARK_STARTING_PALETTE: Palette = {
    accent: GOLD,
    background: '#141416',
    surface: '#1E1E22',
    text: '#F5F0E8'
};
export const LIGHT_STARTING_PALETTE: Palette = {
    accent: '#8C6B32',
    background: '#F7F5F0',
    surface: '#FFFFFF',
    text: '#1C1917'
};

export const findColorScheme = (id: string): ColorScheme | undefined =>
    COLOR_SCHEMES.find((scheme) => scheme.id === id);
