import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROMPT_OVERRIDES_STORAGE_KEY } from '@/hooks';
import { PROMPTS } from '@/prompts';
import { applyPromptOverrides, exportPromptOverrides, savePromptOverride } from '@/prompts/overrides';
import { useUiStore } from '@/stores';
import { SettingsPromptsTab } from '@/views/settings/SettingsPromptsTab';
import { mountSettings } from './helpers/settingsHarness';

const KEY = 'entityNameRepair';
const SHIPPED = (PROMPTS as unknown as Record<string, string>)[KEY];
const MINE = `${SHIPPED}\nNo names starting with K.`;

const inUse = () => (PROMPTS as unknown as Record<string, string>)[KEY];
const stored = () => JSON.parse(localStorage.getItem(PROMPT_OVERRIDES_STORAGE_KEY) || '{}');
const fileWith = (text: string) => {
    const result = savePromptOverride({}, KEY, text);
    if (!result.ok) throw new Error(result.error);
    return JSON.stringify(exportPromptOverrides(result.overrides));
};

describe('Settings, Prompts tab', () => {
    let page: ReturnType<typeof mountSettings>;
    const row = (name: string) =>
        [...page.host.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find((b) =>
            b.textContent?.startsWith(name)
        );
    const open = (name: string) => act(() => row(name)!.click());
    const area = () => page.host.querySelector('textarea')!;
    const press = (name: string) => act(() => page.button(name).click());
    const question = () => useUiStore.getState().confirmModalState;
    const confirm = () => act(() => question().onConfirm?.());
    const importFile = (text: string) => {
        const input = page.host.querySelector<HTMLInputElement>('[data-testid="prompts-import-input"]')!;
        Object.defineProperty(input, 'files', { value: [{ text: async () => text }], configurable: true });
        return act(async () => {
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
    };

    beforeEach(() => {
        page = mountSettings(SettingsPromptsTab, {});
    });

    afterEach(() => {
        page.unmount();
        applyPromptOverrides({});
        localStorage.removeItem(PROMPT_OVERRIDES_STORAGE_KEY);
        useUiStore.setState({ promptDrafts: {}, toast: null });
    });

    it('is a short list in the order a story is made, and shows no buttons on a text nobody changed', () => {
        const names = [...page.host.querySelectorAll('button[aria-expanded]')].map((b) => b.textContent);
        expect(names).toEqual([
            'The idea',
            'Outline',
            'Text',
            'Memory',
            'Change',
            'Polish',
            'Audio',
            'Series and serials'
        ]);
        expect(page.button('Export').disabled).toBe(true);
        open('Text');
        open('Stock names and places');
        expect(area().value).toBe(SHIPPED);
        expect(page.button('Save')).toBeUndefined();
        expect(page.button('Reset to default')).toBeUndefined();
    });

    it('cannot save a text the app could not read the answer by, and says what is missing', () => {
        open('Text');
        open('Stock names and places');
        page.type(area(), 'Pick better names.');
        expect(page.host.querySelector('[role="status"]')?.textContent).toMatch(
            /^Missing: <new>, <old>.*\. The app reads the answer by these\.$/
        );
        expect(page.button('Save').disabled).toBe(true);
        page.type(area(), '');
        expect(page.host.querySelector('[role="status"]')?.textContent).toBe('The text is empty');
        press('Cancel');
        expect(area().value).toBe(SHIPPED);
        expect(page.host.querySelector('[role="status"]')?.textContent).toBe('');
    });

    it('saves a text, shows what is different, and asks before it goes back to the default', () => {
        open('Text');
        open('Stock names and places');
        page.type(area(), MINE);
        expect(row('Text')?.textContent).toContain('Not saved');
        press('Save');
        expect(inUse()).toBe(MINE);
        expect(stored()[KEY].text).toBe(MINE);
        expect(row('Stock names and places')?.textContent).toContain('Edited');

        press('Show changes');
        expect([...page.host.querySelectorAll('ins')].map((el) => el.textContent)).toEqual([
            'No names starting with K.'
        ]);

        press('Reset to default');
        expect(question().title).toBe('Reset “Stock names and places” to the default?');
        expect(inUse()).toBe(MINE);
        confirm();
        expect(inUse()).toBe(SHIPPED);
        expect(stored()).toEqual({});
        expect(area().value).toBe(SHIPPED);
        expect(row('Text')?.textContent).toBe('Text');
    });

    it('keeps what is typed while the row, the group or the page is closed', () => {
        open('Text');
        open('Stock names and places');
        page.type(area(), MINE);
        open('Stock names and places');
        open('Text');
        page.unmount();
        page = mountSettings(SettingsPromptsTab, {});
        open('Text');
        open('Stock names and places');
        expect(area().value).toBe(MINE);
        expect(inUse()).toBe(SHIPPED);
    });

    it('imports a file into the open text, and asks before it replaces one of yours', async () => {
        open('Text');
        open('Stock names and places');
        await importFile(fileWith(MINE));
        expect(useUiStore.getState().toast?.message).toBe('1 prompt imported');
        expect(area().value).toBe(MINE);
        expect(inUse()).toBe(MINE);
        expect(page.button('Export').disabled).toBe(false);

        await importFile(fileWith(`${MINE} Or Q.`));
        expect(question().title).toBe('Replace your “Stock names and places”?');
        expect(inUse()).toBe(MINE);
        confirm();
        expect(inUse()).toBe(`${MINE} Or Q.`);

        // What is typed and not saved is asked about too.
        page.type(area(), `${MINE} Or X.`);
        await importFile(fileWith(`${MINE} Or Q.`));
        expect(question().title).toBe('Replace your “Stock names and places”?');
        confirm();
        expect(area().value).toBe(`${MINE} Or Q.`);
    });

    it('says when a file holds no prompts', async () => {
        await importFile('{"categories":[]}');
        expect(useUiStore.getState().toast?.message).toBe('That file holds no prompts from this app');
    });

    it('marks a text that an update left out of use', () => {
        page.unmount();
        localStorage.setItem(
            PROMPT_OVERRIDES_STORAGE_KEY,
            JSON.stringify({ [KEY]: { text: 'Pick better names.', defaultHash: 'old', updatedAt: 1 } })
        );
        page = mountSettings(SettingsPromptsTab, {});
        expect(row('Text')?.textContent).toBe('Text Not in use');
        open('Text');
        open('Stock names and places');
        expect(page.host.textContent).toContain('The default is used, not your text');
        expect(area().value).toBe('Pick better names.');
    });

    it('lets go of a changed default once the author keeps their own text', () => {
        page.unmount();
        localStorage.setItem(
            PROMPT_OVERRIDES_STORAGE_KEY,
            JSON.stringify({ [KEY]: { text: MINE, defaultHash: 'old', updatedAt: 1 } })
        );
        page = mountSettings(SettingsPromptsTab, {});
        expect(row('Text')?.textContent).toBe('Text New default');
        open('Text');
        open('Stock names and places');
        press('Keep mine');
        expect(row('Text')?.textContent).toBe('Text Edited');
        expect(stored()[KEY].text).toBe(MINE);
        expect(page.host.textContent).not.toContain('An update changed the default');
    });

    it('says how many of the imported prompts cannot be used, and how many are not known', async () => {
        await importFile(
            JSON.stringify({
                kind: 'ellipsisprose-prompts',
                prompts: { [KEY]: { text: 'Pick better names.' }, goneInThisVersion: { text: 'x' } }
            })
        );
        expect(useUiStore.getState().toast?.message).toBe(
            '1 prompt imported, 1 not in use, 1 left out that this version does not have'
        );
    });

    it('keeps what is typed when the browser has no room to save it', () => {
        open('Text');
        open('Stock names and places');
        page.type(area(), MINE);
        const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });
        press('Save');
        full.mockRestore();
        expect(useUiStore.getState().toast?.message).toBe('Not saved: this browser has no room left');
        expect(area().value).toBe(MINE);
        expect(inUse()).toBe(SHIPPED);
        expect(row('Text')?.textContent).toBe('Text Not saved');
    });

    it('finds a prompt by its name, by what it does and by its key, and opens its group', () => {
        const search = page.labelled<HTMLInputElement>('Find a prompt')!;
        for (const words of ['stock names', 'AI models overuse', 'entityname']) {
            page.type(search, words);
            expect(row('Stock names and places')).toBeTruthy();
            expect(row('Writing')).toBeUndefined();
        }
        page.type(search, 'zebra');
        expect(page.host.textContent).toContain('No prompt has “zebra”');
    });
});
