/**
 * @module components/plan/PlanList
 * One part of a plan that holds several entries, such as setups or relationships. Each entry has
 * one pencil, which opens a form; the button after the last one adds another.
 */

import type { ReactNode } from 'react';
import type { PlanEntry } from '@/domain/story';
import { Plus } from '@/components/icons';
import { EditButton } from '../common/EditButton';
import { PLAN_TEXT, PLAN_TOUCH } from './PlanField';

export interface PlanListProps {
    label: string;
    /** One entry, as its form is titled. */
    noun: string;
    entries: PlanEntry[];
    onEdit: (index: number) => void;
    /** Left out when the story has nothing to add. */
    onAdd?: () => void;
}

export function PlanList({ label, noun, entries, onEdit, onAdd }: PlanListProps) {
    return (
        <div className="min-w-0 md:col-span-2">
            <h4 className="mb-1 break-words text-xs font-semibold text-ink-500">{label}</h4>
            <PlanEntries noun={noun} entries={entries} onEdit={onEdit} />
            {onAdd && (
                <button
                    type="button"
                    onClick={onAdd}
                    className="mt-1 -ml-1 px-1 min-h-11 lg:min-h-8 rounded-md text-xs font-semibold text-ink-600 hover:text-ink-900 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                    <Plus size={12} aria-hidden="true" className="shrink-0 text-ink-500" />
                    Add {noun}
                </button>
            )}
        </div>
    );
}

export interface PlanEntriesProps extends Pick<PlanListProps, 'noun' | 'entries'> {
    /** Left out for entries that are only read. */
    onEdit?: PlanListProps['onEdit'];
    /** What stands under an entry, such as its picture. */
    below?: (index: number) => ReactNode;
}

export function PlanEntries({ noun, entries, onEdit, below }: PlanEntriesProps) {
    return (
        <ul className="divide-y divide-edge-soft">
            {entries.map((entry, index) => (
                <li key={index} className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                        {entry.heading && (
                            <p className="text-sm font-semibold text-ink-900 break-words">{entry.heading}</p>
                        )}
                        {entry.text && <p className={PLAN_TEXT}>{entry.text}</p>}
                        {entry.notes.map((note) => (
                            <p
                                key={note.label}
                                className="mt-0.5 text-xs text-ink-600 leading-relaxed break-words"
                            >
                                <span className="text-ink-500">{note.label}:</span> {note.text}
                            </p>
                        ))}
                        {below?.(index)}
                    </div>
                    {onEdit && (
                        <EditButton
                            title={noun}
                            about={entry.heading || entry.text}
                            onSave={() => onEdit(index)}
                            className={PLAN_TOUCH}
                        />
                    )}
                </li>
            ))}
        </ul>
    );
}
