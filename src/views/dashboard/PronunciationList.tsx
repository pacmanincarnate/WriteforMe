/**
 * @module views/dashboard/PronunciationList
 * A story's pronunciation list: a term as written, and what the voices say in its place.
 * There is always one blank row at the end; typing in it adds an entry.
 */

import React from 'react';
import { FoldedSection } from '@/components';
import { ArrowRight, X } from '@/components/icons';
import { pronunciationRows, pronunciationSummary, type Pronunciation } from '@/domain/audio';

export interface PronunciationListProps {
    list: unknown;
    onChange: (next: Pronunciation[]) => void;
}

const FIELD =
    'w-full min-w-0 bg-inset border border-edge-strong rounded-xl px-3 py-2 max-sm:min-h-11 text-base sm:text-sm text-ink-900 placeholder:text-ink-400 outline-none focus:border-gold transition-colors';

const isBlank = (row: Pronunciation): boolean => !row.term.trim() && !row.spoken.trim();

export const PronunciationList: React.FC<PronunciationListProps> = ({ list, onChange }) => {
    const stored = pronunciationRows(list);
    const rows = [...stored, { term: '', spoken: '' }];

    const edit = (index: number, change: Partial<Pronunciation>) => {
        const next = rows.map((row, i) => (i === index ? { ...row, ...change } : row));
        onChange(next.slice(0, isBlank(next[next.length - 1]) ? -1 : undefined));
    };
    const remove = (index: number) => onChange(stored.filter((_, i) => i !== index));
    /** A row emptied by hand goes once the writer leaves it, never while they are in it. */
    const dropIfEmptied = (index: number, event: React.FocusEvent<HTMLLIElement>) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (index < stored.length && isBlank(stored[index])) remove(index);
    };

    return (
        <ul className="space-y-3 sm:space-y-2">
            {rows.map((row, index) => {
                const isNew = index === stored.length;
                const name = row.term.trim() || `row ${index + 1}`;
                return (
                    <li
                        key={index}
                        onBlur={(event) => dropIfEmptied(index, event)}
                        className="grid grid-cols-[minmax(0,1fr)_2.75rem] sm:grid-cols-[minmax(0,5fr)_auto_minmax(0,6fr)_2.75rem] items-center gap-x-2"
                    >
                        <input
                            aria-label={isNew ? 'Written' : `Written, ${name}`}
                            className={`${FIELD} max-sm:col-start-1 max-sm:rounded-b-none`}
                            value={row.term}
                            placeholder={stored.length ? undefined : '602'}
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            onChange={(event) => edit(index, { term: event.target.value })}
                        />
                        <ArrowRight size={14} aria-hidden="true" className="hidden sm:block text-ink-400" />
                        <input
                            aria-label={isNew ? 'Spoken' : `Spoken, ${name}`}
                            className={`${FIELD} max-sm:col-start-1 max-sm:rounded-t-none max-sm:-mt-px`}
                            value={row.spoken}
                            placeholder={stored.length ? undefined : 'six-oh-two'}
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            onChange={(event) => edit(index, { spoken: event.target.value })}
                        />
                        {isNew ? (
                            <span className="max-sm:hidden" />
                        ) : (
                            <button
                                type="button"
                                aria-label={`Remove ${name}`}
                                onClick={() => remove(index)}
                                className="max-sm:row-span-2 max-sm:col-start-2 max-sm:row-start-1 -mr-3 sm:-mr-2 h-11 w-11 grid place-items-center rounded-xl text-ink-400 hover:text-ink-900 hover:bg-inset outline-none focus-visible:ring-1 focus-visible:ring-gold cursor-pointer transition-colors"
                            >
                                <X size={16} aria-hidden="true" />
                            </button>
                        )}
                    </li>
                );
            })}
        </ul>
    );
};

export const PronunciationSection: React.FC<PronunciationListProps> = (props) => (
    <FoldedSection title="Pronunciation" summary={pronunciationSummary(props.list)}>
        <PronunciationList {...props} />
    </FoldedSection>
);
