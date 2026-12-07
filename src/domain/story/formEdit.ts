/**
 * @module domain/story/formEdit
 * Changes a writer makes to the form of one story: fixing a beat in their own words, and
 * locking a planned sequence so a re-plan leaves it alone. Every function returns a new form;
 * `withStoryForm` puts it on the story. See `docs/STORY_FORMS.md`.
 */
import type { FormSequence, StoryForm } from '@/types';
import { formOf, formSequences, normalizeStoryForm } from './form';

/** The longest fixed point kept. It is a beat, not a scene. */
export const PINNED_BEAT_MAX_CHARS = 600;

function mapSequence(
    form: StoryForm,
    seqNumber: number,
    change: (seq: FormSequence) => FormSequence
): StoryForm {
    return {
        ...form,
        acts: form.acts.map((act) => ({
            ...act,
            sequences: act.sequences.map((seq) => (seq.number === seqNumber ? change(seq) : seq))
        }))
    };
}

/** The form with a beat fixed in the writer's words. Empty text takes the fixed point away. */
export function pinFormBeat(form: StoryForm, seqNumber: number, text: string): StoryForm {
    const pinned = String(text || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, PINNED_BEAT_MAX_CHARS);
    return mapSequence(form, seqNumber, (seq) => {
        const next = { ...seq };
        if (pinned) next.pinned = pinned;
        else delete next.pinned;
        return next;
    });
}

/** The form with a sequence locked against re-planning, or unlocked. */
export function lockFormSequence(form: StoryForm, seqNumber: number, locked: boolean): StoryForm {
    return mapSequence(form, seqNumber, (seq) => {
        const next = { ...seq };
        if (locked) next.locked = true;
        else delete next.locked;
        return next;
    });
}

/** The sequences the writer fixed, in reading order. */
export function formPinnedBeats(form: StoryForm): FormSequence[] {
    return formSequences(form).filter((seq) => Boolean(seq.pinned));
}

/** The numbers of the locked sequences, in reading order. */
export function formLockedSequences(form: StoryForm): number[] {
    return formSequences(form)
        .filter((seq) => seq.locked)
        .map((seq) => seq.number);
}

/** The story's form as a copy that is safe to change, the default form included. */
export function editableStoryForm(story: object | null | undefined): StoryForm {
    return structuredClone(formOf(story));
}

/** The story carrying the form. A story on the default form gets its own copy the first time. */
export function withStoryForm<T extends object>(story: T, form: StoryForm): T & { form: StoryForm } {
    return { ...story, form: normalizeStoryForm(form) };
}

/**
 * The locked sequences of a story that hold a plan worth keeping, by number. A locked sequence
 * that was never planned has nothing to keep and is planned like any other.
 */
export function lockedSequencePlans<T extends { number?: unknown; description?: unknown }>(
    story: { sequences?: unknown } | null | undefined,
    form: StoryForm
): Map<number, T> {
    const locked = new Set(formLockedSequences(form));
    const kept = new Map<number, T>();
    const sequences = Array.isArray(story?.sequences) ? (story.sequences as T[]) : [];
    for (const seq of sequences) {
        const number = Number(seq?.number);
        if (locked.has(number) && String(seq.description || '').trim()) kept.set(number, seq);
    }
    return kept;
}
