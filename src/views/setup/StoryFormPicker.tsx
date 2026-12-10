/**
 * @module views/setup/StoryFormPicker
 * The story form of a new story: a field that names the pick, and the dialog it opens, where
 * every form in the bank and every form the writer saved can be read act by act before one is
 * chosen, or the choice left to the outline.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, ReaderDialog, Trash2 } from '@/components';
import {
    DEFAULT_STORY_FORM_ID,
    STORY_FORM_BANK,
    STORY_FORM_TITLE,
    type StoryFormGroup
} from '@/config';
import { STORY_FORM_AUTO, STORY_FORM_AUTO_LABEL } from '@/domain/story';
import {
    deleteSavedStoryForm,
    listSavedStoryForms,
    restoreSavedStoryForm
} from '@/services/storage';
import type { StoryForm } from '@/types';

/** The writer's own forms come first, when there are any. */
export const SAVED_FORMS_GROUP = 'Saved' as const;
type Group = StoryFormGroup | typeof SAVED_FORMS_GROUP;
const GROUPS: Group[] = [SAVED_FORMS_GROUP, 'Classic', 'Genre', 'Short Forms'];

/** One row of the list: a form of the bank, or leaving the pick to the outline. */
interface Choice {
    id: string;
    name: string;
    form: StoryForm | null;
    group: Group | null;
}

const QUIET_BUTTON =
    'min-w-0 min-h-11 flex items-center gap-2 px-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer';

const choicesWith = (saved: StoryForm[]): Choice[] => [
    { id: STORY_FORM_AUTO, name: STORY_FORM_AUTO_LABEL, form: null, group: null },
    ...saved.map((form) => ({ id: form.id, name: form.name, form, group: SAVED_FORMS_GROUP })),
    ...STORY_FORM_BANK.map(({ group, form }) => ({ id: form.id, name: form.name, form, group }))
];

/** The choice a stored field value stands for; '' and anything unknown is the default form. */
const choiceOf = (choices: Choice[], value: string): Choice =>
    choices.find((choice) => choice.id === value) ??
    choices.find((choice) => choice.id === DEFAULT_STORY_FORM_ID)!;

export interface StoryFormFieldProps {
    /** The id of the picked form, `auto` to let the outline pick, or '' for the default form. */
    value: string;
    onChange: (formId: string) => void;
}

/** The field on the New Story page. */
export function StoryFormField({ value, onChange }: StoryFormFieldProps) {
    const [open, setOpen] = useState(false);
    // Read again when the dialog closes: a form may have been deleted in it.
    const picked = useMemo(
        () => choiceOf(choicesWith(listSavedStoryForms()), value),
        [value, open]
    );
    return (
        <>
            <button
                type="button"
                data-testid="story-form-trigger"
                aria-haspopup="dialog"
                onClick={() => setOpen(true)}
                className="w-full mb-4 bg-surface border border-edge-strong rounded-xl p-3.5 text-xs max-xl:text-base text-ink-700 text-left focus:border-gold outline-none cursor-pointer hover:bg-lift transition-colors shadow-2xs font-medium flex items-center justify-between gap-3"
            >
                <span className="min-w-0 truncate">
                    {STORY_FORM_TITLE}: {picked.name}
                </span>
                <ChevronRight size={15} className="shrink-0 text-ink-400" />
            </button>
            {open && (
                <StoryFormDialog
                    pickedId={picked.id}
                    onClose={() => setOpen(false)}
                    onPick={(id) => {
                        onChange(id === DEFAULT_STORY_FORM_ID ? '' : id);
                        setOpen(false);
                    }}
                />
            )}
        </>
    );
}

interface StoryFormDialogProps {
    pickedId: string;
    onClose: () => void;
    onPick: (formId: string) => void;
}

function StoryFormDialog({ pickedId, onClose, onPick }: StoryFormDialogProps) {
    const [shownId, setShownId] = useState(pickedId);
    const [saved, setSaved] = useState(listSavedStoryForms);
    // The forms deleted while the dialog is open and where each was, latest last, to put back.
    const [deleted, setDeleted] = useState<Array<{ form: StoryForm; at: number }>>([]);
    const CHOICES = useMemo(() => choicesWith(saved), [saved]);
    const shown = choiceOf(CHOICES, shownId);
    const groups = GROUPS.filter((group) => CHOICES.some((choice) => choice.group === group));
    const deleteShown = () => {
        const at = saved.findIndex((form) => form.id === shown.id);
        if (at < 0) return;
        deleteSavedStoryForm(shown.id);
        setDeleted((list) => [...list, { form: saved[at], at }]);
        setSaved(listSavedStoryForms());
        // Back to the writer's pick, unless that was the form that just went.
        setShownId(pickedId === shown.id ? DEFAULT_STORY_FORM_ID : pickedId);
    };
    const undoDelete = () => {
        const last = deleted[deleted.length - 1];
        if (!last) return;
        restoreSavedStoryForm(last.form, last.at);
        setSaved(listSavedStoryForms());
        setShownId(last.form.id);
        setDeleted((list) => list.slice(0, -1));
    };
    const listRef = useRef<HTMLElement | null>(null);
    const rowOf = (id: string) =>
        listRef.current?.querySelector<HTMLElement>(`[data-form="${id}"]`) ?? null;

    // The list is one tab stop. It opens on the picked form, in view and in focus.
    useEffect(() => {
        const row = rowOf(pickedId);
        row?.scrollIntoView?.({ block: 'nearest' });
        if (row?.offsetParent) row.focus();
    }, [pickedId]);

    const onListKey = (e: React.KeyboardEvent, id: string) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            onPick(id);
            return;
        }
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = CHOICES[CHOICES.findIndex((choice) => choice.id === id) + step]?.id;
        if (!next) return;
        setShownId(next);
        rowOf(next)?.focus();
    };

    const row = (choice: Choice) => {
        const on = choice.id === shown.id;
        return (
            <button
                key={choice.id}
                type="button"
                data-form={choice.id}
                aria-current={on ? 'true' : undefined}
                tabIndex={on ? 0 : -1}
                onClick={() => setShownId(choice.id)}
                onKeyDown={(e) => onListKey(e, choice.id)}
                className={`w-full min-h-11 px-3 py-1.5 rounded-xl border text-left text-sm flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    on
                        ? 'bg-gold-tint border-gold-edge text-gold-ink font-semibold'
                        : 'border-transparent text-ink-800 hover:bg-wash'
                }`}
            >
                <span className="min-w-0 break-words">{choice.name}</span>
                {choice.id === pickedId && (
                    <Check size={15} className="shrink-0" aria-label="Picked" />
                )}
            </button>
        );
    };
    const inGroup = (group: Group | null) => CHOICES.filter((choice) => choice.group === group);

    return (
        <ReaderDialog
            className="story-form-dialog"
            label={STORY_FORM_TITLE}
            noun="form"
            title={STORY_FORM_TITLE}
            onClose={onClose}
            bar={
                // A phone has no room for the list beside the form, so the list is a menu.
                <div className="md:hidden relative border-b border-edge px-4 py-3">
                    <select
                        aria-label={STORY_FORM_TITLE}
                        className="w-full bg-surface border border-edge-strong rounded-xl p-3 pr-10 text-sm font-semibold text-ink-900 focus:border-gold outline-none appearance-none"
                        value={shown.id}
                        onChange={(e) => setShownId(e.target.value)}
                    >
                        {inGroup(null).map((choice) => (
                            <option key={choice.id} value={choice.id}>
                                {choice.name}
                            </option>
                        ))}
                        {groups.map((group) => (
                            <optgroup key={group} label={group}>
                                {inGroup(group).map((choice) => (
                                    <option key={choice.id} value={choice.id}>
                                        {choice.name}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                    <ChevronDown
                        size={15}
                        className="absolute right-8 top-1/2 -mt-2 text-ink-400 pointer-events-none"
                    />
                </div>
            }
            footer={
                <footer className="flex items-center justify-between gap-3 border-t border-edge px-4 md:px-6 py-3">
                    <div className="flex items-center gap-1 min-w-0">
                        {shown.group === SAVED_FORMS_GROUP && (
                            <button
                                type="button"
                                data-testid="story-form-delete"
                                onClick={deleteShown}
                                className={`${QUIET_BUTTON} text-rose-700 hover:bg-rose-600/10`}
                            >
                                <Trash2 size={16} className="shrink-0" />
                                <span className="truncate">Delete Form</span>
                            </button>
                        )}
                        {deleted.length > 0 && (
                            <button
                                type="button"
                                data-testid="story-form-undelete"
                                onClick={undoDelete}
                                className={`${QUIET_BUTTON} text-ink-900 hover:bg-wash`}
                            >
                                <span className="truncate">Undo Delete</span>
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        data-testid="story-form-use"
                        onClick={() => onPick(shown.id)}
                        className="min-w-0 truncate min-h-11 bg-btn hover:bg-btn-hover text-btn-ink px-6 py-2.5 rounded-xl font-bold text-sm transition-colors cursor-pointer"
                    >
                        Use {shown.name}
                    </button>
                </footer>
            }
        >
            <nav
                ref={listRef}
                aria-label={STORY_FORM_TITLE}
                className="hidden md:block w-72 shrink-0 overflow-y-auto border-r border-edge p-3"
            >
                <div className="mb-3">{inGroup(null).map(row)}</div>
                {groups.map((group) => (
                    <div key={group} className="mb-3 last:mb-0">
                        <h3 className="px-3 py-1.5 text-xs font-bold text-ink-500 uppercase tracking-wider font-mono">
                            {group}
                        </h3>
                        {inGroup(group).map(row)}
                    </div>
                ))}
            </nav>
            <div className="flex-1 min-w-0 overflow-y-auto px-4 md:px-8 py-5 md:py-6 text-left">
                <h3 className="hidden md:block font-serif font-bold text-2xl text-ink-900 tracking-tight break-words">
                    {shown.name}
                </h3>
                {(!shown.form || shown.form.description) && (
                    <p className="md:mt-1.5 text-sm text-ink-600 leading-relaxed text-pretty max-w-prose">
                        {shown.form
                            ? shown.form.description
                            : 'Picks the form from this list that best fits your concept and story arc, before the acts are planned.'}
                    </p>
                )}
                {shown.form && (
                    // With no description above it on a phone, the first act starts at the top.
                    <div className={shown.form.description ? '' : 'max-md:-mt-6'}>
                        <StoryFormActs form={shown.form} />
                    </div>
                )}
            </div>
        </ReaderDialog>
    );
}

/** The acts of a form and the beats in them, in reading order. */
function StoryFormActs({ form }: { form: StoryForm }) {
    return (
        <>
            {form.acts.map((act) => (
                <section key={act.number} className="mt-6">
                    <h4 className="text-xs font-bold text-ink-500 uppercase tracking-wider font-mono mb-2 break-words">
                        {act.label || act.title}
                    </h4>
                    <ol className="rounded-xl border border-edge divide-y divide-edge bg-surface">
                        {act.sequences.map((seq) => (
                            <li key={seq.number} className="flex gap-3 px-3.5 py-2.5">
                                <span className="w-5 shrink-0 text-right font-mono text-xs text-ink-500 leading-5">
                                    {seq.number}
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-sm font-semibold text-ink-900 leading-5 break-words">
                                        {seq.title}
                                    </span>
                                    <span className="block text-xs text-ink-600 leading-snug mt-0.5 text-pretty">
                                        {seq.summary ||
                                            seq.guidance ||
                                            // A beat the writer described; the bank repeats the title here.
                                            (seq.function !== seq.title ? seq.function : '')}
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ol>
                </section>
            ))}
        </>
    );
}
