/**
 * @module views/directive/ChangeCard
 * One change of a plan: what it does, what stands there now and what will stand there. Its box
 * says whether Apply makes it; once made, a tick stands there and the card says what came of it.
 */

import { useEffect, useRef } from 'react';
import { Check, EditButton } from '@/components';
import {
    directiveChangeLoss,
    directiveChangeRows,
    directiveChangeTitle,
    plainPlanText,
    type PlannedChange
} from '@/domain/story';
import { parseMarkdown } from '@/utils';
import { ChangeEditor } from './ChangeEditor';
import { ChangeResult } from './ChangeResult';
import { ChangeRow, ChangeRows } from './ChangeRows';
import type { DirectiveActionItem, DirectiveStory } from './directiveTypes';

/** What names a new scene, character or place. It stands in the card's title already. */
const NAME_FIELDS = ['title', 'name'];

export interface ChangeCardProps {
    act: DirectiveActionItem;
    /** The change aimed at the scene it will find, and the outline as it will find it. */
    planned: PlannedChange;
    /** The story as it is now, for the edits made in the written text. */
    story: DirectiveStory;
    allNarrativeModes: Record<string, unknown>;
    isBusy: boolean;
    isEditing: boolean;
    onEditing: (isEditing: boolean) => void;
    onToggleSkip: () => void;
    onRemove: () => void;
    onUpdateField: (key: string, value: unknown) => void;
    onUpdateDetail: (key: string, value: unknown) => void;
    onUndoEdit: (editIdx: number, isCascade: boolean) => void;
    onFix: () => void;
}

export function ChangeCard(props: ChangeCardProps) {
    const { act, planned, isBusy, isEditing } = props;
    const { action, story, isApplied, isBlocked, isEmpty, isIncluded, editsText } = planned;
    const title = directiveChangeTitle(action, story);
    const hasFailed = act.result?.status === 'failed';
    // Stopped between the two: the scene's outline is in the story and its text does not follow yet.
    const isHalfMade = !isApplied && !!act.result?.pendingCascade;
    const loss = directiveChangeLoss(action, story);
    const isNew = action.action_type?.startsWith('ADD_') === true;
    const rows = directiveChangeRows(action, story).filter(({ field }) => {
        if (isNew && NAME_FIELDS.includes(field.key)) return false;
        // Once the text is edited, the edits themselves are shown and the asking is over.
        return !isApplied || !(field.kind === 'edits' || field.key === 'instructions');
    });
    const description = plainPlanText(act.description);

    const cardRef = useRef<HTMLLIElement>(null);
    const wasEditing = useRef(false);
    useEffect(() => {
        if (wasEditing.current && !isEditing) cardRef.current?.querySelector<HTMLElement>('[title^="Edit "]')?.focus();
        wasEditing.current = isEditing;
    }, [isEditing]);

    const toggle = (): void => {
        if (isBlocked) {
            // Ticking a change to written text is saying yes to it.
            props.onUpdateField('allow_protected', !isIncluded);
            if (act.skipped === true) props.onToggleSkip();
            return;
        }
        props.onToggleSkip();
    };

    return (
        <li ref={cardRef} className="px-5 sm:px-7 py-5 flex items-start gap-3">
            {isApplied ? (
                <span role="img" aria-label="Done" className="shrink-0 w-5 h-6 flex items-center justify-center text-sage-700">
                    <Check size={18} aria-hidden="true" />
                </span>
            ) : (
                <label className="shrink-0 -m-3 p-3 h-12 flex items-center cursor-pointer">
                    <input
                        type="checkbox"
                        aria-label={title}
                        checked={isIncluded}
                        disabled={isBusy || isEmpty}
                        onChange={toggle}
                        className="w-5 h-5 accent-ink-900 cursor-pointer disabled:cursor-not-allowed"
                    />
                </label>
            )}
            <div className="flex-1 min-w-0 space-y-3">
                <div className="flex items-start gap-2">
                    <h3 className={`flex-1 min-w-0 break-words font-semibold ${isIncluded ? 'text-ink-900' : 'text-ink-600'}`}>
                        {title}
                    </h3>
                    {!isApplied && !isEditing && !isBusy && (
                        <EditButton
                            title={`“${title}”`}
                            onSave={() => props.onEditing(true)}
                            className="shrink-0 min-w-11 min-h-11 -mt-2.5 -mb-2 -mr-3 md:min-w-7 md:min-h-7 md:-mt-0.5 md:mb-0 md:-mr-1"
                        />
                    )}
                </div>
                {isEditing && !isApplied ? (
                    <ChangeEditor
                        act={act}
                        story={story}
                        allNarrativeModes={props.allNarrativeModes}
                        onUpdateField={props.onUpdateField}
                        onUpdateDetail={props.onUpdateDetail}
                        onRemove={isHalfMade ? undefined : props.onRemove}
                        onDone={() => props.onEditing(false)}
                    />
                ) : (
                    <>
                        {description && !isApplied && (
                            <div
                                className="text-sm text-ink-700 leading-relaxed break-words"
                                dangerouslySetInnerHTML={{ __html: parseMarkdown(description) }}
                            />
                        )}
                        {isHalfMade && <p className="text-sm text-ember-900">The outline is changed, the text is not</p>}
                        {hasFailed && <p className="text-sm text-blush-700 break-words">Not made: {act.result?.message}</p>}
                        {hasFailed && act.result?.isTooLarge === true && !isBusy && (
                            <label className="inline-flex items-center gap-2.5 min-h-11 md:min-h-0 text-sm text-ink-800 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={act.allow_large_change === true}
                                    onChange={(e) => props.onUpdateField('allow_large_change', e.target.checked)}
                                    className="w-5 h-5 accent-ink-900"
                                />
                                Allow a change this large
                            </label>
                        )}
                        {isBlocked && !isIncluded && (
                            <p className="text-sm text-ember-900">Left out, because this part is written</p>
                        )}
                        {isEmpty && <p className="text-sm text-ink-600">Nothing to change yet</p>}
                        <ChangeRows rows={rows} isNew={isNew}>
                            {editsText && !isHalfMade && (
                                <ChangeRow label="In the text">
                                    <p>Edited to match when you apply</p>
                                </ChangeRow>
                            )}
                            {loss && !isApplied && (
                                <ChangeRow label="Lost">
                                    <p>{loss}</p>
                                </ChangeRow>
                            )}
                            <ChangeResult
                                act={act}
                                story={props.story}
                                isBusy={isBusy}
                                onUndoEdit={props.onUndoEdit}
                                onFix={props.onFix}
                            />
                        </ChangeRows>
                    </>
                )}
            </div>
        </li>
    );
}
