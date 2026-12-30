/**
 * @module components/plan/PlanParts
 * The parts a plan has, each with its pencil, and a button for every one it does not have yet.
 * What the parts are comes from the domain: `ACT_PLAN`, `SEQUENCE_PLAN`, `SCENE_PLAN`.
 */

import { Plus } from '@/components/icons';
import {
    isPlanned,
    withThreadNames,
    type PlanFormField,
    type PlanListPart,
    type PlanNames,
    type PlanPart
} from '@/domain/story';
import { PLAN_GRID, PlanField, type OpenTextEditor } from './PlanField';
import { PlanList } from './PlanList';

/** Asks before something is deleted. */
export type AskFirst = (question: {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm?: () => void;
}) => unknown;

/** Opens the small form dialog. */
export type OpenPlanForm = (form: {
    title: string;
    submitLabel?: string;
    removeLabel?: string;
    onRemove?: () => void;
    fields: PlanFormField[];
    onSubmit: (values: Record<string, string>) => void;
}) => unknown;

/** Whose plan it is and how it is changed. */
export interface PlanEditing<P> {
    plan: P;
    /** For the titles of the editors: "Act 1", "Scene 2.3". */
    about: string;
    names: PlanNames;
    /** Is handed the stored plan, which may have changed since a form was opened. */
    onChange: (change: (plan: P) => Partial<P>) => void;
    openEditModal: OpenTextEditor;
    openForm: OpenPlanForm;
    askFirst: AskFirst;
    /** One column, where the plan stands beside something else. */
    isNarrow?: boolean;
}

export interface PlanPartsProps<P> extends PlanEditing<P> {
    parts: ReadonlyArray<PlanPart<P>>;
}

type WrittenPart<P> = Exclude<PlanPart<P>, PlanListPart<P>>;

const trimmed = (values: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(values).map(([key, value]) => [key, (value || '').trim()]));

export function PlanParts<P>(props: PlanPartsProps<P>) {
    const { parts, plan, about, names, onChange, openEditModal, openForm, askFirst } = props;
    const has = (part: PlanPart<P>) => isPlanned(part, plan, names);
    const isDrawn = (part: PlanPart<P>) => has(part) || (part.kind === 'text' && Boolean(part.isKept));

    const askToDelete = (part: PlanListPart<P>, index: number) => {
        const entry = part.read(plan, names)?.[index];
        askFirst({
            title: `Delete this ${part.noun}?`,
            message: `“${entry?.heading || entry?.text || ''}” goes from the plan of ${about}.`,
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: () => onChange((latest) => part.remove(latest, index))
        });
    };
    const openEntry = (part: PlanListPart<P>, index?: number) =>
        openForm({
            title: `${index === undefined ? 'Add' : 'Edit'} ${part.noun}`,
            submitLabel: index === undefined ? 'Add' : 'Save',
            fields: part.fields(plan, names, index),
            onSubmit: (values) => onChange((latest) => part.change(latest, trimmed(values), index)),
            ...(index === undefined
                ? {}
                : { removeLabel: 'Delete', onRemove: () => askToDelete(part, index) })
        });

    const textOf = (part: WrittenPart<P>) => withThreadNames(part.read(plan) || '', names.threads);
    const draftOf = (part: WrittenPart<P>) => (part.kind === 'text' && part.draft?.(plan)) || textOf(part);
    const saveOf = (part: WrittenPart<P>) => (value: string) =>
        onChange((latest) => part.change(latest, value.trim()));
    /** The text editor, or a form with one menu for a part that is a choice. */
    const editorOf = (part: WrittenPart<P>): OpenTextEditor => {
        if (part.kind === 'text') return openEditModal;
        const field = part.field(plan);
        return (title, _, save) =>
            openForm({
                title,
                submitLabel: 'Save',
                fields: [field],
                onSubmit: (values) => save(values[field.key] || '')
            });
    };
    const add = (part: PlanPart<P>) =>
        part.kind === 'list' ? openEntry(part) : editorOf(part)(`${about}: ${part.label}`, '', saveOf(part));

    /** A thread cannot be added to a story without threads. */
    const canAdd = (part: PlanPart<P>) => part.kind !== 'list' || !part.needs || names[part.needs].length > 0;
    const missing = parts.filter((part) => !isDrawn(part) && canAdd(part));
    return (
        <div className={props.isNarrow ? 'space-y-5' : PLAN_GRID}>
            {parts
                .filter(isDrawn)
                .map((part) =>
                    part.kind === 'list' ? (
                        <PlanList
                            key={part.label}
                            label={part.label}
                            noun={part.noun}
                            entries={part.read(plan, names) || []}
                            onEdit={(index) => openEntry(part, index)}
                            onAdd={canAdd(part) ? () => openEntry(part) : undefined}
                        />
                    ) : (
                        <PlanField
                            key={part.label}
                            label={part.label}
                            about={about}
                            text={textOf(part)}
                            draft={draftOf(part)}
                            isWide={part.kind === 'text' && part.isWide}
                            isKept
                            openEditModal={editorOf(part)}
                            onSave={saveOf(part)}
                        />
                    )
                )}
            {missing.length > 0 && (
                <div className="md:col-span-2 flex flex-wrap gap-2">
                    {missing.map((part) => (
                        <button
                            key={part.label}
                            type="button"
                            aria-label={`Add ${part.label}`}
                            onClick={() => add(part)}
                            className="min-h-11 lg:min-h-8 px-3 rounded-full border border-edge-strong bg-surface hover:bg-lift text-xs font-semibold text-ink-700 inline-flex items-center gap-1.5 text-left cursor-pointer transition-colors"
                        >
                            <Plus size={12} aria-hidden="true" className="shrink-0 text-ink-500" />
                            {part.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
