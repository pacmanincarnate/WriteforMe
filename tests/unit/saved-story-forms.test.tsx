import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLANK_STORY_FORM_ID, bankStoryForm } from '@/config/storyFormBank';
import {
    SAVED_STORY_FORMS_MAX,
    addFormSequence,
    formSequenceCount,
    formSequences,
    parseSavedStoryForms,
    pinFormBeat,
    toSavedStoryForm
} from '@/domain/story';
import {
    deleteSavedStoryForm,
    listSavedStoryForms,
    saveStoryForm,
    storyFormById
} from '@/services/storage';
import { SaveFormButton } from '@/views/board/SaveFormButton';
import { StoryFormField } from '@/views/setup/StoryFormPicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const blank = bankStoryForm(BLANK_STORY_FORM_ID)!;
const custom = addFormSequence(blank, 1);

let root: Root | null = null;
let host: HTMLDivElement | null = null;
function mount(node: React.ReactNode) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(node));
}
const click = (el: Element | null | undefined) =>
    act(() => {
        el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

beforeEach(() => localStorage.clear());
afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
});

describe('saved story forms', () => {
    it('keeps the shape under a name, without one story’s fixed points', () => {
        const saved = toSavedStoryForm(pinFormBeat(custom, 2, 'The flood.'), '  River  Saga ')!;
        expect(saved.id).toBe('saved_river_saga');
        expect(saved.name).toBe('River Saga');
        expect(formSequenceCount(saved)).toBe(4);
        expect(formSequences(saved).some((seq) => seq.pinned)).toBe(false);
        expect(toSavedStoryForm(custom, 'River Saga', [saved.id])!.id).toBe('saved_river_saga_2');
        expect(toSavedStoryForm(custom, '   ')).toBeNull();
    });

    it('reads only forms of the writer’s own from storage', () => {
        const saved = toSavedStoryForm(custom, 'Mine')!;
        expect(parseSavedStoryForms(JSON.stringify([saved, blank, { id: 'saved_x' }, 3]))).toEqual([
            saved
        ]);
        expect(parseSavedStoryForms('not json')).toEqual([]);
        expect(parseSavedStoryForms(null)).toEqual([]);
    });

    it('saves, finds and deletes', () => {
        const saved = saveStoryForm(custom, 'Mine')!;
        expect(listSavedStoryForms().map((form) => form.name)).toEqual(['Mine']);
        expect(storyFormById(saved.id)).toEqual(saved);
        expect(storyFormById(BLANK_STORY_FORM_ID)?.id).toBe(BLANK_STORY_FORM_ID);
        expect(storyFormById('nope')).toBeNull();
        deleteSavedStoryForm(saved.id);
        expect(listSavedStoryForms()).toEqual([]);
        for (let n = 0; n < SAVED_STORY_FORMS_MAX; n += 1) saveStoryForm(custom, `Form ${n}`);
        expect(saveStoryForm(custom, 'One Too Many')).toBeNull();
    });

    it('offers to save a changed form from the board and renames the story’s copy', () => {
        const setStory = vi.fn();
        const showToast = vi.fn();
        const props = { setStory, showToast };
        mount(<SaveFormButton story={{ form: blank }} {...props} />);
        expect(document.querySelector('[data-testid="board-save-form"]')).toBeNull();
        act(() => root!.render(<SaveFormButton story={{ form: custom }} {...props} />));
        click(document.querySelector('[data-testid="board-save-form"]'));
        const field = document.querySelector<HTMLInputElement>('[data-testid="board-form-name"]')!;
        const save = document.querySelector<HTMLButtonElement>('[data-testid="board-form-save"]')!;
        expect(save.disabled).toBe(true);
        act(() => {
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
            set.call(field, 'River Saga');
            field.dispatchEvent(new Event('input', { bubbles: true }));
        });
        act(() => {
            field.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        expect(listSavedStoryForms().map((form) => form.name)).toEqual(['River Saga']);
        const next = setStory.mock.calls[0][0]({ form: pinFormBeat(custom, 1, 'Kept.') });
        expect(next.form).toMatchObject({ id: 'saved_river_saga', name: 'River Saga' });
        expect(formSequences(next.form)[0].pinned).toBe('Kept.');
        expect(showToast).toHaveBeenCalledWith(
            'Saved \u201cRiver Saga\u201d for new stories',
            'success'
        );
        expect(document.querySelector('[data-testid="board-form-name"]')).toBeNull();
    });

    it('lists the writer’s forms first in the picker, where one can be deleted and put back', () => {
        const saved = saveStoryForm(custom, 'River Saga')!;
        const onChange = vi.fn();
        mount(<StoryFormField value={saved.id} onChange={onChange} />);
        const trigger = document.querySelector('[data-testid="story-form-trigger"]');
        expect(trigger?.textContent).toContain('River Saga');
        click(trigger);
        const dialog = document.querySelector('.story-form-dialog')!;
        expect(dialog.querySelector('nav h3')?.textContent).toBe('Saved');
        click(dialog.querySelector('[data-testid="story-form-use"]'));
        expect(onChange).toHaveBeenCalledWith(saved.id);

        click(trigger);
        click(document.querySelector('[data-testid="story-form-delete"]'));
        expect(listSavedStoryForms()).toEqual([]);
        expect(document.querySelector('.story-form-dialog nav h3')?.textContent).toBe('Classic');
        click(document.querySelector('[data-testid="story-form-undelete"]'));
        expect(listSavedStoryForms()).toEqual([saved]);
        expect(document.querySelector('[data-testid="story-form-delete"]')).not.toBeNull();
        expect(document.querySelector('[data-testid="story-form-undelete"]')).toBeNull();
    });
});
