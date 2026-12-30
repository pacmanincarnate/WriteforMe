/**
 * @module views/directive/DirectiveView
 * Request Change (`view === 'directive'`): ask for a change in your own words, read the plan with
 * the full before and after of everything it touches, then apply it, in one go or part by part.
 */

import { EditorialSubNav, type EditorialSubNavProps } from '@/components';
import { changesMadeText, computeDirectiveStoryStats, plannedChanges, type ChangeStory } from '@/domain/story';
import { ChangeBar } from './ChangeBar';
import { ChangePlan } from './ChangePlan';
import { ChangeRequestCard } from './ChangeRequestCard';
import type { DirectiveViewProps } from './directiveTypes';

export function DirectiveView(props: DirectiveViewProps) {
    const { story, directivePlan: plan, isPlanningDirective, isExecutingDirective } = props;
    // Another step of the story may be running too, and only one works at a time.
    const isBusy = isPlanningDirective || isExecutingDirective || props.isWorking;
    const results = plan?.actions.map((action) => action.result) || [];
    const made = results.filter((result) => result?.status === 'applied').length;
    // Once any of a plan is made, "before" is the story as it was before the plan.
    const hasBegun = isExecutingDirective || made > 0 || results.some((result) => result?.pendingCascade);
    const before = (hasBegun && props.directiveUndoSnapshot) || story;
    const changes = plan
        ? plannedChanges(
              plan.actions as Parameters<typeof plannedChanges>[0],
              before as unknown as ChangeStory,
              { protectWrittenProse: props.protectWrittenProse, cascadeSceneChanges: props.cascadeSceneChanges }
          )
        : [];
    const toMake = changes.filter((change) => change.isIncluded && !change.isApplied).length;

    const apply = (): void => {
        if (!plan) return;
        props.setExpandedDirectiveActions({});
        void props.executeDirectivePlan(
            plan.actions.map((action, at) => (changes[at].isIncluded ? action : { ...action, skipped: true }))
        );
    };

    return (
        <div className="max-w-7xl mx-auto animate-fade-in">
            <div className="space-y-6">
                <EditorialSubNav
                    activeView={props.view}
                    onSelectView={props.setView}
                    story={story as EditorialSubNavProps['story']}
                    isInspectorMode={props.isInspectorMode}
                    selectedSequence={props.selectedSequence}
                    selectedScene={props.selectedScene}
                />
                <ChangeRequestCard
                    request={props.directiveInput}
                    onRequest={props.setDirectiveInput}
                    stats={computeDirectiveStoryStats(story as unknown as Parameters<typeof computeDirectiveStoryStats>[0])}
                    hasPlan={!!plan}
                    isBusy={isBusy}
                    isPlanning={isPlanningDirective}
                    protectWrittenProse={props.protectWrittenProse}
                    setProtectWrittenProse={props.setProtectWrittenProse}
                    cascadeSceneChanges={props.cascadeSceneChanges}
                    setCascadeSceneChanges={props.setCascadeSceneChanges}
                    onPlan={() => void props.runDirectivePlanner()}
                    onLastPlan={props.directivePlanHistory.length ? props.restorePreviousDirectivePlan : undefined}
                />
                {plan && (
                    <ChangePlan
                        {...props}
                        plan={plan}
                        changes={changes}
                        isApplied={hasBegun}
                        isBusy={isBusy}
                        hasPrevious={props.directivePlanHistory.length > 0}
                    />
                )}
            </div>
            {plan && (
                <ChangeBar
                    toMake={toMake}
                    made={made}
                    hasBegun={hasBegun}
                    isExecuting={isExecutingDirective}
                    isBusy={isBusy}
                    onApply={apply}
                    onDiscard={props.discardDirectivePlan}
                    onRevert={() => void props.revertDirectivePlan(props.directiveUndoSnapshot)}
                    onNewRequest={props.startNewDirectiveRequest}
                />
            )}
            <p role="status" className="sr-only">
                {plan && !isBusy && (made ? changesMadeText(made, made + toMake) : 'Plan ready')}
            </p>
        </div>
    );
}
