/**
 * @module views/areas/DirectiveAreaView
 * Phase 7b: the directive planning branch, lifted verbatim out of src/App.tsx.
 * Pure props forwarding from the domain composer results; no stores are read
 * and no globals are published here.
 */

import { handOff, setStoryFor, storyFor } from '@/compat/shellBoundary';
import type { UseOrchestrationDomainResult, UsePipelineDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { DirectiveView } from '../directive/DirectiveView';

export interface DirectiveAreaViewProps {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
}

export function DirectiveAreaView(props: DirectiveAreaViewProps) {
    const { allNarrativeModes, setStory, story } = props.storyDomain;
    const {
        cascadeSceneChanges, directiveExecutionLogs, directiveInput, directivePlan, directivePlanHistory,
        directivePlanPhase, directiveProgress, directiveRefinement, directiveUndoSnapshot,
        expandedDirectiveActions, handleAddManualDirectiveAction, handleRemoveDirectiveAction,
        handleToggleDirectiveActionSkip, handleUndoSurgicalEdit, handleUpdateActionDetail,
        handleUpdateActionField, handleUpdateAppliedEdit, isExecutingDirective, isPlanningDirective,
        protectWrittenProse, restorePreviousDirectivePlan, setCascadeSceneChanges, setDirectiveExecutionLogs,
        setDirectiveInput, setDirectivePlan, setDirectivePlanHistory, setDirectiveRefinement,
        setDirectiveUndoSnapshot, setExpandedDirectiveActions, setProtectWrittenProse, setVerifyDirectiveEdits,
        verifyDirectiveEdits
    } = props.pipelineDomain;
    const { isInspectorMode, selectedScene, selectedSequence, setView, showToast, view } = props.shellDomain;
    const { executeDirectivePlan, handleFixDirectiveReview, runDirectivePlanner } = props.orchestrationDomain;

    return (
        <DirectiveView
            view={view}
            setView={setView}
            story={storyFor(story)}
            setStory={setStoryFor(setStory)}
            isInspectorMode={isInspectorMode}
            selectedSequence={selectedSequence}
            selectedScene={selectedScene}
            allNarrativeModes={allNarrativeModes}
            directiveInput={directiveInput}
            setDirectiveInput={setDirectiveInput}
            protectWrittenProse={protectWrittenProse}
            setProtectWrittenProse={setProtectWrittenProse}
            cascadeSceneChanges={cascadeSceneChanges}
            setCascadeSceneChanges={setCascadeSceneChanges}
            verifyDirectiveEdits={verifyDirectiveEdits}
            setVerifyDirectiveEdits={setVerifyDirectiveEdits}
            isPlanningDirective={isPlanningDirective}
            isExecutingDirective={isExecutingDirective}
            directivePlanPhase={handOff(directivePlanPhase)}
            directivePlan={handOff(directivePlan)}
            setDirectivePlan={handOff(setDirectivePlan)}
            directivePlanHistory={handOff(directivePlanHistory)}
            setDirectivePlanHistory={handOff(setDirectivePlanHistory)}
            directiveRefinement={directiveRefinement}
            setDirectiveRefinement={setDirectiveRefinement}
            expandedDirectiveActions={expandedDirectiveActions}
            setExpandedDirectiveActions={setExpandedDirectiveActions}
            directiveExecutionLogs={handOff(directiveExecutionLogs)}
            setDirectiveExecutionLogs={handOff(setDirectiveExecutionLogs)}
            directiveProgress={directiveProgress}
            directiveUndoSnapshot={handOff(directiveUndoSnapshot)}
            setDirectiveUndoSnapshot={setDirectiveUndoSnapshot}
            runDirectivePlanner={runDirectivePlanner}
            restorePreviousDirectivePlan={restorePreviousDirectivePlan}
            executeDirectivePlan={handOff(executeDirectivePlan)}
            handleAddManualDirectiveAction={handleAddManualDirectiveAction}
            handleToggleDirectiveActionSkip={handleToggleDirectiveActionSkip}
            handleRemoveDirectiveAction={handleRemoveDirectiveAction}
            handleUpdateActionField={handleUpdateActionField}
            handleUpdateActionDetail={handleUpdateActionDetail}
            handleUpdateAppliedEdit={handleUpdateAppliedEdit}
            handleUndoSurgicalEdit={handleUndoSurgicalEdit}
            handleFixDirectiveReview={handleFixDirectiveReview}
            showToast={showToast}
        />
    );
}
