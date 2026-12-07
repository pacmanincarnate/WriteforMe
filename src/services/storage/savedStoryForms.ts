/**
 * @module services/storage/savedStoryForms
 * Where the writer's own story forms are kept: one list in local storage, shared by every
 * story. `storyFormById` is the one lookup for a picked form, bank or saved.
 */
import { STORAGE_KEYS, bankStoryForm } from '@/config';
import {
    SAVED_STORY_FORMS_MAX,
    parseSavedStoryForms,
    toSavedStoryForm
} from '@/domain/story/savedForms';
import type { StoryForm } from '@/types';

export function listSavedStoryForms(): StoryForm[] {
    try {
        return parseSavedStoryForms(localStorage.getItem(STORAGE_KEYS.savedStoryForms));
    } catch {
        return [];
    }
}

function write(forms: StoryForm[]): boolean {
    try {
        localStorage.setItem(STORAGE_KEYS.savedStoryForms, JSON.stringify(forms));
        return true;
    } catch {
        return false;
    }
}

/** Keeps a form under a name. Returns the kept form, or null when it could not be kept. */
export function saveStoryForm(form: StoryForm, name: string): StoryForm | null {
    const forms = listSavedStoryForms();
    if (forms.length >= SAVED_STORY_FORMS_MAX) return null;
    const saved = toSavedStoryForm(
        form,
        name,
        forms.map((kept) => kept.id)
    );
    return saved && write([...forms, saved]) ? saved : null;
}

export function deleteSavedStoryForm(id: string): void {
    write(listSavedStoryForms().filter((form) => form.id !== id));
}

/** Puts back a form that was just deleted, where it was. */
export function restoreSavedStoryForm(form: StoryForm, at: number): void {
    const forms = listSavedStoryForms().filter((kept) => kept.id !== form.id);
    forms.splice(Math.max(0, at), 0, form);
    write(forms);
}

/** The form a New Story field value stands for: one of the bank, or one of the writer's own. */
export function storyFormById(id: string): StoryForm | null {
    const saved = listSavedStoryForms().find((form) => form.id === id);
    return saved ? structuredClone(saved) : bankStoryForm(id);
}
