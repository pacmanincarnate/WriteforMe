/**
 * @module components/modals/StudioFormModal
 * Config-driven multi-field modal form supporting text/number inputs, textareas, and selects.
 */

import type React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { X } from '@/components/icons';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { UnsavedQuestion } from './UnsavedQuestion';

export type StudioFormFieldOption = string | { value: string; label: string };

export interface StudioFormField {
    key: string;
    label: string;
    type?: 'text' | 'textarea' | 'select' | string;
    defaultValue?: string;
    placeholder?: string;
    required?: boolean;
    rows?: number;
    helpText?: string;
    /** The rows of a menu, or what a text field suggests. */
    options?: StudioFormFieldOption[];
}

const asChoice = (option: StudioFormFieldOption) =>
    typeof option === 'object' ? option : { value: option, label: option };

export interface StudioFormModalProps {
    isOpen: boolean;
    title: string;
    subtitle?: string;
    fields?: StudioFormField[];
    submitLabel?: string;
    cancelLabel?: string;
    /** With a label, a button far left removes what the form edits. */
    removeLabel?: string;
    onRemove?: () => void;
    onSubmit?: (values: Record<string, string>) => void;
    onCancel?: () => void;
}

export function StudioFormModal({
    isOpen,
    title,
    subtitle,
    fields = [],
    submitLabel = 'Save',
    cancelLabel = 'Cancel',
    removeLabel,
    onRemove,
    onSubmit,
    onCancel
}: StudioFormModalProps) {
    const [values, setValues] = useState<Record<string, string>>({});
    const [isAsking, setIsAsking] = useState(false);
    const formRef = useRef<HTMLFormElement | null>(null);
    const dialogRef = useDialogFocus<HTMLDivElement>(isOpen);
    const titleId = useId();
    const isChanged = fields.some((f) => (values[f.key] ?? '') !== (f.defaultValue ?? ''));
    const close = () => (isChanged ? setIsAsking(true) : onCancel?.());

    useEffect(() => {
        if (!isOpen) return;
        const initial: Record<string, string> = {};
        fields.forEach((f) => {
            initial[f.key] = f.defaultValue !== undefined ? f.defaultValue : '';
        });
        setValues(initial);
        setIsAsking(false);
    }, [isOpen, fields]);

    useEffect(() => {
        if (!isOpen || isAsking) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            const targetTag = (e.target as HTMLElement | null)?.tagName ?? '';
            if (e.key === 'Escape') {
                e.preventDefault();
                close();
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !/^(TEXTAREA|BUTTON)$/.test(targetTag))) {
                e.preventDefault();
                // Through the form, so an empty required field is pointed out.
                formRef.current?.requestSubmit();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, isAsking, values, onSubmit, onCancel]);

    if (!isOpen) return null;

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (onSubmit) onSubmit(values);
    };

    const handleChange = (key: string, val: string) => {
        setValues((prev) => ({ ...prev, [key]: val }));
    };

    return (
        <div
            ref={dialogRef}
            className="studio-form-modal fixed inset-0 z-[100] flex items-center justify-center bg-stone-950/40 backdrop-blur-md p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
        >
            <form
                ref={formRef}
                onSubmit={handleSubmit}
                className="glass-modal w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl border border-edge bg-surface flex flex-col max-h-[90vh]"
            >
                <div className="p-5 border-b border-edge flex justify-between items-start">
                    <div>
                        <h3 id={titleId} className="text-xl font-serif font-bold text-ink-900 tracking-tight">{title}</h3>
                        {subtitle && (
                            <p className="text-xs text-ink-500 font-sans mt-0.5 leading-relaxed">{subtitle}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={close}
                        className="text-ink-500 hover:text-ink-700 p-1.5 min-h-11 min-w-11 md:min-h-0 md:min-w-0 flex items-center justify-center rounded-lg hover:bg-wash transition-colors shrink-0"
                        aria-label="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="flex-1 p-6 overflow-y-auto space-y-4">
                    {fields.map((f, idx) => {
                        const currentVal = values[f.key] !== undefined ? values[f.key] : '';
                        const choices = (f.options || []).map(asChoice);
                        return (
                            <div key={f.key || idx} className="space-y-1.5">
                                <label htmlFor={`${titleId}-${f.key}`} className="block text-xs font-semibold text-ink-700">
                                    {f.label}
                                    {f.required && <span className="text-blush-600 ml-1">*</span>}
                                </label>
                                {f.type === 'textarea' ? (
                                    <textarea
                                        id={`${titleId}-${f.key}`}
                                        data-autofocus={idx === 0 || undefined}
                                        rows={f.rows || 3}
                                        value={currentVal}
                                        placeholder={f.placeholder || ''}
                                        required={f.required}
                                        onChange={(e) => handleChange(f.key, e.target.value)}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-edge-strong bg-inset text-sm text-ink-900 focus:outline-none focus:border-gold transition-all font-sans placeholder:text-ink-400"
                                    />
                                ) : f.type === 'select' ? (
                                    <select
                                        id={`${titleId}-${f.key}`}
                                        data-autofocus={idx === 0 || undefined}
                                        value={currentVal}
                                        required={f.required}
                                        onChange={(e) => handleChange(f.key, e.target.value)}
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-edge-strong bg-inset text-sm text-ink-900 focus:outline-none focus:border-gold transition-all font-sans cursor-pointer"
                                    >
                                        {choices.map(({ value, label }, oIdx) => (
                                            <option key={oIdx} value={value}>
                                                {label}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <>
                                        <input
                                            id={`${titleId}-${f.key}`}
                                            data-autofocus={idx === 0 || undefined}
                                            type={f.type || 'text'}
                                            list={choices.length ? `${titleId}-${f.key}-choices` : undefined}
                                            // A suggestion is read by its label and saved as its value.
                                            value={choices.find(({ value }) => value === currentVal)?.label ?? currentVal}
                                            placeholder={f.placeholder || ''}
                                            required={f.required}
                                            onChange={({ target }) =>
                                                handleChange(
                                                    f.key,
                                                    choices.find(({ label }) => label === target.value)?.value ??
                                                        target.value
                                                )
                                            }
                                            className="w-full px-3.5 py-2.5 rounded-xl border border-edge-strong bg-inset text-sm text-ink-900 focus:outline-none focus:border-gold transition-all font-sans placeholder:text-ink-400"
                                        />
                                        {choices.length > 0 && (
                                            <datalist id={`${titleId}-${f.key}-choices`}>
                                                {choices.map(({ value, label }) => (
                                                    <option key={value} value={label} />
                                                ))}
                                            </datalist>
                                        )}
                                    </>
                                )}
                                {f.helpText && <p className="text-xs text-ink-400 mt-1">{f.helpText}</p>}
                            </div>
                        );
                    })}
                </div>

                <div className="p-4 border-t border-edge bg-inset/40 flex justify-end items-center gap-2.5">
                    {removeLabel && (
                        <button
                            type="button"
                            onClick={onRemove}
                            className="mr-auto px-4 py-2 min-h-11 md:min-h-0 rounded-xl text-xs font-semibold text-blush-700 hover:bg-blush-tint transition-colors"
                        >
                            {removeLabel}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={close}
                        className="px-4 py-2 min-h-11 md:min-h-0 rounded-xl text-xs font-semibold text-ink-600 hover:text-ink-900 hover:bg-wash transition-colors"
                    >
                        {cancelLabel}
                    </button>
                    <button
                        type="submit"
                        className="px-5 py-2 min-h-11 md:min-h-0 rounded-xl text-xs font-bold text-btn-ink bg-btn hover:bg-btn-hover shadow-sm transition-all active:scale-95"
                    >
                        {submitLabel}
                    </button>
                </div>
            </form>
            <UnsavedQuestion
                isOpen={isAsking}
                onSave={() => {
                    setIsAsking(false);
                    formRef.current?.requestSubmit();
                }}
                onDiscard={() => onCancel?.()}
                onKeepEditing={() => setIsAsking(false)}
            />
        </div>
    );
}
