/**
 * @module views/structure/StructureActSection
 * The open act of the Outline: its title, text and plan, above its sequences.
 */

import type React from 'react';
import { ChevronDown, EditButton, OutlinePlan, PLAN_TOUCH } from '@/components';
import { ACT_PLAN, actText, readablePlan } from '@/domain/story';
import type { OutlineEditing } from '@/hooks';
import { parseMarkdown } from '@/utils';
import type { StructureActItem, StructureViewProps } from './structureViewTypes';

type StructureActSectionProps = Pick<
    StructureViewProps,
    'toggleAllSequencesInAct' | 'openEditModal' | 'openFormModal' | 'requestConfirm'
> & {
    act: StructureActItem;
    idx: number;
    actNum: number;
    /** The act's sequences, by their place in the story. */
    sequenceIndices: number[];
    isAllExpanded: boolean;
    editing: OutlineEditing;
    children: React.ReactNode;
};

export function StructureActSection({
    toggleAllSequencesInAct,
    openEditModal,
    openFormModal,
    requestConfirm,
    act,
    idx,
    actNum,
    sequenceIndices,
    isAllExpanded,
    editing,
    children
}: StructureActSectionProps) {
    const text = readablePlan(actText(act), editing.names.threads);

    return (
        <div className="bg-surface rounded-2xl border border-edge shadow-sm overflow-hidden animate-fade-in">
            <div className="p-5 sm:p-7 pb-2 sm:pb-3 border-b border-edge bg-inset">
                <h3 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2">
                    <span className="min-w-0 break-words">{act.title || `Act ${actNum}`}</span>
                    <EditButton
                        title="act"
                        about={`Act ${actNum}`}
                        onSave={() => editing.editAct(idx)}
                        className={PLAN_TOUCH}
                    />
                </h3>
                {text && (
                    <div
                        className="mt-3 prose max-w-none text-ink-800 font-serif break-words [&_li]:leading-relaxed [&>:last-child]:mb-0"
                        dangerouslySetInnerHTML={{ __html: parseMarkdown(text) }}
                    />
                )}
                <div className="mt-4 border-t border-edge-soft empty:hidden">
                    <OutlinePlan
                        parts={ACT_PLAN}
                        plan={act}
                        about={`Act ${actNum}`}
                        names={editing.names}
                        onChange={(change) => editing.changeAct(idx, change)}
                        openEditModal={openEditModal}
                        openForm={openFormModal}
                        askFirst={requestConfirm}
                    />
                </div>
            </div>
            {sequenceIndices.length > 1 && (
                <div className="px-4 sm:px-5 border-b border-edge bg-inset flex justify-end">
                    <button
                        type="button"
                        aria-expanded={isAllExpanded}
                        onClick={() => toggleAllSequencesInAct(idx, !isAllExpanded, sequenceIndices)}
                        className="min-h-11 flex items-center gap-1.5 text-xs font-semibold text-ink-600 hover:text-ink-900 transition-colors cursor-pointer"
                    >
                        <ChevronDown
                            size={14}
                            className={`transition-transform ${isAllExpanded ? 'rotate-180' : ''}`}
                        />
                        {isAllExpanded ? 'Collapse all' : 'Expand all'}
                    </button>
                </div>
            )}
            <div className="divide-y divide-edge">{children}</div>
        </div>
    );
}
