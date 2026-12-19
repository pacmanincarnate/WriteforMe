/**
 * @module views/board/SaveFormButton
 * Keeps a shape made on the Story Board as one of the writer's own forms, so a new story can
 * start from it. Shown only while the story's form is a changed one that has no name yet.
 */
import { useEffect, useRef, useState } from 'react';
import { X } from '@/components';
import { STORY_FORM_TITLE } from '@/config';
import {
    CUSTOM_STORY_FORM_ID,
    SAVED_STORY_FORM_NAME_MAX_CHARS,
    editableStoryForm,
    formOf,
    withStoryForm
} from '@/domain/story';
import { saveStoryForm } from '@/services/storage';

export const SAVE_FORM_LABEL = `Save ${STORY_FORM_TITLE}`;
export const FORM_NAME_LABEL = 'Form Name';

export interface SaveFormButtonProps {
    story: unknown;
    setStory: (updater: (prev: never) => never) => void;
    showToast: (msg: string, type?: string) => void;
}

const BUTTON =
    'min-h-11 px-4 rounded-xl border border-edge-strong bg-surface text-xs font-bold text-ink-900 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer hover:bg-mist-100 disabled:opacity-50 disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-gold/50';

export function SaveFormButton({ story, setStory, showToast }: SaveFormButtonProps) {
    // The name is asked for in place: the button opens into a field.
    const [name, setName] = useState<string | null>(null);
    // Cancelling puts the keyboard back on the button the field opened from.
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const cancelled = useRef(false);
    useEffect(() => {
        if (name === null && cancelled.current) buttonRef.current?.focus();
        cancelled.current = false;
    }, [name]);
    const cancel = () => {
        cancelled.current = true;
        setName(null);
    };
    const form = formOf(story as object | null);
    if (form.id !== CUSTOM_STORY_FORM_ID) return null;
    const update = setStory as unknown as (updater: (prev: object) => object) => void;
    const save = () => {
        const saved = saveStoryForm(form, name || '');
        if (!saved) {
            showToast('This form could not be saved', 'error');
            return;
        }
        // The story keeps its fixed points; it now goes by the saved form's name.
        update((prev) =>
            withStoryForm(prev, { ...editableStoryForm(prev), id: saved.id, name: saved.name })
        );
        setName(null);
        showToast(`Saved \u201c${saved.name}\u201d for new stories`, 'success');
    };
    if (name === null) {
        return (
            <button
                type="button"
                ref={buttonRef}
                data-testid="board-save-form"
                onClick={() => setName('')}
                className={BUTTON}
            >
                {SAVE_FORM_LABEL}
            </button>
        );
    }
    return (
        <form
            className="flex items-center gap-2 min-w-0 flex-1 basis-40 sm:flex-none sm:basis-auto"
            onSubmit={(e) => {
                e.preventDefault();
                save();
            }}
        >
            <input
                autoFocus
                data-testid="board-form-name"
                aria-label={FORM_NAME_LABEL}
                placeholder={FORM_NAME_LABEL}
                value={name}
                maxLength={SAVED_STORY_FORM_NAME_MAX_CHARS}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Escape') cancel();
                }}
                className="min-h-11 min-w-0 flex-1 sm:w-48 bg-surface border border-edge-strong rounded-xl px-3 text-sm max-xl:text-base text-ink-900 focus:border-gold outline-none"
            />
            <button
                type="submit"
                data-testid="board-form-save"
                disabled={!name.trim()}
                className="min-h-11 px-4 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
            >
                Save
            </button>
            <button type="button" aria-label="Cancel" onClick={cancel} className={`${BUTTON} px-3`}>
                <X size={14} aria-hidden="true" />
            </button>
        </form>
    );
}
