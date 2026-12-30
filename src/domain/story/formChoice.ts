/**
 * @module domain/story/formChoice
 * Letting the outline pick a story form: what a story that asks for it looks like, the bank as
 * the chooser reads it, and the reading of its reply. See `docs/STORY_FORMS.md`.
 */
import {
    BLANK_STORY_FORM_ID,
    STORY_FORM_BANK,
    type StoryFormBankEntry
} from '@/config/storyFormBank';
import type { StoryForm } from '@/types';
import { extractTag } from '@/utils';
import { formSequenceCount, isStoryForm } from './form';

/** The value of the New Story field, and of `story.form_choice`, that leaves the pick to the outline. */
export const STORY_FORM_AUTO = 'auto';

/** What the app calls leaving the pick to the outline. */
export const STORY_FORM_AUTO_LABEL = 'Automatic';

/** True when the story asked for a form to be picked and has none yet. */
export function wantsFormChoice(story: object | null | undefined): boolean {
    const s = story as { form?: unknown; form_choice?: unknown } | null | undefined;
    return s?.form_choice === STORY_FORM_AUTO && !isStoryForm(s.form);
}

/**
 * The forms a book of this length can be told in, for the model to choose from. A form with more
 * sequences than the words can fill would make the book longer than the author asked for.
 */
export function formsForLength(targetWords: number, bank: StoryFormBankEntry[] = STORY_FORM_BANK): StoryFormBankEntry[] {
    const mostSequences = Math.max(5, Math.floor(targetWords / 1000));
    return bank.filter(({ form }) => formSequenceCount(form) <= mostSequences);
}

/** The bank as the chooser reads it: every form with its acts and beats. */
export function formatFormBankXml(bank: StoryFormBankEntry[] = STORY_FORM_BANK): string {
    const forms = bank
        // An empty shape is for a writer to build on, not for a model to pick.
        .filter(({ form }) => form.id !== BLANK_STORY_FORM_ID)
        .map(({ group, form }) => {
            const acts = form.acts
                .map(
                    (act) =>
                        `    <act title="${act.label || act.title}">${act.sequences.map((seq) => seq.title).join('; ')}</act>`
                )
                .join('\n');
            return `  <form id="${form.id}" name="${form.name}" group="${group}" acts="${form.acts.length}" beats="${formSequenceCount(form)}">
    <good_for>${form.description || ''}</good_for>${form.planner_note ? `\n    <form_note>${form.planner_note}</form_note>` : ''}
${acts}
  </form>`;
        })
        .join('\n');
    return `<story_form_bank>\n${forms}\n</story_form_bank>`;
}

/**
 * The form the chooser named, as the story's own copy marked as the model's pick, or null when
 * the reply names no form of the bank.
 */
export function parseFormChoice(
    text: unknown,
    bank: StoryFormBankEntry[] = STORY_FORM_BANK
): StoryForm | null {
    if (typeof text !== 'string') return null;
    const named = extractTag(text, 'form_id').trim().toLowerCase();
    if (!named) return null;
    const entry = bank.find(
        ({ form }) => form.id.toLowerCase() === named || form.name.toLowerCase() === named
    );
    if (!entry) return null;
    const reason = extractTag(text, 'reason').replace(/\s+/g, ' ').trim();
    return {
        ...structuredClone(entry.form),
        chosen_by: 'model',
        ...(reason ? { reason } : {})
    };
}
