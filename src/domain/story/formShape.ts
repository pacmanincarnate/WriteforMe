/**
 * @module domain/story/formShape
 * Changing the shape of one story's form by hand: add a sequence, take one away, and give a
 * beat its name and purpose. A changed form is `custom`. The shape can only change while
 * nothing has been planned or written from it, because scenes, prose and memory are all kept
 * by sequence position. See `docs/STORY_BOARD.md`.
 */
import { STORY_FORM_LIMITS } from '@/config';
import type { FormSequence, StoryForm } from '@/types';
import { formSequenceCount, formSequences, normalizeStoryForm } from './form';
import { editableStoryForm, withStoryForm } from './formEdit';

export const CUSTOM_STORY_FORM_ID = 'custom';
/** What a form is called once its shape was changed by hand, until it is saved under a name. */
export const CUSTOM_STORY_FORM_NAME = 'Custom Form';
export const NEW_BEAT_TITLE = 'New Sequence';
/** The longest name and purpose kept for a beat. */
export const BEAT_TITLE_MAX_CHARS = 60;
export const BEAT_FUNCTION_MAX_CHARS = 300;

type Rec = Record<string, unknown>;

const custom = (form: StoryForm): StoryForm =>
    normalizeStoryForm({
        ...form,
        id: CUSTOM_STORY_FORM_ID,
        name: CUSTOM_STORY_FORM_NAME,
        chosen_by: 'writer'
    });

/** True while the story has no planned act or sequence and no prose: its shape is still free. */
export function canReshapeForm(story: object | null | undefined): boolean {
    const s = (story || {}) as Rec;
    const planned = Array.isArray(s.sequences)
        ? s.sequences.some((seq) => String((seq as Rec | null)?.description || '').trim())
        : false;
    const written = Object.values((s.prose || {}) as Rec).some((entry) =>
        typeof entry === 'string'
            ? entry.trim()
            : Boolean((entry as Rec | null)?.final || (entry as Rec | null)?.draft)
    );
    const acts = Array.isArray(s.acts)
        ? s.acts.some((act) => String((act as Rec | null)?.description || '').trim())
        : false;
    return !planned && !acts && !written;
}

export const canAddFormSequence = (form: StoryForm): boolean =>
    formSequenceCount(form) < STORY_FORM_LIMITS.maxSequences;
export const canRemoveFormSequence = (form: StoryForm): boolean =>
    formSequenceCount(form) > STORY_FORM_LIMITS.minSequences;

/** The form with a new, unnamed beat after sequence `afterNumber`, in the same act. */
export function addFormSequence(form: StoryForm, afterNumber: number): StoryForm {
    if (!canAddFormSequence(form)) return form;
    const fresh: FormSequence = {
        number: 0,
        title: NEW_BEAT_TITLE,
        function: '',
        // An average share: the normaliser scales every share so they add up to 1 again.
        weight: 1 / formSequenceCount(form)
    };
    let added = false;
    const acts = form.acts.map((act) => {
        const at = act.sequences.findIndex((seq) => seq.number === afterNumber);
        if (at < 0) return act;
        added = true;
        const sequences = [...act.sequences];
        sequences.splice(at + 1, 0, fresh);
        return { ...act, sequences };
    });
    return added ? custom({ ...form, acts }) : form;
}

/** The form without sequence `number`. An act left with no sequence goes with it. */
export function removeFormSequence(form: StoryForm, number: number): StoryForm {
    if (!canRemoveFormSequence(form)) return form;
    if (!formSequences(form).some((seq) => seq.number === number)) return form;
    const acts = form.acts
        .map((act) => ({
            ...act,
            sequences: act.sequences.filter((seq) => seq.number !== number)
        }))
        .filter((act) => act.sequences.length > 0);
    return custom({ ...form, acts });
}

/** The form with a beat renamed, given a purpose, or both. */
export function editFormBeat(
    form: StoryForm,
    number: number,
    change: { title?: string; function?: string }
): StoryForm {
    const clean = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max);
    let changed = false;
    const acts = form.acts.map((act) => ({
        ...act,
        sequences: act.sequences.map((seq) => {
            if (seq.number !== number) return seq;
            const next = { ...seq };
            if (change.title !== undefined) {
                next.title = clean(change.title, BEAT_TITLE_MAX_CHARS) || seq.title;
            }
            if (change.function !== undefined) {
                next.function = clean(change.function, BEAT_FUNCTION_MAX_CHARS);
                // The bank's own lines described the old purpose.
                delete next.summary;
                delete next.guidance;
            }
            changed = changed || next.title !== seq.title || next.function !== seq.function;
            return next;
        })
    }));
    return changed ? custom({ ...form, acts }) : form;
}

/**
 * The story's scenes and beats moved along after its form gained a sequence at 0-based
 * `insertedAt`, or lost the one at `removedAt`. Scenes of a removed sequence go with it.
 */
export function shiftStoryForShape<T extends object>(
    story: T,
    change: { insertedAt: number } | { removedAt: number }
): T {
    const s = story as Rec;
    const move = (seqIdx: number): number | null => {
        if ('insertedAt' in change) return seqIdx >= change.insertedAt ? seqIdx + 1 : seqIdx;
        if (seqIdx === change.removedAt) return null;
        return seqIdx > change.removedAt ? seqIdx - 1 : seqIdx;
    };
    const rekey = (map: unknown, sceneKeys: boolean): Rec | undefined => {
        if (!map || typeof map !== 'object') return undefined;
        const next: Rec = {};
        for (const [key, value] of Object.entries(map as Rec)) {
            const [head, ...rest] = key.split('-');
            const to = move(Number(head));
            if (!Number.isInteger(Number(head))) next[key] = value;
            else if (to !== null) next[sceneKeys ? [to, ...rest].join('-') : String(to)] = value;
        }
        return next;
    };
    const scenes = rekey(s.scenes, false);
    const beats = rekey(s.beats, true);
    if (scenes) {
        // A scene carries its own number: "3.2" follows its sequence.
        for (const [key, list] of Object.entries(scenes)) {
            if (!Array.isArray(list)) continue;
            scenes[key] = list.map((scene, idx) =>
                scene && typeof scene === 'object'
                    ? {
                          ...scene,
                          id: `${Number(key) + 1}.${idx + 1}`,
                          number: `${Number(key) + 1}.${idx + 1}`
                      }
                    : scene
            );
        }
    }
    return {
        ...story,
        ...(scenes ? { scenes } : {}),
        ...(beats ? { beats } : {}),
        ...('bookends' in s && s.bookends ? { bookends: null } : {})
    };
}

/** How many scenes sequence `number` of the story holds: they go with it when it is removed. */
export function scenesInSequence(story: object | null | undefined, number: number): number {
    const list = ((story as Rec | null)?.scenes as Rec | undefined)?.[String(number - 1)];
    return Array.isArray(list) ? list.length : 0;
}

/** The story with a new sequence after `afterNumber`; later scenes move along. */
export function addStorySequence<T extends object>(story: T, afterNumber: number): T {
    const form = editableStoryForm(story);
    const next = addFormSequence(form, afterNumber);
    if (next === form || !canReshapeForm(story)) return story;
    return withStoryForm(shiftStoryForShape(story, { insertedAt: afterNumber }), next);
}

/** The story without sequence `number` and the scenes it held. */
export function removeStorySequence<T extends object>(story: T, number: number): T {
    const form = editableStoryForm(story);
    const next = removeFormSequence(form, number);
    if (next === form || !canReshapeForm(story)) return story;
    return withStoryForm(shiftStoryForShape(story, { removedAt: number - 1 }), next);
}

/** The story with one beat of its form renamed or given a purpose. */
export function editStoryBeat<T extends object>(
    story: T,
    number: number,
    change: { title?: string; function?: string }
): T {
    const form = editableStoryForm(story);
    const next = editFormBeat(form, number, change);
    return next === form || !canReshapeForm(story) ? story : withStoryForm(story, next);
}
