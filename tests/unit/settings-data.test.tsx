import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsAppearanceTab } from '@/views/settings/SettingsAppearanceTab';
import { SettingsDataTab } from '@/views/settings/SettingsDataTab';
import { useSettingsStore } from '@/stores';
import { mountSettings } from './helpers/settingsHarness';

const STORY = { id: 's1', title: 'The Salt Observatory', cast: [] };

describe('Settings, Data tab', () => {
    let page: ReturnType<typeof mountSettings>;
    afterEach(() => page.unmount());

    it('saves a backup of the open story, resets it, or deletes everything', () => {
        const handleExport = vi.fn();
        const handleDeleteStory = vi.fn();
        page = mountSettings(SettingsDataTab, {
            story: STORY,
            availableSceneAudioMap: {},
            loading: false,
            handleExport,
            handleDeleteStory
        });
        expect(page.host.querySelector('h3')?.textContent).toBe('The Salt Observatory');
        act(() => page.button('Export').click());
        expect(handleExport).toHaveBeenCalledTimes(1);
        expect(page.button('Reset story')).toBeTruthy();
        act(() => page.button('Delete all stories').click());
        expect(handleDeleteStory).toHaveBeenCalledTimes(1);
    });

    it('offers nothing for a story that has not begun', () => {
        page = mountSettings(SettingsDataTab, {
            story: { id: 's1', title: 'Untitled Story' },
            availableSceneAudioMap: {},
            loading: false
        });
        expect(page.button('Export')).toBeUndefined();
        expect(page.button('Reset story')).toBeUndefined();
        expect(page.button('Delete all stories')).toBeTruthy();
    });
});

describe('Settings, Appearance tab', () => {
    let page: ReturnType<typeof mountSettings>;
    const defaults = useSettingsStore.getState();
    afterEach(() => {
        page.unmount();
        act(() => {
            defaults.setInterfaceFont('default');
            defaults.setUiScale(100);
            defaults.updateReaderSetting('fontSize', 18);
        });
    });

    it('sets the font at once, and the size of the interface once the thumb is let go', () => {
        page = mountSettings(SettingsAppearanceTab, {});
        page.pick('Interface font', 'atkinson');
        expect(useSettingsStore.getState().interfaceFont).toBe('atkinson');

        const size = page.labelled<HTMLInputElement>('Interface size')!;
        const reset = page.labelled<HTMLButtonElement>('Reset interface size')!;
        expect(reset.className).toContain('invisible');
        page.type(size, '110');
        expect(size.getAttribute('aria-valuetext')).toBe('110%');
        expect(useSettingsStore.getState().uiScale).toBe(100);
        act(() => size.dispatchEvent(new Event('pointerup', { bubbles: true })));
        expect(useSettingsStore.getState().uiScale).toBe(110);
        act(() => reset.click());
        expect(document.activeElement).toBe(size);
        expect(useSettingsStore.getState().uiScale).toBe(100);

        page.type(page.labelled<HTMLInputElement>('Reading text size')!, '20');
        expect(useSettingsStore.getState().readerSettings.fontSize).toBe(20);
    });
});
