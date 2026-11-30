/**
 * @module domain/appearance/palette
 * A colour scheme is four colours: accent, background, surface and text. Every other token the
 * app paints with is worked out from those four here, so a scheme (built in or the writer's own)
 * cannot leave a label unreadable. Contrast figures are WCAG 2 ratios.
 */

export interface Palette {
    accent: string;
    background: string;
    surface: string;
    text: string;
}

export const PALETTE_KEYS = ['accent', 'background', 'surface', 'text'] as const;

/** Body text needs 4.5:1, the accent 3:1, each against both the background and the surface. */
export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_ACCENT_CONTRAST = 3;

export const isHex = (value: unknown): value is string =>
    typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);

export function isPalette(value: unknown): value is Palette {
    if (!value || typeof value !== 'object') return false;
    return PALETTE_KEYS.every((key) => isHex((value as Record<string, unknown>)[key]));
}

const channels = (hex: string): number[] =>
    [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

const toHex = (rgb: number[]): string =>
    '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');

export function luminance(hex: string): number {
    const [r, g, b] = channels(hex).map((c) => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

export function contrast(a: string, b: string): number {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `weight` 0 is all `from`, 1 is all `to`. */
export function mix(from: string, to: string, weight: number): string {
    const a = channels(from);
    const b = channels(to);
    return toHex(a.map((c, i) => c * (1 - weight) + b[i] * weight));
}

export const isDarkPalette = (palette: Palette): boolean => luminance(palette.background) < 0.3;

/** The faintest mix of `ink` into `ground` that still reads at `minimum`, starting at `start`. */
function readable(ground: string, ink: string, start: number, minimum: number): string {
    for (let weight = start; weight < 1; weight += 0.05) {
        const mixed = mix(ground, ink, weight);
        if (contrast(ground, mixed) >= minimum) return mixed;
    }
    return ink;
}

export interface PaletteReadability {
    ok: boolean;
    text: number;
    accent: number;
}

export function paletteReadability(palette: Palette): PaletteReadability {
    const worst = (ink: string) =>
        Math.min(contrast(ink, palette.background), contrast(ink, palette.surface));
    const text = worst(palette.text);
    const accent = worst(palette.accent);
    return { ok: text >= MIN_TEXT_CONTRAST && accent >= MIN_ACCENT_CONTRAST, text, accent };
}

const rgbTriple = (hex: string): string => channels(hex).join(' ');
const rgba = (hex: string, alpha: number): string => `rgba(${channels(hex).join(', ')}, ${alpha})`;

/**
 * The CSS custom properties a palette sets on the page root. Tokens it leaves alone (status
 * colours, shadows) come from the light or dark base in `src/styles/tokens.css`, picked by
 * `isDarkPalette`.
 */
export function paletteTokens(palette: Palette): Record<string, string> {
    const { accent, background, surface, text } = palette;
    const dark = isDarkPalette(palette);
    const inset = mix(background, surface, dark ? 0.4 : 0.5);
    const edge = rgba(text, dark ? 0.1 : 0.12);
    // The accent as text (links, counts): nudged toward the text colour until it reads.
    const accentInk =
        contrast(surface, accent) >= MIN_TEXT_CONTRAST
            ? accent
            : mixUntil(accent, text, surface, MIN_TEXT_CONTRAST);
    return {
        '--bg-void': background,
        '--bg-surface': surface,
        '--surface-rgb': rgbTriple(surface),
        '--bg-surface-elevated': mix(surface, text, 0.05),
        '--bg-surface-active': mix(surface, text, 0.1),
        '--bg-surface-subtle': inset,
        '--bg-sidebar': inset,
        '--bg-inset': inset,
        '--inset-rgb': rgbTriple(inset),
        '--lift': mix(surface, text, 0.04),
        '--mist-50-rgb': rgbTriple(mix(surface, text, 0.03)),
        '--mist-100-rgb': rgbTriple(mix(surface, text, 0.04)),
        '--mist-200-rgb': rgbTriple(mix(surface, text, 0.09)),
        '--mist-300-rgb': rgbTriple(mix(surface, text, 0.15)),
        '--wash': rgba(text, 0.05),
        '--wash-strong': rgba(text, 0.1),
        '--border-subtle': edge,
        '--border-highlight': rgba(text, 0.16),
        '--edge-soft': edge,
        '--edge-strong': edge,
        '--edge-300': edge,
        '--edge-bold': rgba(text, 0.14),
        '--text-primary': text,
        '--ink-950': text,
        '--ink-900': text,
        '--ink-800': mix(surface, text, 0.93),
        '--ink-700': mix(surface, text, 0.85),
        '--ink-600': readable(surface, text, 0.72, MIN_TEXT_CONTRAST),
        '--ink-500': readable(surface, text, 0.6, MIN_TEXT_CONTRAST),
        '--ink-400': readable(surface, text, 0.5, MIN_TEXT_CONTRAST),
        '--ink-300': readable(surface, text, 0.4, MIN_ACCENT_CONTRAST),
        '--text-secondary': readable(surface, text, 0.6, MIN_TEXT_CONTRAST),
        '--text-muted': readable(surface, text, 0.5, MIN_TEXT_CONTRAST),
        '--text-subtle': readable(surface, text, 0.4, MIN_ACCENT_CONTRAST),
        '--accent-gold': accent,
        '--accent-gold-rgb': rgbTriple(accent),
        '--accent-gold-glow': rgba(accent, 0.25),
        '--accent-twilight': accent,
        '--accent-twilight-glow': rgba(accent, 0.25),
        '--border-focus': rgba(accent, 0.6),
        '--gold-ink': accentInk,
        '--gold-ink-deep': mix(accentInk, text, 0.25),
        '--gold-tint': rgba(accent, dark ? 0.16 : 0.1),
        '--gold-edge': rgba(accent, 0.35),
        '--nav-active-bg': rgba(accent, dark ? 0.16 : 0.12),
        '--nav-active-edge': rgba(accent, 0.35),
        '--header-glass': rgba(surface, 0.92),
        '--act-hover-bg': mix(surface, text, 0.05),
        '--act-badge-bg': mix(surface, text, 0.07),
        '--on-gold-ink': contrast(accent, background) >= contrast(accent, text) ? background : text,
        '--book-bg': mix(background, surface, 0.6),
        '--tv-surface': mix(background, surface, 0.6),
        '--progress-track': mix(surface, text, 0.08),
        '--lib-title-hover': accentInk,
        '--lib-meta-sep': mix(surface, text, 0.25),
        '--field-edge': rgba(text, 0.14),
        '--field-placeholder': readable(inset, text, 0.4, MIN_ACCENT_CONTRAST),
        '--prose-ink': mix(surface, text, 0.96),
        '--prose-strong': text,
        '--prose-heading': text,
        '--prose-em': mix(surface, text, 0.86),
        '--prose-quote': mix(surface, text, 0.8),
        '--prose-quote-bg': rgba(accent, 0.08),
        '--prose-code-bg': mix(surface, text, 0.06),
        '--prose-pre-bg': mix(background, surface, 0.2),
        '--btn-bg': text,
        '--btn-bg-hover': mix(text, dark ? '#ffffff' : '#000000', 0.12),
        '--btn-ink': background,
        '--btn-accent': background
    };
}

/** Mixes `ink` toward `toward` until it reads on `ground` at `minimum`. */
function mixUntil(ink: string, toward: string, ground: string, minimum: number): string {
    for (let weight = 0.1; weight < 1; weight += 0.1) {
        const mixed = mix(ink, toward, weight);
        if (contrast(ground, mixed) >= minimum) return mixed;
    }
    return toward;
}
