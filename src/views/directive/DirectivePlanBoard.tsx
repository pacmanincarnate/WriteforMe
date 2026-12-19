/**
 * @module views/directive/DirectivePlanBoard
 * Directive plan board: strategic evaluation, consistency review, inline plan
 * refinement dock, proposed-actions checklist & the execute/cancel bar.
 */

import { Brain, Check, Plus } from '@/components';
import type React from 'react';
import { DirectiveActionCard } from './DirectiveActionCard';
import type {
    DirectiveActionItem,
    DirectivePlanState,
    DirectiveStory
} from './directiveTypes';

interface DirectivePlanBoardProps {
    story: DirectiveStory;
    allNarrativeModes: Record<string, unknown>;
    protectWrittenProse: boolean;
    cascadeSceneChanges: boolean;
    isPlanningDirective: boolean;
    isExecutingDirective: boolean;
    directivePlan: DirectivePlanState | null;
    setDirectivePlan: React.Dispatch<React.SetStateAction<DirectivePlanState | null>>;
    directivePlanHistory: DirectivePlanState[];
    directiveRefinement: string;
    setDirectiveRefinement: (refinement: string) => void;
    expandedDirectiveActions: Record<number, boolean>;
    setExpandedDirectiveActions: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
    runDirectivePlanner: (refinementRequest?: string) => void | Promise<void>;
    restorePreviousDirectivePlan: () => void;
    executeDirectivePlan: (actions: DirectiveActionItem[]) => void | Promise<void>;
    handleAddManualDirectiveAction: () => void;
    handleToggleDirectiveActionSkip: (actIdx: number) => void;
    handleRemoveDirectiveAction: (actIdx: number) => void;
    handleUpdateActionField: (actIdx: number, field: string, value: unknown) => void;
    handleUpdateActionDetail: (actIdx: number, field: string, value: unknown) => void;
    handleUpdateAppliedEdit: (
        actIdx: number,
        editIdx: number,
        patch: Record<string, unknown>,
        isCascade?: boolean
    ) => void;
    handleUndoSurgicalEdit: (actIdx: number, editIdx: number, isCascade?: boolean) => void;
    handleFixDirectiveReview: (actIdx: number) => void | Promise<void>;
}

export function DirectivePlanBoard({
    story,
    allNarrativeModes,
    protectWrittenProse,
    cascadeSceneChanges,
    isPlanningDirective,
    isExecutingDirective,
    directivePlan,
    setDirectivePlan,
    directivePlanHistory,
    directiveRefinement,
    setDirectiveRefinement,
    expandedDirectiveActions,
    setExpandedDirectiveActions,
    runDirectivePlanner,
    restorePreviousDirectivePlan,
    executeDirectivePlan,
    handleAddManualDirectiveAction,
    handleToggleDirectiveActionSkip,
    handleRemoveDirectiveAction,
    handleUpdateActionField,
    handleUpdateActionDetail,
    handleUpdateAppliedEdit,
    handleUndoSurgicalEdit,
    handleFixDirectiveReview
}: DirectivePlanBoardProps) {
    const planActions = directivePlan?.actions || [];
    const activeActions = planActions.filter((a) => a.skipped !== true);
    const allExpanded =
        planActions.length > 0 &&
        planActions.every((_, idx) => Boolean(expandedDirectiveActions[idx]));

    return (
        <>
            {/* Directive Plan Board */}
            {directivePlan && (
                <div className="space-y-6 animate-fade-in">
                    {/* Strategic Evaluation + Accessible Refinement Bar */}
                    <div className="bg-surface border border-edge rounded-2xl p-6 sm:p-7 space-y-4 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-xs font-bold text-gold-ink uppercase tracking-wider flex items-center gap-1.5 font-mono">
                                <Brain size={16} /> Strategic Analysis &amp; Strategy
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2.5 py-0.5 rounded-full bg-inset border border-edge-strong text-[0.6875rem] font-mono font-bold text-ink-700">
                                    {activeActions.length} of {planActions.length} Active
                                </span>
                                {directivePlan.scope_kind === 'arc' && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-[0.6875rem] font-mono font-bold text-gold-ink">
                                        Arc-Wide Scope
                                    </span>
                                )}
                            </div>
                        </div>
                        <p className="text-sm text-ink-800 leading-relaxed font-serif whitespace-pre-wrap">
                            {directivePlan.evaluation}
                        </p>
                        {directivePlan.scope_kind === 'arc' && directivePlan.consistency_notes && (
                            <div className="border-t border-edge pt-3 text-xs text-ink-700 whitespace-pre-wrap">
                                <span className="font-bold">Arc consistency notes</span>
                                <p className="mt-1 leading-relaxed">
                                    {directivePlan.consistency_notes}
                                </p>
                            </div>
                        )}
                        {directivePlan.consistencyReview && (
                            <div className="border-t border-edge pt-3 space-y-2 text-xs">
                                <span
                                    className={`inline-block rounded-lg border px-2.5 py-1 font-bold ${directivePlan.consistencyReview.status === 'PASS' ? 'bg-sage-tint text-sage-800 border-sage-edge' : 'bg-blush-tint text-blush-800 border-blush-edge'}`}
                                >
                                    Cross-scene consistency:{' '}
                                    {directivePlan.consistencyReview.status === 'PASS'
                                        ? 'PASS'
                                        : `${directivePlan.consistencyReview.issues.length} issues`}
                                </span>
                                {directivePlan.consistencyReview.issues.map((issue, issueIdx) => (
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
                            </div>
                        )}

                        {/* Inline Plan Refinement Dock */}
                        <div className="border-t border-edge pt-4 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <label
                                    htmlFor="directiveRefinement"
                                    className="text-xs font-bold text-ink-600 uppercase font-mono"
                                >
                                    Refine this plan
                                </label>
                                {directivePlanHistory.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={restorePreviousDirectivePlan}
                                        disabled={isPlanningDirective || isExecutingDirective}
                                        className="text-xs text-gold-ink hover:underline font-medium disabled:opacity-50 cursor-pointer"
                                    >
                                        Restore previous plan ({directivePlanHistory.length})
                                    </button>
                                )}
                            </div>
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                <textarea
                                    id="directiveRefinement"
                                    value={directiveRefinement}
                                    onChange={(e) => setDirectiveRefinement(e.target.value)}
                                    disabled={isPlanningDirective || isExecutingDirective}
                                    placeholder="Describe which actions to change, split, add, or remove..."
                                    className="flex-1 h-12 bg-inset border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-900 outline-none focus:border-gold resize-none leading-relaxed"
                                />
                                <button
                                    type="button"
                                    onClick={() => runDirectivePlanner(directiveRefinement)}
                                    disabled={
                                        isPlanningDirective ||
                                        isExecutingDirective ||
                                        !directiveRefinement.trim()
                                    }
                                    className="bg-surface hover:bg-wash border border-edge-strong text-ink-800 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50 shrink-0 transition-colors cursor-pointer"
                                >
                                    Refine this plan
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Proposed Actions Checklist */}
                    <div className="bg-surface border border-edge rounded-2xl overflow-hidden shadow-sm">
                        <div className="p-5 sm:p-6 border-b border-edge bg-inset flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <h3 className="text-xs font-bold text-ink-800 uppercase tracking-wider font-mono">
                                    Proposed Changes
                                </h3>
                                <p className="text-xs text-ink-500 mt-0.5">
                                    Preview before/after changes, skip unwanted steps, or expand any
                                    action to edit exact fields.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {planActions.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (allExpanded) setExpandedDirectiveActions({});
                                            else {
                                                const next: Record<number, boolean> = {};
                                                planActions.forEach((_, idx) => {
                                                    next[idx] = true;
                                                });
                                                setExpandedDirectiveActions(next);
                                            }
                                        }}
                                        className="px-3 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-700 text-xs font-semibold transition-colors cursor-pointer"
                                    >
                                        {allExpanded ? 'Collapse All' : 'Expand All Fields'}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={handleAddManualDirectiveAction}
                                    disabled={isPlanningDirective || isExecutingDirective}
                                    className="px-3 py-1.5 rounded-xl border border-gold-edge bg-gold-tint hover:bg-gold/20 text-gold-ink text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    <Plus size={13} /> Add Action
                                </button>
                            </div>
                        </div>
                        <fieldset
                            disabled={isPlanningDirective || isExecutingDirective}
                            className="min-w-0 divide-y divide-edge"
                        >
                            {planActions.length === 0 ? (
                                <div className="p-8 text-center text-xs text-ink-500 space-y-2">
                                    <p>No actions remaining in this plan.</p>
                                    <button
                                        type="button"
                                        onClick={handleAddManualDirectiveAction}
                                        className="px-3.5 py-1.5 rounded-xl bg-gold-tint border border-gold-edge text-gold-ink font-bold text-xs cursor-pointer"
                                    >
                                        + Add Action Manually
                                    </button>
                                </div>
                            ) : (
                                planActions.map((act, actIdx) => (
                                    <DirectiveActionCard
                                        key={actIdx}
                                        act={act}
                                        actIdx={actIdx}
                                        story={story}
                                        allNarrativeModes={allNarrativeModes}
                                        protectWrittenProse={protectWrittenProse}
                                        cascadeSceneChanges={cascadeSceneChanges}
                                        isPlanningDirective={isPlanningDirective}
                                        isExecutingDirective={isExecutingDirective}
                                        isExpanded={Boolean(expandedDirectiveActions[actIdx])}
                                        onToggleExpand={() =>
                                            setExpandedDirectiveActions((prev) => ({
                                                ...prev,
                                                [actIdx]: !prev[actIdx]
                                            }))
                                        }
                                        onToggleSkip={handleToggleDirectiveActionSkip}
                                        onRemove={handleRemoveDirectiveAction}
                                        onUpdateField={handleUpdateActionField}
                                        onUpdateDetail={handleUpdateActionDetail}
                                        onUpdateAppliedEdit={handleUpdateAppliedEdit}
                                        onUndoSurgicalEdit={handleUndoSurgicalEdit}
                                        onFixDirectiveReview={handleFixDirectiveReview}
                                    />
                                ))
                            )}
                        </fieldset>
                        <div className="p-5 sm:p-6 bg-inset border-t border-edge flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <span className="text-xs text-ink-500 font-mono">
                                {activeActions.length === 0
                                    ? 'All actions skipped — include or add an action to execute.'
                                    : `${activeActions.length} action${activeActions.length === 1 ? '' : 's'} queued for execution`}
                            </span>
                            <div className="flex flex-wrap justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDirectivePlan(null);
                                        setExpandedDirectiveActions({});
                                    }}
                                    className="px-4 py-2 rounded-xl border border-edge-strong bg-surface text-ink-600 hover:text-ink-900 text-xs hover:bg-lift transition-colors shadow-2xs font-semibold cursor-pointer"
                                    disabled={isPlanningDirective || isExecutingDirective}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={() => executeDirectivePlan(directivePlan.actions)}
                                    className="bg-btn hover:bg-btn-hover px-6 py-2 rounded-xl font-bold text-xs shadow-sm text-btn-ink transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                    disabled={
                                        isPlanningDirective ||
                                        isExecutingDirective ||
                                        activeActions.length === 0
                                    }
                                >
                                    <Check size={14} className="text-amber-300" />
                                    Apply &amp; Execute Plan
                                    {activeActions.length > 0 ? ` (${activeActions.length})` : ''}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
