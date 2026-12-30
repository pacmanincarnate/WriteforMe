/**
 * @module components/modals/EditModal
 * One field of the story as a text box, as tall as its text. Closing it with changes asks whether to save them.
 */

import { useEffect, useId, useState } from 'react';
import { X } from '@/components/icons';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { UnsavedQuestion } from './UnsavedQuestion';

const TEXT =
    '[grid-area:1/1] min-w-0 p-4 border font-sans text-sm leading-relaxed whitespace-pre-wrap break-words';

export interface EditModalProps {
    isOpen: boolean;
    title: string;
    value?: string;
    onConfirm: (nextValue: string) => void;
    onCancel: () => void;
}

export function EditModal({ isOpen, title, value = '', onConfirm, onCancel }: EditModalProps) {
    const [localValue, setLocalValue] = useState(value);
    const [isAsking, setIsAsking] = useState(false);
    const dialogRef = useDialogFocus<HTMLDivElement>(isOpen);
    const titleId = useId();

    useEffect(() => {
        setLocalValue(value);
        setIsAsking(false);
    }, [value, isOpen]);

    const close = () => (localValue === value ? onCancel() : setIsAsking(true));

    useEffect(() => {
        if (!isOpen || isAsking) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                close();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                onConfirm(localValue);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, isAsking, localValue, value, onConfirm, onCancel]);

    if (!isOpen) return null;

    return (
        <>
            <div
                className="fixed inset-0 z-[60] flex items-start justify-center bg-stone-950/75 px-4 pt-[7.5vh]"
                // Pressed, not clicked: selecting text and letting go outside the box is not closing it.
                onMouseDown={(e) => {
                    if (e.target === e.currentTarget) {
                        e.preventDefault();
                        close();
                    }
                }}
            >
                <div
                    ref={dialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    className="glass-modal w-full max-w-2xl rounded-2xl flex flex-col max-h-[85vh] overflow-hidden"
                >
                    <div className="p-4 border-b border-edge-soft flex justify-between items-center gap-3 bg-inset">
                        <h3 id={titleId} className="text-base font-bold text-ink-900 font-serif min-w-0 break-words">
                            {title}
                        </h3>
                        <button
                            type="button"
                            onClick={close}
                            className="text-ink-500 hover:text-ink-700 p-1.5 min-h-11 min-w-11 md:min-h-0 md:min-w-0 flex items-center justify-center rounded-lg hover:bg-wash transition-colors shrink-0"
                            aria-label="Close"
                        >
                            <X size={18} />
                        </button>
                    </div>
                    {/* The copy under the box gives it the height of its text, up to that of the dialog. */}
                    <div className="flex-1 min-h-0 p-4 overflow-hidden grid grid-rows-[minmax(0,1fr)] bg-surface">
                        <div aria-hidden="true" className={`field-copy ${TEXT} min-h-32 invisible border-transparent overflow-hidden`}>
                            {`${localValue}\n`}
                        </div>
                        <textarea
                            data-autofocus
                            aria-labelledby={titleId}
                            className={`${TEXT} min-h-0 w-full h-full bg-inset text-ink-900 rounded-xl border-edge-strong focus:border-gold focus:ring-1 focus:ring-gold outline-none resize-none`}
                            value={localValue}
                            onChange={(e) => setLocalValue(e.target.value)}
                        />
                    </div>
                    <div className="p-4 border-t border-edge-soft bg-inset flex justify-end gap-3">
                        <button
                            type="button"
                            onClick={close}
                            className="px-4 py-2 min-h-11 md:min-h-0 rounded-lg text-xs font-semibold text-ink-600 hover:text-ink-900 hover:bg-wash transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={() => onConfirm(localValue)}
                            title="Save (Ctrl+Enter)"
                            className="px-5 py-2 min-h-11 md:min-h-0 rounded-lg text-xs font-bold text-btn-ink bg-btn hover:bg-btn-hover shadow-md transition-all"
                        >
                            Save
                        </button>
                    </div>
                </div>
            </div>
            <UnsavedQuestion
                isOpen={isAsking}
                onSave={() => onConfirm(localValue)}
                onDiscard={onCancel}
                onKeepEditing={() => setIsAsking(false)}
            />
        </>
    );
}
