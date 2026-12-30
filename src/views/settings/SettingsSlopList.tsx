/**
 * @module views/settings/SettingsSlopList
 * One list of the slop audit: what happens to a find, and the words it looks for.
 */

import { useState } from 'react';
import { ChevronDown, ChoiceBar, X } from '@/components';
import { SLOP_MARK_CHOICES, SLOP_SEVERITY_CHOICES } from '@/domain/checks/checkMode';
import type { SlopListEntry } from '@/domain/slop';
import type { SettingsPipelineTabProps } from './settingsTypes';

export type SlopListEdits = Pick<
    SettingsPipelineTabProps,
    'handleSetSlopCategorySeverity' | 'handleAddSlopCategoryItem' | 'handleRemoveSlopCategoryItem'
>;

export const SLOP_FIELD =
    'min-w-0 min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg px-3 text-xs text-ink-900 focus:border-gold focus:ring-1 focus:ring-gold-edge outline-none';

/** The words of a list, each taken off with its cross, and a field for one more. */
export function SlopWords({ list, edits }: { list: SlopListEntry; edits: SlopListEdits }) {
    const [draft, setDraft] = useState('');
    return (
        <div className="space-y-3">
            {(list.items?.length ?? 0) > 0 && (
                <ul className="flex flex-wrap gap-1.5 max-h-80 md:max-h-52 overflow-y-auto">
                    {list.items?.map((word) => (
                        <li
                            key={word}
                            className="inline-flex items-center max-w-full bg-inset text-ink-800 border border-edge rounded-full text-xs"
                        >
                            <span className="pl-3 md:pl-2.5 min-w-0 truncate">{word}</span>
                            <button
                                type="button"
                                onClick={() => edits.handleRemoveSlopCategoryItem(list.id, word)}
                                aria-label={`Remove “${word}”`}
                                className="h-11 w-11 md:h-6 md:w-7 shrink-0 flex items-center justify-center text-ink-500 hover:text-blush-700 transition-colors cursor-pointer"
                            >
                                <X size={12} aria-hidden="true" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <form
                className="flex gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    edits.handleAddSlopCategoryItem(list.id, draft);
                    setDraft('');
                }}
            >
                <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Word or phrase"
                    aria-label={`Add to ${list.title}`}
                    className={`${SLOP_FIELD} flex-1`}
                />
                <button
                    type="submit"
                    disabled={!draft.trim()}
                    className="min-h-11 md:min-h-[2.25rem] px-4 rounded-lg text-xs font-bold bg-surface hover:bg-lift border border-edge-strong text-ink-800 cursor-pointer disabled:opacity-50"
                >
                    Add
                </button>
            </form>
        </div>
    );
}

export function SlopSeverityBar({ list, edits }: { list: SlopListEntry; edits: SlopListEdits }) {
    return (
        <ChoiceBar
            size="sm"
            name={list.title}
            value={list.severity}
            options={list.canFix ? SLOP_SEVERITY_CHOICES : SLOP_MARK_CHOICES}
            onChange={(severity) => edits.handleSetSlopCategorySeverity(list.id, severity)}
        />
    );
}

/** A list in its group. `isFound` starts it open: the search matched words in it. */
export function SlopListRow({
    list,
    edits,
    isFound
}: {
    list: SlopListEntry;
    edits: SlopListEdits;
    isFound: boolean;
}) {
    const [isOpen, setIsOpen] = useState(isFound);
    return (
        <div className="py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <div className="flex-1 basis-48 min-w-0 text-[0.8125rem]">
                    {list.items ? (
                        <button
                            type="button"
                            onClick={() => setIsOpen(!isOpen)}
                            aria-expanded={isOpen}
                            className="min-h-11 md:min-h-0 text-left font-semibold text-ink-800 hover:text-gold-ink cursor-pointer"
                        >
                            {list.title}{' '}
                            <span className="ml-1 font-normal tabular-nums text-ink-500">
                                {list.items.length}
                            </span>
                            <ChevronDown
                                size={13}
                                aria-hidden="true"
                                className={`inline ml-1.5 text-ink-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                            />
                        </button>
                    ) : (
                        <span className="font-semibold text-ink-800">{list.title}</span>
                    )}
                </div>
                <SlopSeverityBar list={list} edits={edits} />
            </div>
            {isOpen && list.items && <SlopWords list={list} edits={edits} />}
        </div>
    );
}
