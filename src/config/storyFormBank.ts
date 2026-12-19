/**
 * The bank of story forms a new story can start from. Each entry is a whole form: acts, the
 * beats in them (one beat is one sequence), and the role a beat plays for the code that needs
 * to find the inciting turn, the midpoint, the lowest point or the climax.
 * To add a form, add an entry to the matching group file; nothing else needs to change.
 * See `docs/STORY_FORMS.md`.
 */
import type { StoryForm } from '@/types';
import { CLASSIC_STORY_FORMS } from './storyFormBankClassic';
import { GENRE_STORY_FORMS, SHORT_FORM_STORY_FORMS } from './storyFormBankGenre';

export type StoryFormGroup = 'Classic' | 'Genre' | 'Short Forms';

export interface StoryFormBankEntry {
    group: StoryFormGroup;
    form: StoryForm;
}

/** The blank-board id lives with the form entry that uses it. */
export { BLANK_STORY_FORM_ID } from './storyFormBankGenre';

/** Every form in the bank, in the order it is offered. The default form is first. */
export const STORY_FORM_BANK: StoryFormBankEntry[] = [
    ...CLASSIC_STORY_FORMS.map((entry) => ({ group: 'Classic' as const, form: entry })),
    ...GENRE_STORY_FORMS.map((entry) => ({ group: 'Genre' as const, form: entry })),
    ...SHORT_FORM_STORY_FORMS.map((entry) => ({ group: 'Short Forms' as const, form: entry }))
];

/** A bank form by its id, or null. */
export function bankStoryForm(id: string): StoryForm | null {
    return STORY_FORM_BANK.find((entry) => entry.form.id === id)?.form ?? null;
}
