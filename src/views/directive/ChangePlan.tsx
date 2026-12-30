/**
 * @module views/directive/ChangePlan
 * The plan for a request: what it comes down to, then each change in full. Until something of
 * it is applied, the author can say what should be different about it or add a change by hand.
 */

import { CollapsibleProse, Plus, RotateCcw } from '@/components';
import { plainPlanText, type PlannedChange } from '@/domain/story';
import { parseMarkdown } from '@/utils';
import { ChangeCard } from './ChangeCard';
import { IssueList } from './ChangeResult';
import type { DirectivePlanState, DirectiveViewProps } from './directiveTypes';

export interface ChangePlanProps
    extends Pick<
        DirectiveViewProps,
        | 'story'
        | 'allNarrativeModes'
        | 'directiveRefinement'
        | 'setDirectiveRefinement'
        | 'expandedDirectiveActions'
        | 'setExpandedDirectiveActions'
        | 'runDirectivePlanner'
        | 'restorePreviousDirectivePlan'
        | 'handleAddManualDirectiveAction'
        | 'handleToggleDirectiveActionSkip'
        | 'handleRemoveDirectiveAction'
        | 'handleUpdateActionField'
        | 'handleUpdateActionDetail'
        | 'handleUndoSurgicalEdit'
        | 'handleFixDirectiveReview'
    > {
    plan: DirectivePlanState;
    changes: PlannedChange[];
    isApplied: boolean;
    isBusy: boolean;
    hasPrevious: boolean;
}

const quiet =
    'inline-flex items-center gap-1.5 min-h-11 md:min-h-9 px-3 rounded-lg text-xs font-bold text-ink-700 hover:text-ink-900 hover:bg-wash cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export function ChangePlan(props: ChangePlanProps) {
    const { plan, changes, isApplied, isBusy } = props;
    const evaluation = plainPlanText(plan.evaluation);
    const clashes = plan.consistencyReview?.issues || [];
    return (
        <section aria-label="Plan" className="bg-surface rounded-2xl border border-edge shadow-sm divide-y divide-edge">
            {evaluation && !isApplied && (
                <div className="px-5 sm:px-7 py-5">
                    <CollapsibleProse html={parseMarkdown(evaluation)} className="text-sm text-ink-800 leading-relaxed" />
                </div>
            )}
            {clashes.length > 0 && (
                <div className="px-5 sm:px-7 py-5 space-y-2 text-sm text-ink-800">
                    <h3 className="font-semibold text-ink-900">The changed scenes do not agree</h3>
                    <IssueList issues={clashes} />
                </div>
            )}
            <ul className="divide-y divide-edge">
                {plan.actions.map((act, at) => (
                    <ChangeCard
                        key={at}
                        act={act}
                        planned={changes[at]}
                        story={props.story}
                        allNarrativeModes={props.allNarrativeModes}
                        isBusy={isBusy}
                        isEditing={!!props.expandedDirectiveActions[at] && !isBusy}
                        onEditing={(isEditing) =>
                            props.setExpandedDirectiveActions((prev) => ({ ...prev, [at]: isEditing }))
                        }
                        onToggleSkip={() => props.handleToggleDirectiveActionSkip(at)}
                        onRemove={() => props.handleRemoveDirectiveAction(at)}
                        onUpdateField={(key, value) => props.handleUpdateActionField(at, key, value)}
                        onUpdateDetail={(key, value) => props.handleUpdateActionDetail(at, key, value)}
                        onUndoEdit={(editIdx, isCascade) => props.handleUndoSurgicalEdit(at, editIdx, isCascade)}
                        onFix={() => void props.handleFixDirectiveReview(at)}
                    />
                ))}
            </ul>
            {!isApplied && (
                <div className="px-5 sm:px-7 py-4 space-y-3">
                    <div className="-mx-3 flex flex-wrap">
                        <button type="button" className={quiet} disabled={isBusy} onClick={props.handleAddManualDirectiveAction}>
                            <Plus size={13} /> Add a change
                        </button>
                        {props.hasPrevious && (
                            <button type="button" className={quiet} disabled={isBusy} onClick={props.restorePreviousDirectivePlan}>
                                <RotateCcw size={13} /> Back to the last plan
                            </button>
                        )}
                    </div>
                    <form
                        className="flex flex-col sm:flex-row gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void props.runDirectivePlanner(props.directiveRefinement);
                        }}
                    >
                        <input
                            type="text"
                            aria-label="What should be different about the plan"
                            placeholder="What should be different?"
                            value={props.directiveRefinement}
                            onChange={(e) => props.setDirectiveRefinement(e.target.value)}
                            disabled={isBusy}
                            className="flex-1 min-w-0 min-h-11 md:min-h-10 bg-inset border border-edge-strong rounded-xl px-3 text-base md:text-sm text-ink-900 outline-none focus:border-gold placeholder:text-ink-500"
                        />
                        <button
                            type="submit"
                            disabled={isBusy || !props.directiveRefinement.trim()}
                            className="min-h-11 md:min-h-10 px-4 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-sm font-bold text-ink-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Change the plan
                        </button>
                    </form>
                </div>
            )}
        </section>
    );
}
