/**
 * @module views/areas/DirectiveAreaView
 * Request Change: passes the state and steps of the domain composers to its view.
 */

import { handOff, storyFor } from '@/compat/shellBoundary';
import type {
    UseGenerationStatusResult,
    UseOrchestrationDomainResult,
    UsePipelineDomainResult,
    UseShellDomainResult,
    UseStoryDomainResult
} from '@/hooks';
import { DirectiveView } from '../directive/DirectiveView';

export interface DirectiveAreaViewProps {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
}

export function DirectiveAreaView(props: DirectiveAreaViewProps) {
    const { allNarrativeModes, story } = props.storyDomain;
    const {
        cascadeSceneChanges, directiveInput, directivePlan, directivePlanHistory,
        directiveRefinement, directiveUndoSnapshot, discardDirectivePlan, expandedDirectiveActions,
        handleAddManualDirectiveAction, handleRemoveDirectiveAction, handleToggleDirectiveActionSkip,
        handleUndoSurgicalEdit, handleUpdateActionDetail, handleUpdateActionField, isExecutingDirective,
        isPlanningDirective, protectWrittenProse, restorePreviousDirectivePlan, setCascadeSceneChanges,
        setDirectiveInput, setDirectiveRefinement, setExpandedDirectiveActions, setProtectWrittenProse,
        startNewDirectiveRequest
    } = props.pipelineDomain;
    const { isInspectorMode, selectedScene, selectedSequence, setView, view } = props.shellDomain;
    const { executeDirectivePlan, handleFixDirectiveReview, revertDirectivePlan, runDirectivePlanner } =
        props.orchestrationDomain;

    return (
        <DirectiveView
            view={view}
            setView={setView}
            story={storyFor(story)}
            isInspectorMode={isInspectorMode}
            selectedSequence={selectedSequence}
            selectedScene={selectedScene}
            allNarrativeModes={allNarrativeModes}
            isWorking={props.generation.loading}
            directiveInput={directiveInput}
            setDirectiveInput={setDirectiveInput}
            protectWrittenProse={protectWrittenProse}
            setProtectWrittenProse={setProtectWrittenProse}
            cascadeSceneChanges={cascadeSceneChanges}
            setCascadeSceneChanges={setCascadeSceneChanges}
            isPlanningDirective={isPlanningDirective}
            isExecutingDirective={isExecutingDirective}
            directivePlan={handOff(directivePlan)}
            directivePlanHistory={handOff(directivePlanHistory)}
            directiveRefinement={directiveRefinement}
            setDirectiveRefinement={setDirectiveRefinement}
            expandedDirectiveActions={expandedDirectiveActions}
            setExpandedDirectiveActions={setExpandedDirectiveActions}
            directiveUndoSnapshot={handOff(directiveUndoSnapshot)}
            runDirectivePlanner={runDirectivePlanner}
            executeDirectivePlan={handOff(executeDirectivePlan)}
            revertDirectivePlan={handOff(revertDirectivePlan)}
            restorePreviousDirectivePlan={restorePreviousDirectivePlan}
            discardDirectivePlan={discardDirectivePlan}
            startNewDirectiveRequest={startNewDirectiveRequest}
            handleAddManualDirectiveAction={handleAddManualDirectiveAction}
            handleToggleDirectiveActionSkip={handleToggleDirectiveActionSkip}
            handleRemoveDirectiveAction={handleRemoveDirectiveAction}
            handleUpdateActionField={handleUpdateActionField}
            handleUpdateActionDetail={handleUpdateActionDetail}
            handleUndoSurgicalEdit={handleUndoSurgicalEdit}
            handleFixDirectiveReview={handleFixDirectiveReview}
        />
    );
}
