/**
 * @module views/directive/ChangeResult
 * What came of a change: why it was not made, what it edited in the written text, with a way
 * back for each edit, and what the check afterwards found. A change that went well adds nothing.
 */

import { Redline } from '@/components';
import { locateNeedle } from '@/domain/editing';
import { ChangeRow } from './ChangeRows';
import type { DirectiveActionItem, DirectiveAppliedEditItem, DirectiveConsistencyIssue, DirectiveStory } from './directiveTypes';

const quiet =
    'min-h-11 md:min-h-8 px-3 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-xs font-bold font-sans text-ink-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export function IssueList({ issues }: { issues: DirectiveConsistencyIssue[] }) {
    return (
        <ul className="space-y-2">
            {issues.map((issue, at) => (
                <li key={at} className="whitespace-pre-wrap">
                    {issue.description}
                    {issue.fix_suggestion && <span className="block text-ink-600">{issue.fix_suggestion}</span>}
                </li>
            ))}
        </ul>
    );
}

export interface ChangeResultProps {
    act: DirectiveActionItem;
    story: DirectiveStory;
    isBusy: boolean;
    onUndoEdit: (editIdx: number, isCascade: boolean) => void;
    onFix: () => void;
}

export function ChangeResult({ act, story, isBusy, onUndoEdit, onFix }: ChangeResultProps) {
    const result = act.result;
    if (!result) return null;
    const text = (result.proseSceneId && story.prose?.[result.proseSceneId]?.final) || '';
    const edits: Array<{ edit: DirectiveAppliedEditItem; at: number; isCascade: boolean }> = [
        ...(result.cascade?.appliedEdits || []).map((edit, at) => ({ edit, at, isCascade: true })),
        ...(result.appliedEdits || []).map((edit, at) => ({ edit, at, isCascade: false }))
    ];
    const cascade = result.cascade;
    const issues = result.review?.issues || [];
    return (
        <>
            {edits.length > 0 && (
                <ChangeRow label="In the text">
                    {edits.map(({ edit, at, isCascade }) => (
                        <div key={`${isCascade}-${at}`} className={edit.undone ? 'text-ink-600' : ''}>
                            {edit.undone ? <p className="whitespace-pre-wrap">{edit.before}</p> : <Redline before={edit.before} after={edit.after} />}
                            {!edit.undone && locateNeedle(text, edit.after) && (
                                <button type="button" className={`${quiet} mt-1.5`} disabled={isBusy} onClick={() => onUndoEdit(at, isCascade)}>
                                    Undo this edit
                                </button>
                            )}
                        </div>
                    ))}
                </ChangeRow>
            )}
            {cascade && cascade.status !== 'applied' && (
                <ChangeRow label="In the text">
                    <p>{cascade.status === 'failed' ? `Not changed: ${cascade.message}` : cascade.message}</p>
                </ChangeRow>
            )}
            {issues.length > 0 && (
                <ChangeRow label="To look at">
                    <IssueList issues={issues} />
                    {!result.reviewFixAttempted && !result.review?.error && result.proseSceneId && (
                        <button type="button" className={quiet} disabled={isBusy} onClick={onFix}>
                            {issues.length === 1 ? 'Fix it' : 'Fix them'}
                        </button>
                    )}
                </ChangeRow>
            )}
        </>
    );
}
