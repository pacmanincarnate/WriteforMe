/**
 * @module hooks/useDialogFocus
 * Keyboard focus for a dialog: it moves in when the dialog opens, Tab stays inside, and it goes
 * back to where it was when the dialog closes. Of dialogs on top of each other, the last one opened
 * has the keyboard.
 */

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
    'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openDialogs: HTMLElement[] = [];

/** Attach the ref to the dialog. The element with `data-autofocus` gets the focus first. */
export function useDialogFocus<T extends HTMLElement>(isOpen: boolean): RefObject<T> {
    const dialogRef = useRef<T>(null);
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!isOpen || !dialog) return;
        const before = document.activeElement as HTMLElement | null;
        openDialogs.push(dialog);
        const focusable = (): HTMLElement[] => Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
        (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? focusable()[0])?.focus();

        const keepInside = (event: KeyboardEvent) => {
            if (event.key !== 'Tab' || openDialogs[openDialogs.length - 1] !== dialog) return;
            const items = focusable();
            if (items.length === 0) return;
            const [first, last] = [items[0], items[items.length - 1]];
            const active = document.activeElement;
            const isOutside = !dialog.contains(active);
            if (event.shiftKey ? active === first || isOutside : active === last || isOutside) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            }
        };
        document.addEventListener('keydown', keepInside);
        return () => {
            document.removeEventListener('keydown', keepInside);
            openDialogs.splice(openDialogs.indexOf(dialog), 1);
            if (before?.isConnected) before.focus();
        };
    }, [isOpen]);
    return dialogRef;
}
