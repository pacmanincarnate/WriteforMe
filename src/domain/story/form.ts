/**
 * @module domain/story/form
 * The one place a story's shape is read from. Nothing else in the app holds an act count or a
 * sequence count: it asks `formOf(story)` and the helpers here. See `docs/STORY_FORMS.md`.
 */
import type { FormAct, FormSequence, FormSequenceRole, StoryForm } from '@/types';
import { DEFAULT_STORY_FORM, STORY_FORM_LIMITS } from '@/config/storyForms';

/** Anything that may carry a form. Views keep their own narrow story types, so this stays loose. */
type StoryLike = object | null | undefined;

function isFormSequence(value: unknown): value is FormSequence {
    const seq = value as FormSequence | null;
    return (
        !!seq &&
        typeof seq === 'object' &&
        typeof seq.title === 'string' &&
        typeof seq.function === 'string'
    );
}

function isFormAct(value: unknown): value is FormAct {
    const act = value as FormAct | null;
    return (
        !!act &&
        typeof act === 'object' &&
        Array.isArray(act.sequences) &&
        act.sequences.length > 0 &&
        act.sequences.every(isFormSequence)
    );
}

/** True when a value has the shape of a form and is inside the limits. */
export function isStoryForm(value: unknown): value is StoryForm {
    const form = value as StoryForm | null;
    if (!form || typeof form !== 'object' || !Array.isArray(form.acts)) return false;
    if (form.acts.length < 1 || form.acts.length > STORY_FORM_LIMITS.maxActs) return false;
    if (!form.acts.every(isFormAct)) return false;
    const count = form.acts.reduce((sum, act) => sum + act.sequences.length, 0);
    return count >= STORY_FORM_LIMITS.minSequences && count <= STORY_FORM_LIMITS.maxSequences;
}

/**
 * A copy of a form with acts and sequences renumbered in reading order and the length shares
 * scaled to add up to 1. A sequence with no usable share gets an even one.
 */
export function normalizeStoryForm(form: StoryForm): StoryForm {
    const total = form.acts.reduce((sum, act) => sum + act.sequences.length, 0);
    const even = 1 / total;
    const raw = form.acts.flatMap((act) =>
        act.sequences.map((seq) =>
            Number.isFinite(seq.weight) && seq.weight > 0 ? seq.weight : even
        )
    );
    const sum = raw.reduce((a, b) => a + b, 0) || 1;
    let number = 0;
    return {
        ...form,
        version: 1,
        acts: form.acts.map((act, actIdx) => ({
            ...act,
            number: actIdx + 1,
            title: act.title || `Act ${actIdx + 1}`,
            function: act.function || '',
            sequences: act.sequences.map((seq) => {
                const weight = raw[number] / sum;
                number += 1;
                return { ...seq, number, weight };
            })
        }))
    };
}

/** The story's form, or the default form when it has none or holds one that cannot be used. */
export function formOf(story: StoryLike): StoryForm {
    const form = (story as { form?: unknown } | null | undefined)?.form;
    return isStoryForm(form) ? normalizeStoryForm(form) : DEFAULT_STORY_FORM;
}

/** Every sequence of a form, in reading order. */
export function formSequences(form: StoryForm): FormSequence[] {
    return form.acts.flatMap((act) => act.sequences);
}

export function formSequenceCount(form: StoryForm): number {
    return form.acts.reduce((sum, act) => sum + act.sequences.length, 0);
}

export function formActCount(form: StoryForm): number {
    return form.acts.length;
}

/** How many sequences each act holds, in act order: `[2, 4, 2]` for the default form. */
export function formActSplit(form: StoryForm): number[] {
    return form.acts.map((act) => act.sequences.length);
}

/** The form's sequence with this 1-based number, if it has one. */
export function formSequence(form: StoryForm, seqNumber: number): FormSequence | null {
    return formSequences(form)[seqNumber - 1] || null;
}

/**
 * The act a sequence belongs to, by its 1-based number. A number past the end of the form
 * belongs to the last act.
 */
export function formActForSequence(form: StoryForm, seqNumber: number): number {
    for (const act of form.acts) {
        if (act.sequences.some((seq) => seq.number === seqNumber)) return act.number;
    }
    return form.acts[form.acts.length - 1].number;
}

/** The 1-based number of the sequence with this role, or null when the form has none. */
export function formSequenceWithRole(form: StoryForm, role: FormSequenceRole): number | null {
    if (role === 'resolution') return formSequenceCount(form);
    const found = formSequences(form).find((seq) => seq.role === role);
    return found ? found.number : null;
}

/** True when the sequence sits in the form's last act. */
export function isFinalActSequence(form: StoryForm, seqNumber: number): boolean {
    return formActForSequence(form, seqNumber) === form.acts[form.acts.length - 1].number;
}

/** Each sequence's share of the story's length, in reading order. */
export function formSequenceWeights(form: StoryForm): number[] {
    return formSequences(form).map((seq) => seq.weight);
}

/** The shape in words, such as "4 acts and 12 sequences", for labels and messages. */
export function formShapeLabel(form: StoryForm): string {
    const acts = formActCount(form);
    const seqs = formSequenceCount(form);
    return `${acts} ${acts === 1 ? 'act' : 'acts'} and ${seqs} ${seqs === 1 ? 'sequence' : 'sequences'}`;
}

/** How many sequences the story has by its form. */
export function storySequenceCount(story: StoryLike): number {
    return formSequenceCount(formOf(story));
}

/** How many acts the story has by its form. */
export function storyActCount(story: StoryLike): number {
    return formActCount(formOf(story));
}
