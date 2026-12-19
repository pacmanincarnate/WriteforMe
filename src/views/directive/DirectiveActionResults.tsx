/**
 * @module views/directive/DirectiveActionResults
 * Post-execution panel for a directive action: status, cascade & prose diffs,
 * consistency review issues, and surgical-edit undo/fix controls.
 */

import { locateNeedle } from '@/domain/editing';
import type {
    DirectiveActionItem,
    DirectiveAppliedEditItem,
    DirectiveStory
} from './directiveTypes';

interface DirectiveActionResultsProps {
    act: DirectiveActionItem;
    actIdx: number;
    story: DirectiveStory;
    isPlanningDirective: boolean;
    isExecutingDirective: boolean;
    onUpdateAppliedEdit: (
        actIdx: number,
        editIdx: number,
        patch: Record<string, unknown>,
        isCascade?: boolean
    ) => void;
    onUndoSurgicalEdit: (actIdx: number, editIdx: number, isCascade?: boolean) => void;
    onFixDirectiveReview: (actIdx: number) => void | Promise<void>;
    displayedEdits: Array<{
        edit: DirectiveAppliedEditItem;
        editIdx: number;
        editsAreCascade: boolean;
    }>;
}

export function DirectiveActionResults({
    act,
    actIdx,
    story,
    isPlanningDirective,
    isExecutingDirective,
    onUpdateAppliedEdit,
    onUndoSurgicalEdit,
    onFixDirectiveReview,
    displayedEdits
}: DirectiveActionResultsProps) {
    return (
        <>
                {/* Post-Execution Results, Reviews & Prose Diffs */}
                {act.result?.cascade && (
                    <div className="space-y-1">
                        <span
                            className={`inline-block text-xs font-bold px-2.5 py-1 rounded-lg border ${act.result.cascade.status === 'applied' ? 'bg-sage-tint text-sage-800 border-sage-edge' : act.result.cascade.status === 'failed' ? 'bg-blush-tint text-blush-800 border-blush-edge' : 'bg-tangerine-tint text-tangerine-800 border-tangerine-edge'}`}
                        >
                            Prose cascade:{' '}
                            {act.result.cascade.status === 'applied'
                                ? 'Applied'
                                : act.result.cascade.status === 'failed'
                                  ? 'Failed'
                                  : 'Skipped'}
                        </span>
                        <p className="text-xs text-ink-600 whitespace-pre-wrap break-words">
                            {act.result.cascade.message}
                        </p>
                    </div>
                )}
                {act.result?.review && (
                    <div className="space-y-2 text-xs">
                        <span
                            className={`inline-block rounded-lg border px-2.5 py-1 font-bold ${act.result.review.status === 'PASS' ? 'bg-sage-tint text-sage-800 border-sage-edge' : 'bg-blush-tint text-blush-800 border-blush-edge'}`}
                        >
                            Review:{' '}
                            {act.result.review.status === 'PASS'
                                ? 'PASS'
                                : `${act.result.review.issues.length} issues`}
                        </span>
                        {act.result.review.issues.map((issue, issueIdx) => (
                            <div key={issueIdx} className="text-ink-700 whitespace-pre-wrap">
                                <p>
                                    <strong>
                                        {issue.severity} · {issue.category}
                                    </strong>
                                    : {issue.description}
                                </p>
                                {issue.location && <p>{issue.location}</p>}
                                {issue.fix_suggestion && (
                                    <p>Suggested fix: {issue.fix_suggestion}</p>
                                )}
                            </div>
                        ))}
                        {act.result.review.issues.length > 0 && (
                            <button
                                type="button"
                                onClick={() => onFixDirectiveReview(actIdx)}
                                disabled={
                                    isPlanningDirective ||
                                    isExecutingDirective ||
                                    act.result.reviewFixAttempted ||
                                    Boolean(act.result.review.error) ||
                                    !act.result.proseSceneId
                                }
                                className="px-3 py-1.5 rounded-lg border border-edge-strong bg-surface text-ink-700 font-semibold disabled:opacity-50 cursor-pointer"
                            >
                                {act.result.reviewFixAttempted
                                    ? 'Surgical fix attempted'
                                    : 'Fix with Surgical Editor'}
                            </button>
                        )}
                    </div>
                )}
                {displayedEdits.map(({ edit, editIdx, editsAreCascade }) => {
                    const proseKey = act.result?.proseSceneId || '';
                    const currentProse = (proseKey && story.prose?.[proseKey]?.final) || '';
                    const canUndo = !edit.undone && Boolean(locateNeedle(currentProse, edit.after));
                    const isLong = edit.before.length > 240 || edit.after.length > 240;
                    const preview = (text: string) =>
                        !edit.showFull && text.length > 240 ? text.slice(0, 237) + '...' : text;
                    return (
                        <div
                            key={`${editsAreCascade ? 'cascade' : 'prose'}-${editIdx}`}
                            className="rounded-lg border border-edge-strong bg-inset p-3 space-y-2 text-xs"
                        >
                            <div className="font-mono whitespace-pre-wrap break-words">
                                <del className="block text-blush-800">
                                    {preview(edit.before) || '(empty)'}
                                </del>
                                <span className="block text-sage-800">
                                    {preview(edit.after) || '(empty)'}
                                </span>
                            </div>
                            <div className="flex gap-3 items-center">
                                {isLong && (
                                    <button
                                        type="button"
                                        className="text-ink-600 underline cursor-pointer"
                                        onClick={() =>
                                            onUpdateAppliedEdit(
                                                actIdx,
                                                editIdx,
                                                { showFull: !edit.showFull },
                                                editsAreCascade
                                            )
                                        }
                                    >
                                        {edit.showFull ? 'show less' : 'show full'}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="px-2.5 py-1 rounded-lg border border-edge-strong bg-surface text-ink-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                    onClick={() =>
                                        onUndoSurgicalEdit(actIdx, editIdx, editsAreCascade)
                                    }
                                    disabled={isExecutingDirective || !canUndo}
                                    title={
                                        !edit.undone && !canUndo
                                            ? 'text has since changed'
                                            : undefined
                                    }
                                >
                                    {edit.undone ? 'Undone' : 'Undo this edit'}
                                </button>
                            </div>
                        </div>
                    );
                })}
                {act.result?.status === 'failed' && (
                    <p className="text-xs text-blush-800 whitespace-pre-wrap break-words">
                        {act.result.message}
                    </p>
                )}
        </>
    );
}
