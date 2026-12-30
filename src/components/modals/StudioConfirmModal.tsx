/**
 * @module components/modals/StudioConfirmModal
 * Accessible editorial confirmation modal supporting danger, warning, and optional secondary action.
 */

import { useEffect, useId } from 'react';
import { AlertTriangle, X } from '@/components/icons';
import { useDialogFocus } from '@/hooks/useDialogFocus';

export interface StudioConfirmModalProps {
    isOpen: boolean;
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    secondaryLabel?: string | null;
    /** The second action throws something away: it stands alone on the left. */
    isSecondaryDestructive?: boolean;
    danger?: boolean;
    warning?: boolean;
    onConfirm?: () => void;
    onSecondary?: () => void;
    onCancel?: () => void;
}

export function StudioConfirmModal({
    isOpen,
    title,
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    secondaryLabel = null,
    isSecondaryDestructive = false,
    danger = false,
    warning = false,
    onConfirm,
    onSecondary,
    onCancel
}: StudioConfirmModalProps) {
    const dialogRef = useDialogFocus<HTMLDivElement>(isOpen);
    const titleId = useId();
    const messageId = useId();
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                if (onCancel) onCancel();
            } else if (e.key === 'Enter' && !danger && !(e.target as Element | null)?.closest?.('button')) {
                // Enter on a button presses that button, Cancel included.
                e.preventDefault();
                if (onConfirm) onConfirm();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, danger, onConfirm, onCancel]);

    if (!isOpen) return null;

    return (
        <div
            ref={dialogRef}
            className="studio-confirm-modal fixed inset-0 z-[100] flex items-center justify-center bg-stone-950/40 backdrop-blur-md p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={message ? messageId : undefined}
        >
            <div className="glass-modal w-full max-w-md rounded-2xl p-6 shadow-2xl border border-edge bg-surface flex flex-col space-y-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                        <h3 id={titleId} className="text-lg font-serif font-bold text-ink-900 tracking-tight flex items-center gap-2">
                            {danger ? (
                                <AlertTriangle size={18} className="text-blush-600 shrink-0" />
                            ) : warning ? (
                                <AlertTriangle size={18} className="text-amber-500 shrink-0" />
                            ) : null}
                            {title}
                        </h3>
                        {message && (
                            <div id={messageId} className="text-xs text-ink-600 leading-relaxed font-sans whitespace-pre-line pt-1">
                                {message}
                            </div>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        className="text-ink-500 hover:text-ink-700 p-1.5 min-h-11 min-w-11 md:min-h-0 md:min-w-0 flex items-center justify-center rounded-lg hover:bg-wash transition-colors shrink-0"
                        aria-label="Close"
                    >
                        <X size={16} />
                    </button>
                </div>
                <div
                    className={`flex gap-2 pt-2 border-t border-edge ${
                        // Three buttons do not fit beside each other on a phone.
                        secondaryLabel && !isSecondaryDestructive
                            ? 'flex-col-reverse md:flex-row md:justify-end md:items-center'
                            : 'flex-wrap justify-end items-center'
                    }`}
                >
                    {isSecondaryDestructive && secondaryLabel && onSecondary && (
                        <button
                            type="button"
                            onClick={onSecondary}
                            className="mr-auto px-3.5 py-2 min-h-11 md:min-h-0 rounded-xl text-xs font-semibold text-blush-600 hover:bg-wash transition-colors"
                        >
                            {secondaryLabel}
                        </button>
                    )}
                    <button
                        type="button"
                        // A press on Enter by habit must not delete anything.
                        data-autofocus={danger || undefined}
                        onClick={onCancel}
                        className="px-3.5 py-2 min-h-11 md:min-h-0 rounded-xl text-xs font-semibold text-ink-600 hover:text-ink-900 hover:bg-wash transition-colors"
                    >
                        {cancelLabel}
                    </button>
                    {!isSecondaryDestructive && secondaryLabel && onSecondary && (
                        <button
                            type="button"
                            onClick={onSecondary}
                            className="px-3.5 py-2 min-h-11 md:min-h-0 rounded-xl text-xs font-semibold text-ink-800 bg-surface hover:bg-wash border border-edge-strong transition-colors shadow-2xs"
                        >
                            {secondaryLabel}
                        </button>
                    )}
                    <button
                        type="button"
                        data-autofocus={!danger || undefined}
                        onClick={onConfirm}
                        className={`px-4 py-2 min-h-11 md:min-h-0 rounded-xl text-xs font-bold shadow-sm transition-all flex items-center justify-center gap-1.5 ${
                            danger
                                ? 'text-white bg-rose-600 hover:bg-rose-700 active:scale-95'
                                : 'text-btn-ink bg-btn hover:bg-btn-hover active:scale-95'
                        }`}
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
