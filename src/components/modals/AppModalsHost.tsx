/**
 * @module components/modals/AppModalsHost
 * Phase 7b: the app's ten-modal stack, lifted verbatim out of src/App.tsx.
 *
 * Pure props forwarding: every state field and handler arrives inside the
 * domain composer results. Nothing here reads stores or publishes globals —
 * the window contract stays discoverable in src/App.tsx + src/hooks/*.
 */

import { handOff } from '@/compat/shellBoundary';
import type { UseGenerationStatusResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { CritiqueModal } from './CritiqueModal';
import { EditModal } from './EditModal';
import { GesmBeliefModal } from './GesmBeliefModal';
import { GesmPropositionModal } from './GesmPropositionModal';
import { IconPickerModal } from './IconPickerModal';
import { InterventionModal } from './InterventionModal';
import { LogDetailModal } from './LogDetailModal';
import { StudioConfirmModal } from './StudioConfirmModal';
import { StudioFormModal } from './StudioFormModal';
import { UpdateModal } from './UpdateModal';

export interface AppModalsHostProps {
    shellDomain: UseShellDomainResult;
    storyDomain: UseStoryDomainResult;
    generation: UseGenerationStatusResult;
}

export function AppModalsHost(props: AppModalsHostProps) {
    const {
        editingState, setEditingState, interventionState, setInterventionState,
        critiqueState, setCritiqueState, logModalState, setLogModalState,
        confirmModalState, formModalState, showToast,
        isModalOpen: isUpdateModalOpen,
        updateInfo,
        desktopState: desktopUpdaterState,
        isApplying: isApplyingUpdate,
        error: updateError,
        confirmUpdate,
        cancelDownload: cancelUpdateDownload,
        skipCurrentUpdate,
        closeModal: closeUpdateModal,
        openReleaseNotes
    } = props.shellDomain;
    const {
        editingPropModal, setEditingPropModal, handleSaveProposition,
        editingBeliefModal, setEditingBeliefModal, handleSaveBelief,
        isIconPickerOpen, setIsIconPickerOpen, newModeIcon, setNewModeIcon,
        story
    } = props.storyDomain;
    const { loading, continuousAutopilot } = props.generation;

    return (
        <>
            {/* GLOBAL EDIT MODAL */}
            <EditModal
                isOpen={editingState.isOpen}
                title={editingState.title}
                value={editingState.value}
                onConfirm={handOff(editingState.onConfirm)}
                onCancel={() => setEditingState(prev => ({ ...prev, isOpen: false }))}
            />
            {/* INTERVENTION MODAL */}
            <InterventionModal
                isOpen={interventionState.isOpen}
                tierName={interventionState.tierName}
                deviationReasons={handOff(interventionState.deviationReasons)}
                rawOutput={interventionState.rawOutput}
                onResolve={handOff(interventionState.onResolve)}
                onCancel={() => {
                    if (interventionState.onResolve) interventionState.onResolve('abort');
                    setInterventionState(prev => ({ ...prev, isOpen: false }));
                }}
            />
            {/* CRITIQUE MODAL */}
            <CritiqueModal
                isOpen={critiqueState.isOpen}
                beatNumber={critiqueState.beatNumber}
                critique={critiqueState.critique}
                onClose={() => setCritiqueState(prev => ({ ...prev, isOpen: false }))}
            />
            {/* PROMPT LOG DETAIL MODAL (THINKING & RESPONSE POP-UP WINDOW) */}
            <LogDetailModal
                isOpen={logModalState.isOpen}
                type={logModalState.type}
                title={logModalState.title}
                functionName={logModalState.functionName}
                timestamp={logModalState.timestamp}
                model={logModalState.model}
                tokens={logModalState.tokens}
                content={logModalState.content}
                entry={logModalState.entry}
                onClose={() => setLogModalState(prev => ({ ...prev, isOpen: false }))}
                showToast={showToast}
            />
            {/* CUSTOM EDITORIAL CONFIRM MODAL */}
            <StudioConfirmModal
                isOpen={confirmModalState.isOpen}
                title={confirmModalState.title}
                message={confirmModalState.message}
                confirmLabel={confirmModalState.confirmLabel}
                cancelLabel={confirmModalState.cancelLabel}
                secondaryLabel={confirmModalState.secondaryLabel}
                danger={confirmModalState.danger}
                warning={confirmModalState.warning}
                onConfirm={handOff(confirmModalState.onConfirm)}
                onSecondary={handOff(confirmModalState.onSecondary)}
                onCancel={handOff(confirmModalState.onCancel)}
            />
            {/* CUSTOM EDITORIAL FORM MODAL */}
            <StudioFormModal
                isOpen={formModalState.isOpen}
                title={formModalState.title}
                subtitle={formModalState.subtitle}
                fields={handOff(formModalState.fields)}
                submitLabel={formModalState.submitLabel}
                cancelLabel={formModalState.cancelLabel}
                onSubmit={handOff(formModalState.onSubmit)}
                onCancel={handOff(formModalState.onCancel)}
            />
            <GesmPropositionModal
                editingPropModal={handOff(editingPropModal)}
                setEditingPropModal={handOff(setEditingPropModal)}
                handleSaveProposition={handleSaveProposition}
            />
            <GesmBeliefModal
                editingBeliefModal={handOff(editingBeliefModal)}
                setEditingBeliefModal={handOff(setEditingBeliefModal)}
                handleSaveBelief={handleSaveBelief}
                story={story}
            />
            <IconPickerModal
                isIconPickerOpen={isIconPickerOpen}
                setIsIconPickerOpen={setIsIconPickerOpen}
                newModeIcon={newModeIcon}
                setNewModeIcon={setNewModeIcon}
            />
            <UpdateModal
                isOpen={isUpdateModalOpen}
                updateInfo={updateInfo}
                desktopState={desktopUpdaterState}
                isApplying={isApplyingUpdate}
                error={updateError}
                isBusyGenerating={loading || continuousAutopilot}
                onConfirm={() => { void confirmUpdate(); }}
                onCancelDownload={() => { void cancelUpdateDownload(); }}
                onSkip={() => { void skipCurrentUpdate(); }}
                onClose={closeUpdateModal}
                onOpenReleaseNotes={openReleaseNotes}
            />
        </>
    );
}