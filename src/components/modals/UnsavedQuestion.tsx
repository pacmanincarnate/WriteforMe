/**
 * @module components/modals/UnsavedQuestion
 * What a dialog or an editor asks when it is closed with something typed in it. Closing with nothing changed
 * never asks.
 */

import { createPortal } from 'react-dom';
import { StudioConfirmModal } from './StudioConfirmModal';

export interface UnsavedQuestionProps {
    isOpen: boolean;
    onSave: () => void;
    onDiscard: () => void;
    onKeepEditing: () => void;
}

export function UnsavedQuestion({ isOpen, onSave, onDiscard, onKeepEditing }: UnsavedQuestionProps) {
    if (!isOpen) return null;
    // On the body: a page's column is a containing block, so `fixed` would stop at it.
    return createPortal(
        <StudioConfirmModal
            isOpen
            title="Save your changes?"
            confirmLabel="Save"
            secondaryLabel="Discard"
            isSecondaryDestructive
            cancelLabel="Keep editing"
            onConfirm={onSave}
            onSecondary={onDiscard}
            onCancel={onKeepEditing}
        />,
        document.body
    );
}
