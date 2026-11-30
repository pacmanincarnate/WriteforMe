/**
 * @module config/appearance
 * Interface size and reading text size: the two sliders on Settings > Appearance.
 *
 * Interface size sets the root font size, so everything sized in rem (text, padding, widths)
 * grows together. Sizes pinned in px do not follow it; write text sizes in rem. The reader's own
 * text size is in px on purpose, so the two sliders stay independent. See docs/APPEARANCE_SIZE.md.
 */

export const UI_SCALE = { min: 85, max: 150, step: 5, default: 100 } as const;
export const READER_TEXT_SIZE = { min: 14, max: 32, step: 1, default: 18 } as const;

export const UI_SCALE_LABEL = 'Interface Size';
export const READER_TEXT_SIZE_LABEL = 'Reading Text Size';

interface Range {
    min: number;
    max: number;
    step: number;
    default: number;
}

function clampTo(range: Range, value: unknown): number {
    const n = Number(value);
    if (value === null || value === '' || !Number.isFinite(n)) return range.default;
    const stepped = Math.round(n / range.step) * range.step;
    return Math.min(range.max, Math.max(range.min, stepped));
}

/** A saved interface size put back in range; anything unreadable is 100. */
export const clampUiScale = (value: unknown): number => clampTo(UI_SCALE, value);

/** A saved reading text size put back in range; anything unreadable is the default. */
export const clampReaderTextSize = (value: unknown): number => clampTo(READER_TEXT_SIZE, value);

/** The narrowest layout the app is built and audited for, in CSS px at 100%. */
export const MIN_LAYOUT_WIDTH_PX = 360;

/**
 * The largest interface size this window can take. Growing the interface is the same as
 * narrowing the window, so a phone has almost no room and a wide monitor has all of it.
 */
export function maxUiScaleForWidth(windowWidthPx: number): number {
    if (!Number.isFinite(windowWidthPx) || windowWidthPx <= 0) return UI_SCALE.max;
    const fits = Math.floor((windowWidthPx / MIN_LAYOUT_WIDTH_PX) * 100 / UI_SCALE.step) * UI_SCALE.step;
    return Math.min(UI_SCALE.max, Math.max(UI_SCALE.default, fits));
}

/** The size actually drawn: the saved one, held to what the window can take. */
export function effectiveUiScale(saved: number, windowWidthPx: number): number {
    return Math.min(clampUiScale(saved), maxUiScaleForWidth(windowWidthPx));
}

/**
 * The window's width as the layout sees it: breakpoints are rem container queries
 * (tailwind.config.ts), so at 150% a 1500px window lays out like a 1000px one. Use this, never
 * `window.innerWidth` or a width media query, when script has to agree with a breakpoint.
 */
export function layoutWidthPx(): number {
    if (typeof window === 'undefined' || typeof document === 'undefined') return 1280;
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return (window.innerWidth * 16) / rootPx;
}

/** The page root carries the size, so every screen, dialog and portal follows it. */
export function applyUiScaleToDom(scale: number): void {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement;
    const clean = effectiveUiScale(scale, typeof window === 'undefined' ? NaN : window.innerWidth);
    root.style.fontSize = clean === UI_SCALE.default ? '' : `${clean}%`;
    root.style.setProperty('--ui-scale', String(clean / 100));
}
