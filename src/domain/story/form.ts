/**
 * @module domain/story/form
 * The one place a story's shape is read from. Nothing else in the app holds an act count or a
 * sequence count: it asks `formOf(story)` and the helpers here. See `docs/STORY_FORMS.md`.
 */
import type { FormAct, FormSequence, FormSequenceRole, StoryForm } from '@/types';
import {
    DEFAULT_STORY_FORM,
    MAX_SEQUENCES_PER_BATCH,
    SHORT_FORM_SINGLE_PASS_MAX,
    STORY_FORM_LIMITS
} from '@/config/storyForms';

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

/**
 * The four stretches every form moves through, whatever its act count: setup, the rise to the
 * midpoint, the fall to the lowest point, and the close. The craft guides are written per phase.
 */
export type FormPhase = 'setup' | 'rising' | 'falling' | 'closing';

export const FORM_PHASES: readonly FormPhase[] = ['setup', 'rising', 'falling', 'closing'];

/**
 * The last sequence number of the setup, rising and falling phases. Roles decide where a phase
 * ends (the lock-in or else the inciting sequence, the midpoint, the lowest point); a form without a role falls back
 * to its act breaks, then to quarters. The closing phase always holds at least the last sequence.
 */
export function formPhaseEnds(form: StoryForm): [number, number, number] {
    const count = formSequenceCount(form);
    const firstAct = form.acts[0].sequences.length;
    const lastAct = form.acts[form.acts.length - 1].sequences.length;
    const several = form.acts.length > 1;
    const role = (name: FormSequenceRole) =>
        formSequences(form).find((seq) => seq.role === name)?.number;
    const clamp = (value: number, low: number) => Math.min(count - 1, Math.max(low, value));

    const setupEnd = clamp(
        role('lock_in') ?? role('inciting') ?? (several ? firstAct : Math.round(count / 4)),
        1
    );
    const fallingRaw =
        role('low_point') ?? (several ? count - lastAct : Math.round((count * 3) / 4));
    const risingEnd = clamp(role('midpoint') ?? Math.ceil((setupEnd + fallingRaw) / 2), setupEnd);
    const fallingEnd = clamp(fallingRaw, risingEnd);
    return [setupEnd, risingEnd, fallingEnd];
}

/** The first and last sequence number of each phase. An empty phase has `from > to`. */
export function formPhaseRanges(form: StoryForm): Record<FormPhase, { from: number; to: number }> {
    const [setupEnd, risingEnd, fallingEnd] = formPhaseEnds(form);
    return {
        setup: { from: 1, to: setupEnd },
        rising: { from: setupEnd + 1, to: risingEnd },
        falling: { from: risingEnd + 1, to: fallingEnd },
        closing: { from: fallingEnd + 1, to: formSequenceCount(form) }
    };
}

/** The phase a sequence sits in, by its 1-based number. */
export function formPhaseForSequence(form: StoryForm, seqNumber: number): FormPhase {
    const [setupEnd, risingEnd, fallingEnd] = formPhaseEnds(form);
    if (seqNumber <= setupEnd) return 'setup';
    if (seqNumber <= risingEnd) return 'rising';
    if (seqNumber <= fallingEnd) return 'falling';
    return 'closing';
}

/**
 * Which of the eight craft slots a sequence takes, 1 to 8. Each phase has two: one for the
 * sequences that build it and one for the sequence that ends it. For the default form the slot
 * is the sequence's own number.
 */
export function formCraftSlot(form: StoryForm, seqNumber: number): number {
    const phase = formPhaseForSequence(form, seqNumber);
    const { from, to } = formPhaseRanges(form)[phase];
    const ends = to > from ? seqNumber >= to : phase === 'closing';
    return FORM_PHASES.indexOf(phase) * 2 + (ends ? 2 : 1);
}

/**
 * Where a secret is revealed and where its two clues fall when a plan does not say: the reveal in
 * the `climax` sequence (else the one before last), the first clue in the `inciting` sequence
 * (else the second), the second clue just after the midpoint. Clues come before the reveal.
 */
export function formSecretDefaults(form: StoryForm): {
    revealAct: number;
    revealSequence: number;
    clueSequences: [number, number];
} {
    const count = formSequenceCount(form);
    const role = (name: FormSequenceRole) =>
        formSequences(form).find((seq) => seq.role === name)?.number;
    const revealSequence = role('climax') ?? Math.max(1, count - 1);
    const before = Math.max(1, revealSequence - 1);
    const [, risingEnd] = formPhaseEnds(form);
    return {
        revealAct: formActForSequence(form, revealSequence),
        revealSequence,
        clueSequences: [
            Math.min(before, role('inciting') ?? 2),
            Math.min(before, (role('midpoint') ?? risingEnd) + 1)
        ]
    };
}

/** A run of sequences planned in one call, by first and last number. */
export interface SequenceBatch {
    from: number;
    to: number;
    /** Parent act number when this batch belongs to a single act. */
    actNumber?: number;
    /** 1-based sub-act index when an act is split (e.g. Act 2A -> 1, Act 2B -> 2). */
    subActIndex?: number;
    /** Total sub-batches for this parent act when split (e.g. 2 for Act 2A / 2B). */
    subActCount?: number;
}

/**
 * Splits an act's sequences into contiguous chunks of at most `maxPerBatch`, preferring a clean
 * pivot right after an interior `midpoint` role whenever both sides hold at least 2 sequences
 * (avoiding 1-sequence orphan splits).
 */
export function splitActIntoSubBatches(
    act: FormAct,
    maxPerBatch = MAX_SEQUENCES_PER_BATCH
): SequenceBatch[] {
    const seqs = act.sequences;
    if (seqs.length === 0) return [];
    const cap = Math.max(1, Math.trunc(maxPerBatch));
    const sliceRange = (sub: FormSequence[]): Array<[number, number]> => {
        const k = sub.length;
        if (k <= cap) return [[sub[0].number, sub[k - 1].number]];
        const midIdx = sub.findIndex((s) => s.role === 'midpoint');
        if (midIdx >= 1 && k - (midIdx + 1) >= 2) {
            return [
                ...sliceRange(sub.slice(0, midIdx + 1)),
                ...sliceRange(sub.slice(midIdx + 1))
            ];
        }
        const parts = Math.ceil(k / cap);
        const base = Math.floor(k / parts);
        const rem = k % parts;
        const out: Array<[number, number]> = [];
        let cursor = 0;
        for (let i = 0; i < parts; i++) {
            const size = base + (i < rem ? 1 : 0);
            out.push([sub[cursor].number, sub[cursor + size - 1].number]);
            cursor += size;
        }
        return out;
    };
    const ranges = sliceRange(seqs);
    return ranges.map(([from, to], idx) => ({
        from,
        to,
        actNumber: act.number,
        ...(ranges.length > 1 ? { subActIndex: idx + 1, subActCount: ranges.length } : {})
    }));
}

/** Re-indexes `subActIndex` and `subActCount` per parent act after reveal-boundary splitting. */
export function reindexSubActBatches(batches: SequenceBatch[]): SequenceBatch[] {
    const counts = new Map<number, number>();
    for (const b of batches) {
        if (b.actNumber !== undefined) {
            counts.set(b.actNumber, (counts.get(b.actNumber) || 0) + 1);
        }
    }
    const seen = new Map<number, number>();
    return batches.map((b) => {
        if (b.actNumber === undefined) return b;
        const total = counts.get(b.actNumber) || 1;
        if (total <= 1) {
            return { from: b.from, to: b.to, actNumber: b.actNumber };
        }
        const idx = (seen.get(b.actNumber) || 0) + 1;
        seen.set(b.actNumber, idx);
        return {
            from: b.from,
            to: b.to,
            actNumber: b.actNumber,
            subActIndex: idx,
            subActCount: total
        };
    });
}

/** Human-readable label such as "Act 2A (Sequences 3–4)" or "Act 1 (Sequences 1–2)". */
export function formatSequenceBatchLabel(batch: SequenceBatch): string {
    const seqs =
        batch.from === batch.to ? `Sequence ${batch.from}` : `Sequences ${batch.from}–${batch.to}`;
    if (batch.actNumber === undefined) return seqs;
    const suffix =
        batch.subActCount && batch.subActCount > 1 && batch.subActIndex
            ? String.fromCharCode(64 + batch.subActIndex)
            : '';
    return `Act ${batch.actNumber}${suffix} (${seqs})`;
}

/**
 * How the sequence planner is called for a form: once for compact short forms (`<= 5` sequences),
 * else act-by-act with Midpoint-aware sub-act splits capped at `MAX_SEQUENCES_PER_BATCH` (3).
 */
export function formSequenceBatches(form: StoryForm): SequenceBatch[] {
    const count = formSequenceCount(form);
    if (count <= SHORT_FORM_SINGLE_PASS_MAX) return [{ from: 1, to: count }];
    return form.acts.flatMap((act) => splitActIntoSubBatches(act, MAX_SEQUENCES_PER_BATCH));
}

/** The batch a planning context is limited to (`sequence_batch`), or null for the whole form. */
export function sequenceBatchOf(context: StoryLike): SequenceBatch | null {
    const batch = (context as { sequence_batch?: Partial<SequenceBatch> } | null | undefined)
        ?.sequence_batch;
    const from = Number(batch?.from);
    const to = Number(batch?.to);
    if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from)) {
        return null;
    }
    const actNumber = Number(batch?.actNumber);
    const subActIndex = Number(batch?.subActIndex);
    const subActCount = Number(batch?.subActCount);
    return {
        from,
        to,
        ...(Number.isInteger(actNumber) && actNumber >= 1 ? { actNumber } : {}),
        ...(Number.isInteger(subActIndex) && subActIndex >= 1 ? { subActIndex } : {}),
        ...(Number.isInteger(subActCount) && subActCount >= 1 ? { subActCount } : {})
    };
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
