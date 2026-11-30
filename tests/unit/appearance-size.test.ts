import { describe, expect, it } from 'vitest';
import {
    READER_TEXT_SIZE,
    UI_SCALE,
    clampReaderTextSize,
    clampUiScale,
    effectiveUiScale,
    maxUiScaleForWidth
} from '@/config';

describe('interface size', () => {
    it('keeps a saved size in range and on a step', () => {
        expect(clampUiScale('125')).toBe(125);
        expect(clampUiScale(123)).toBe(125);
        expect(clampUiScale(10)).toBe(UI_SCALE.min);
        expect(clampUiScale(900)).toBe(UI_SCALE.max);
    });

    it('falls back to 100 when nothing readable is saved', () => {
        expect(clampUiScale(null)).toBe(100);
        expect(clampUiScale('')).toBe(100);
        expect(clampUiScale('large')).toBe(100);
    });

    it('gives a wide window the whole range and a phone almost none', () => {
        expect(maxUiScaleForWidth(1920)).toBe(UI_SCALE.max);
        expect(maxUiScaleForWidth(820)).toBe(UI_SCALE.max);
        expect(maxUiScaleForWidth(390)).toBe(105);
        expect(maxUiScaleForWidth(320)).toBe(100);
    });

    it('never lays the page out narrower than the audited minimum', () => {
        for (const width of [320, 360, 390, 414, 480, 540, 768, 1024, 1375]) {
            const scale = maxUiScaleForWidth(width);
            if (scale > 100) expect(width / (scale / 100)).toBeGreaterThanOrEqual(360);
        }
    });

    it('draws the saved size, held to what the window can take', () => {
        expect(effectiveUiScale(150, 1375)).toBe(150);
        expect(effectiveUiScale(150, 390)).toBe(105);
        expect(effectiveUiScale(85, 390)).toBe(85);
    });
});

describe('reading text size', () => {
    it('keeps a saved size in range', () => {
        expect(clampReaderTextSize(18)).toBe(18);
        expect(clampReaderTextSize(4)).toBe(READER_TEXT_SIZE.min);
        expect(clampReaderTextSize(99)).toBe(READER_TEXT_SIZE.max);
        expect(clampReaderTextSize(undefined)).toBe(READER_TEXT_SIZE.default);
    });
});
