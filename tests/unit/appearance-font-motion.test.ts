// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    applyInterfaceFontToDom,
    applyMotionToDom,
    cleanInterfaceFont,
    cleanMotion,
    prefersReducedMotion
} from '@/config';

const systemReduces = (reduce: boolean) =>
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce') }));

afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.font;
    document.documentElement.style.removeProperty('--interface-font');
});

describe('interface font', () => {
    it('keeps a known font and falls back to Default', () => {
        expect(cleanInterfaceFont('atkinson')).toBe('atkinson');
        expect(cleanInterfaceFont('comic-sans')).toBe('default');
        expect(cleanInterfaceFont(null)).toBe('default');
    });

    it('puts the family on the page root and takes it off for Default', () => {
        applyInterfaceFontToDom('opendyslexic');
        expect(document.documentElement.dataset.font).toBe('opendyslexic');
        expect(document.documentElement.style.getPropertyValue('--interface-font')).toContain('OpenDyslexic');
        applyInterfaceFontToDom('default');
        expect(document.documentElement.dataset.font).toBe('default');
        expect(document.documentElement.style.getPropertyValue('--interface-font')).toBe('');
    });
});

describe('motion', () => {
    it('keeps a known choice and falls back to Match System', () => {
        expect(cleanMotion('reduce')).toBe('reduce');
        expect(cleanMotion('wobble')).toBe('system');
    });

    it('follows the computer on Match System', () => {
        applyMotionToDom('system');
        systemReduces(true);
        expect(prefersReducedMotion()).toBe(true);
        systemReduces(false);
        expect(prefersReducedMotion()).toBe(false);
    });

    it('overrides the computer either way', () => {
        systemReduces(false);
        applyMotionToDom('reduce');
        expect(prefersReducedMotion()).toBe(true);
        systemReduces(true);
        applyMotionToDom('full');
        expect(prefersReducedMotion()).toBe(false);
    });
});
