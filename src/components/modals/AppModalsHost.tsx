/**
 * @module components/modals/AppModalsHost
 * Phase 7b: the app's modal stack, lifted out of src/App.tsx.
 *
 * Pure props forwarding: every state field and handler arrives inside the
 * domain composer results. Nothing here reads stores or publishes globals —
 * the window contract stays discoverable in src/App.tsx + src/hooks/*.
 */

import { handOff } from '@/compat/shellBoundary';
import type { UseGenerationStatusResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { CritiqueModal } from './CritiqueModal';
import { EditModal } from './EditModal';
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
        editingState, setEditingState, interventionState,
        critiqueState, setCritiqueState, logDetail,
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
        isIconPickerOpen, setIsIconPickerOpen, newModeIcon, setNewModeIcon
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
            {/* A STEP DID NOT PASS ITS CHECKS */}
            <InterventionModal {...interventionState} />
            {/* WHAT THE REVIEWER OBJECTS TO */}
            <CritiqueModal
                isOpen={critiqueState.isOpen}
                critique={critiqueState.critique}
                onClose={() => setCritiqueState(prev => ({ ...prev, isOpen: false }))}
            />
            {/* AUTHOR'S LOG: ONE ENTRY */}
            <LogDetailModal {...logDetail} showToast={showToast} />
            {/* CUSTOM EDITORIAL CONFIRM MODAL */}
            <StudioConfirmModal
                isOpen={confirmModalState.isOpen}
                title={confirmModalState.title}
                message={confirmModalState.message}
                confirmLabel={confirmModalState.confirmLabel}
                cancelLabel={confirmModalState.cancelLabel}
                secondaryLabel={confirmModalState.secondaryLabel}
                isSecondaryDestructive={confirmModalState.isSecondaryDestructive}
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
                removeLabel={formModalState.removeLabel}
                onRemove={formModalState.onRemove}
                onSubmit={handOff(formModalState.onSubmit)}
                onCancel={handOff(formModalState.onCancel)}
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