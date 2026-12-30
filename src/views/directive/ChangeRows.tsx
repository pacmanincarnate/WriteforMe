/**
 * @module views/directive/ChangeRows
 * What a change alters, in full: each field with its old and its new words.
 */

import type React from 'react';
import { plainWords, Redline } from '@/components';
import type { DirectiveChangeRow } from '@/domain/story';
import { MoreFields } from './MoreFields';

export function ChangeRow({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-0.5">
            <dt className="text-xs text-ink-600 sm:pt-[0.3rem]">{label}</dt>
            <dd className="min-w-0 break-words space-y-2 font-serif text-[0.9375rem] leading-relaxed text-ink-900">
                {children}
            </dd>
        </div>
    );
}

/** How much of something new is read at once. A single row past it is not worth a press. */
const NEW_ROWS = 5;

export interface ChangeRowsProps {
    rows: DirectiveChangeRow[];
    /** Everything in it is new, so marking every word as added would say nothing. */
    isNew?: boolean;
    /** Rows that say what else comes of the change. */
    children?: React.ReactNode;
}

export function ChangeRows({ rows, isNew = false, children }: ChangeRowsProps) {
    const show = (row: DirectiveChangeRow) => (
        <ChangeRow key={row.id} label={row.field.label}>
            {row.field.isAsk || (isNew && !row.before) ? (
                <p className="whitespace-pre-wrap">{plainWords(row.after)}</p>
            ) : (
                <Redline before={row.before} after={row.after} />
            )}
        </ChangeRow>
    );
    const shown = isNew && rows.length > NEW_ROWS + 1 ? NEW_ROWS : rows.length;
    return (
        <>
            <dl className="space-y-3">
                {rows.slice(0, shown).map(show)}
                {children}
            </dl>
            {shown < rows.length && (
                <MoreFields>
                    <dl className="space-y-3">{rows.slice(shown).map(show)}</dl>
                </MoreFields>
            )}
        </>
    );
}
