/**
 * @module hooks/useOutlineEditing
 * Changes to the acts and sequences of the outline, for the Outline and Scenes pages.
 */

import { useMemo } from 'react';
import {
    actChange,
    actFields,
    planNamesOf,
    sequenceChange,
    sequenceFields,
    type PlanFormField,
    type PlanNames,
    type PlannedAct,
    type PlannedSequence
} from '@/domain/story';

interface OutlineStory {
    acts?: Array<PlannedAct>;
    sequences?: Array<PlannedSequence>;
    [key: string]: unknown;
}

export interface OutlineForm {
    title: string;
    submitLabel?: string;
    removeLabel?: string;
    onRemove?: () => void;
    fields: PlanFormField[];
    onSubmit: (values: Record<string, string>) => void;
}

export interface OutlineEditing {
    /** What threads, secrets and people are called. */
    names: PlanNames;
    changeAct: (index: number, change: (act: PlannedAct) => PlannedAct) => void;
    changeSequence: (index: number, change: (sequence: PlannedSequence) => PlannedSequence) => void;
    /** Opens the form with the act's title and text. */
    editAct: (index: number) => void;
    /** Opens the form with the sequence's title, question and text. */
    editSequence: (index: number) => void;
}

export function useOutlineEditing<TStory extends OutlineStory>({
    story,
    setStory,
    openForm,
    shownActs
}: {
    story: TStory;
    setStory: (change: (story: TStory) => TStory) => void;
    openForm: (form: OutlineForm) => unknown;
    /** The acts on screen, which an older story without acts does not store. */
    shownActs: Array<PlannedAct>;
}): OutlineEditing {
    const { threads, secret_vault, cast } = story;
    const names = useMemo(() => planNamesOf({ threads, secret_vault, cast }), [threads, secret_vault, cast]);

    const changed = <T extends object>(items: T[], index: number, change: (item: T) => Partial<T>): T[] =>
        items.map((item, i) => (i === index ? { ...item, ...change(item) } : item));

    const changeAct: OutlineEditing['changeAct'] = (index, change) =>
        setStory((prev) => ({
            ...prev,
            acts: changed(prev.acts?.length ? prev.acts : shownActs, index, change)
        }));
    const changeSequence: OutlineEditing['changeSequence'] = (index, change) =>
        setStory((prev) => ({ ...prev, sequences: changed(prev.sequences || [], index, change) }));

    const editAct = (index: number): void => {
        const act = shownActs[index];
        if (!act) return;
        openForm({
            title: `Edit act ${act.number || index + 1}`,
            fields: actFields(act, names),
            onSubmit: (values) => changeAct(index, () => actChange(values))
        });
    };

    const editSequence = (index: number): void => {
        const sequence = story.sequences?.[index];
        if (!sequence) return;
        openForm({
            title: `Edit sequence ${sequence.number || index + 1}`,
            fields: sequenceFields(sequence, names),
            onSubmit: (values) => changeSequence(index, () => sequenceChange(values))
        });
    };

    return { names, changeAct, changeSequence, editAct, editSequence };
}
