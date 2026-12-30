/**
 * @module hooks/useShellModals
 * State and openers for three app-level dialogs: the generic text edit dialog, the question about
 * a step that did not pass its checks, and what the reviewer objects to in a kept scene.
 */

import { useCallback, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { InterventionModalPayload } from '@/pipeline/context';

type ToastVariant = 'success' | 'error' | 'info' | 'warning';
type Setter<T> = Dispatch<SetStateAction<T>>;

export interface EditModalState {
    isOpen: boolean;
    title: string;
    value: string;
    onConfirm: ((newValue: string) => void) | null;
}

export interface CritiqueModalState {
    isOpen: boolean;
    critique: string;
}

export const NO_CRITIQUE_TEXT = 'No reason was given.';

export interface UseShellModalsParams {
    showToast: (message: string, variant?: ToastVariant) => void;
}

export interface UseShellModalsResult {
    editingState: EditModalState;
    setEditingState: Setter<EditModalState>;
    interventionState: InterventionModalPayload;
    setInterventionState: Setter<InterventionModalPayload>;
    critiqueState: CritiqueModalState;
    setCritiqueState: Setter<CritiqueModalState>;
    /** Opens the edit dialog; confirming calls `onConfirm`, closes the dialog and toasts. */
    openEditModal: (title: string, value: string | null | undefined, onConfirm: (newValue: string) => void) => void;
    openCritiqueModal: (critique?: string | null) => void;
}

export function useShellModals({ showToast }: UseShellModalsParams): UseShellModalsResult {
    const [editingState, setEditingState] = useState<EditModalState>({
        isOpen: false,
        title: '',
        value: '',
        onConfirm: null
    });
    const [interventionState, setInterventionState] = useState<InterventionModalPayload>({
        isOpen: false,
        tierName: '',
        deviationReasons: [],
        rawOutput: '',
        canKeep: false,
        onResolve: null
    });
    const [critiqueState, setCritiqueState] = useState<CritiqueModalState>({
        isOpen: false,
        critique: ''
    });

    const openCritiqueModal = useCallback<UseShellModalsResult['openCritiqueModal']>((critique) => {
        setCritiqueState({ isOpen: true, critique: critique || NO_CRITIQUE_TEXT });
    }, []);

    const openEditModal = useCallback<UseShellModalsResult['openEditModal']>(
        (title, value, onConfirm) => {
            setEditingState({
                isOpen: true,
                title,
                value: value || '',
                onConfirm: (newValue) => {
                    setEditingState((prev) => ({ ...prev, isOpen: false }));
                    // First, so that whatever the saving itself has to say is not covered by it.
                    showToast(`${title} saved`, 'success');
                    onConfirm(newValue);
                }
            });
        },
        [showToast]
    );

    return {
        editingState,
        setEditingState,
        interventionState,
        setInterventionState,
        critiqueState,
        setCritiqueState,
        openEditModal,
        openCritiqueModal
    };
}
