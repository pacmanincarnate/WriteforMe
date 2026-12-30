import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_IMAGE_MODELS, OPENAI_IMAGE_MODELS } from '@/config';
import { SettingsPicturesTab } from '@/views/settings/SettingsPicturesTab';
import type { SettingsConfirmRequest, SettingsPicturesTabProps } from '@/views/settings/settingsTypes';
import { mountSettings, type SettingsValues } from './helpers/settingsHarness';

const NEON = { id: 'custom_1', name: 'Neon', description: 'Neon colours' };
const INK = { id: 'custom_2', name: 'Ink', description: 'Black ink' };

describe('the Pictures tab', () => {
    let tab: ReturnType<typeof mountSettings<SettingsPicturesTabProps>>;
    const requestConfirm = vi.fn<(request: SettingsConfirmRequest) => void>();
    const showToast = vi.fn();
    const mount = (values: SettingsValues = {}) => {
        tab = mountSettings(SettingsPicturesTab, {
            apiKey: '',
            openRouterKey: '',
            imageApiKey: '',
            imageProvider: 'gemini',
            imageModel: DEFAULT_IMAGE_MODELS.gemini,
            geminiImageModelsList: [],
            openRouterImageModelsList: [],
            isFetchingImageModels: false,
            story: { id: 's', title: 'The Salt Clock' },
            customImageStyles: [NEON, INK],
            imageStyleDraft: null,
            fetchGeminiImageModels: vi.fn(),
            fetchOpenRouterImageModels: vi.fn(),
            requestConfirm,
            showToast,
            ...values
        });
    };
    const style = () => (tab.values().story as { imageStyle?: string }).imageStyle;
    const field = (index: number) =>
        tab.host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
            'form input, section input[type="text"], textarea'
        )[index];
    const confirm = () => act(() => void requestConfirm.mock.calls.at(-1)![0].onConfirm());

    afterEach(() => {
        tab.unmount();
        requestConfirm.mockReset();
        showToast.mockReset();
    });

    it('takes the key from Models, and says when there is none', () => {
        mount();
        expect(tab.host.textContent).toContain('Gemini API key');
        expect(tab.host.textContent).toContain('No pictures can be made without one');
        tab.unmount();
        mount({ apiKey: 'key' });
        expect(tab.host.textContent).not.toContain('No pictures can be made without one');
        expect(tab.host.querySelector<HTMLInputElement>('input[type="password"]')!.placeholder).toBe(
            'Same as in Models'
        );
        // OpenAI writes nothing in this app, so it has no key to take.
        tab.pick('Picture service', 'openai');
        expect(tab.host.textContent).toContain('OpenAI API key');
        expect(tab.host.textContent).toContain('No pictures can be made without one');
    });

    it('lists the models of the service, and takes any other by its id', () => {
        mount();
        tab.pick('Picture service', 'openai');
        expect(tab.values().imageModel).toBe(DEFAULT_IMAGE_MODELS.openai);
        const select = tab.labelled<HTMLSelectElement>('Picture model')!;
        expect(select.options).toHaveLength(OPENAI_IMAGE_MODELS.length + 1);
        expect(tab.labelled('Id of the picture model')).toBeNull();
        tab.pick('Picture model', '__other__');
        const id = tab.labelled<HTMLInputElement>('Id of the picture model')!;
        // The chosen model stays until another id is typed.
        expect(id.value).toBe(DEFAULT_IMAGE_MODELS.openai);
        // Typing past an id that is in the list keeps the field.
        tab.type(id, OPENAI_IMAGE_MODELS[0].id);
        expect(tab.labelled('Id of the picture model')).toBe(id);
        tab.type(id, 'gpt-image-9');
        expect(tab.values().imageModel).toBe('gpt-image-9');
        tab.pick('Picture model', OPENAI_IMAGE_MODELS[0].id);
        expect(tab.labelled('Id of the picture model')).toBeNull();
    });

    it('adds a style for the open story, edits it and deletes it', () => {
        mount();
        act(() => tab.button('New style').click());
        tab.type(field(0), 'Folk');
        act(() => tab.button('Add style').click());
        expect(showToast).toHaveBeenLastCalledWith('A style needs a name and a description', 'warning');
        tab.type(field(1), 'Woodcut, two colours');
        act(() => tab.button('Add style').click());
        const added = (tab.values().customImageStyles as Array<typeof NEON>)[2];
        expect(added).toMatchObject({ name: 'Folk', description: 'Woodcut, two colours' });
        expect(style()).toBe(added.id);
        expect(document.activeElement).toBe(tab.button('New style'));
        // Said once, in the row of the style.
        expect(tab.host.textContent!.split('Woodcut, two colours')).toHaveLength(2);

        act(() => tab.host.querySelector<HTMLButtonElement>('button[title="Edit Folk"]')!.click());
        tab.type(field(0), 'Folk tale');
        // Another style takes the form only after a question.
        act(() => tab.host.querySelector<HTMLButtonElement>('button[title="Edit Neon"]')!.click());
        expect(requestConfirm.mock.calls[0][0]).toMatchObject({ title: 'Discard what you typed?' });
        act(() => tab.button('Save').click());
        expect((tab.values().customImageStyles as Array<typeof NEON>)[2]).toEqual({
            ...added,
            name: 'Folk tale'
        });

        act(() => tab.host.querySelector<HTMLButtonElement>('button[title="Edit Folk tale"]')!.click());
        act(() => tab.button('Delete').click());
        confirm();
        expect(tab.values().customImageStyles).toEqual([NEON, INK]);
        expect(style()).toBe('none');
        expect(tab.values().imageStyleDraft).toBeNull();
        expect(document.activeElement).toBe(tab.button('New style'));
    });

    it('asks for no style of a story while there is none, and still takes a new one', () => {
        mount({ story: { id: 'story_default', title: '' }, customImageStyles: [] });
        expect(tab.host.textContent).not.toContain('Style in');
        act(() => tab.button('New style').click());
        tab.type(field(0), 'Folk');
        tab.type(field(1), 'Woodcut, two colours');
        act(() => tab.button('Add style').click());
        expect(showToast).toHaveBeenLastCalledWith('“Folk” added', 'success');
        expect(style()).toBeUndefined();
    });
});
