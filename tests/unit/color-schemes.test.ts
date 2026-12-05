import { describe, expect, it } from 'vitest';
import {
    COLOR_SCHEMES,
    CUSTOM_SCHEME,
    DARK_STARTING_PALETTE,
    DEFAULT_DARK_SCHEME,
    LIGHT_SCHEME,
    LIGHT_STARTING_PALETTE
} from '@/config';
import {
    MIN_ACCENT_CONTRAST,
    MIN_TEXT_CONTRAST,
    contrast,
    isDarkPalette,
    isPalette,
    paletteReadability,
    paletteTokens,
    type Palette
} from '@/domain/appearance';
import { resolveColorScheme } from '@/stores/colorSchemeDom';

const palettes: [string, Palette][] = [
    ...COLOR_SCHEMES.filter((s) => s.palette).map((s): [string, Palette] => [s.id, s.palette as Palette]),
    ['dark start', DARK_STARTING_PALETTE],
    ['light start', LIGHT_STARTING_PALETTE]
];

describe('palette', () => {
    it('measures contrast the WCAG way', () => {
        expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
        expect(contrast('#777777', '#777777')).toBe(1);
    });

    it('accepts only four six-digit hex colours', () => {
        expect(isPalette(DARK_STARTING_PALETTE)).toBe(true);
        expect(isPalette({ ...DARK_STARTING_PALETTE, text: '#fff' })).toBe(false);
        expect(isPalette({ accent: '#C9A96E' })).toBe(false);
        expect(isPalette(null)).toBe(false);
    });

    it('refuses text or an accent that does not read', () => {
        const dim = { ...DARK_STARTING_PALETTE, text: '#3A3A40' };
        expect(paletteReadability(dim).ok).toBe(false);
        const faintAccent = { ...DARK_STARTING_PALETTE, accent: '#2A2A30' };
        expect(paletteReadability(faintAccent).ok).toBe(false);
    });

    it.each(palettes)('%s reads, and so does every text token made from it', (_id, palette) => {
        expect(paletteReadability(palette).ok).toBe(true);
        const tokens = paletteTokens(palette);
        for (const ink of ['--ink-900', '--ink-700', '--ink-600', '--ink-500', '--ink-400', '--gold-ink']) {
            expect(contrast(tokens[ink], palette.surface), ink).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        }
        expect(contrast(tokens['--ink-300'], palette.surface)).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST);
        expect(contrast(tokens['--btn-ink'], tokens['--btn-bg'])).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    });

    it('keeps a weak accent readable as text by leaning it toward the text colour', () => {
        const palette = { ...DARK_STARTING_PALETTE, accent: '#7A5A2A' };
        expect(contrast(palette.accent, palette.surface)).toBeLessThan(MIN_TEXT_CONTRAST);
        const ink = paletteTokens(palette)['--gold-ink'];
        expect(contrast(ink, palette.surface)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    });

    it('knows a light palette from a dark one', () => {
        expect(isDarkPalette(DARK_STARTING_PALETTE)).toBe(true);
        expect(isDarkPalette(LIGHT_STARTING_PALETTE)).toBe(false);
    });
});

describe('resolveColorScheme', () => {
    it('leaves the two bases to the stylesheet', () => {
        expect(resolveColorScheme(LIGHT_SCHEME, null)).toEqual({ id: LIGHT_SCHEME, theme: 'light', tokens: {} });
        expect(resolveColorScheme(DEFAULT_DARK_SCHEME, null).tokens).toEqual({});
        expect(resolveColorScheme(DEFAULT_DARK_SCHEME, null).theme).toBe('dark');
    });

    it('gives a tinted scheme the dark base and its own tokens', () => {
        const slate = resolveColorScheme('slate', null);
        expect(slate.theme).toBe('dark');
        expect(slate.tokens['--bg-surface']).toBe('#18212E');
    });

    it('puts a custom palette on the base that matches its background', () => {
        expect(resolveColorScheme(CUSTOM_SCHEME, LIGHT_STARTING_PALETTE).theme).toBe('light');
        expect(resolveColorScheme(CUSTOM_SCHEME, DARK_STARTING_PALETTE).theme).toBe('dark');
    });

    it('falls back to a base when the id is unknown or Custom has no palette', () => {
        expect(resolveColorScheme('nope', null).id).toBe(LIGHT_SCHEME);
        expect(resolveColorScheme('nope', null, true).id).toBe(DEFAULT_DARK_SCHEME);
        expect(resolveColorScheme(CUSTOM_SCHEME, null, true).id).toBe(DEFAULT_DARK_SCHEME);
    });
});
