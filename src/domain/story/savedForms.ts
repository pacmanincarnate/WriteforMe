/**
 * @module domain/story/savedForms
 * A writer's own story forms: a shape made on the Story Board, kept under a name so a new
 * story can start from it. A saved form holds the shape only, not what one story fixed or
 * locked in it. See "Your own forms" in `docs/STORY_FORMS.md`.
 */
import type { StoryForm } from '@/types';
import { isStoryForm, normalizeStoryForm } from './form';

export const SAVED_STORY_FORM_PREFIX = 'saved_';
export const SAVED_STORY_FORM_NAME_MAX_CHARS = 40;
/** The most forms kept: the list is read on every New Story page. */
export const SAVED_STORY_FORMS_MAX = 30;

export const isSavedStoryFormId = (id: unknown): boolean =>
    typeof id === 'string' && id.startsWith(SAVED_STORY_FORM_PREFIX);

/** The form as it is kept: named, with an id of its own, and without one story's fixed points. */
export function toSavedStoryForm(
    form: StoryForm,
    name: string,
    taken: Iterable<string> = []
): StoryForm | null {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, SAVED_STORY_FORM_NAME_MAX_CHARS);
    if (!clean || !isStoryForm(form)) return null;
    const used = new Set(taken);
    const slug =
        clean
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, '_')
            .replace(/^_+|_+$/g, '') || 'form';
    let id = `${SAVED_STORY_FORM_PREFIX}${slug}`;
    for (let n = 2; used.has(id); n += 1) id = `${SAVED_STORY_FORM_PREFIX}${slug}_${n}`;
    const copy = structuredClone(form);
    delete copy.reason;
    delete copy.planner_note;
    return normalizeStoryForm({
        ...copy,
        id,
        name: clean,
        description: '',
        chosen_by: 'writer',
        acts: copy.acts.map((act) => ({
            ...act,
            sequences: act.sequences.map((seq) => {
                const next = { ...seq };
                delete next.pinned;
                delete next.locked;
                return next;
            })
        }))
    });
}

/** The saved forms in a stored value; anything that is not a form of the writer's is dropped. */
export function parseSavedStoryForms(raw: string | null | undefined): StoryForm[] {
    if (!raw) return [];
    try {
        const list: unknown = JSON.parse(raw);
        if (!Array.isArray(list)) return [];
        return list
            .filter((form): form is StoryForm => isStoryForm(form) && isSavedStoryFormId(form.id))
            .slice(0, SAVED_STORY_FORMS_MAX);
    } catch {
        return [];
    }
}
