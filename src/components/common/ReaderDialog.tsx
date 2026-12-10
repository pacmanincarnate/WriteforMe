/**
 * @module components/common/ReaderDialog
 * The frame every "read one thing at full size" view shares: a large dialog (full screen on a
 * phone) with a title, previous/next arrows and a close button. Escape closes it, the arrow
 * keys step, and focus goes back to whatever opened it. The character and scene readers fill it.
 */

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from '@/components/icons';

export interface ReaderDialogProps {
    /** Class on the outermost element, so tests and styles can find this reader. */
    className?: string;
    /** What assistive tech calls the dialog. */
    label: string;
    /** What the arrows step through, e.g. "character": names them "Previous character". */
    noun: string;
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    /** Sits before the title, e.g. a portrait thumbnail or a scene number. */
    lead?: React.ReactNode;
    onClose: () => void;
    /** Moves to the previous (-1) or next (1) item. Leave out to hide the arrows. */
    onStep?: (delta: -1 | 1) => void;
    hasPrevious?: boolean;
    hasNext?: boolean;
    /**
     * Something drawn over the reader (a full-size picture) gets the keys first. Return true
     * when the key was used, so the reader neither closes nor steps.
     */
    onKeyFirst?: (key: string) => boolean;
    /** A few controls, not a page to read: on a wide screen the panel is as tall as they are. */
    compact?: boolean;
    /** A fixed row under the header, e.g. tabs. */
    bar?: React.ReactNode;
    /** A fixed row at the bottom for the reader's actions. */
    footer?: React.ReactNode;
    /** Drawn over the dialog, inside its root, e.g. the full-size picture. */
    overlay?: React.ReactNode;
    children: React.ReactNode;
}

export const READER_ICON_BUTTON =
    'w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-ink-600 hover:text-ink-900 hover:bg-wash transition-colors disabled:opacity-30 disabled:pointer-events-none';

const isTyping = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement &&
    (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
        target.getAttribute('role') === 'combobox');

export function ReaderDialog({
    className = '',
    label,
    noun,
    title,
    subtitle,
    lead,
    onClose,
    onStep,
    hasPrevious = true,
    hasNext = true,
    onKeyFirst,
    compact = false,
    bar,
    footer,
    overlay,
    children
}: ReaderDialogProps) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const closeRef = useRef<HTMLButtonElement | null>(null);

    // Focus moves into the dialog and goes back to whatever opened it.
    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null;
        closeRef.current?.focus();
        return () => opener?.focus?.();
    }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            // Keys pressed in something stacked above the reader (the edit modal) are not ours.
            const target = e.target instanceof HTMLElement ? e.target : null;
            const outside =
                target && target !== document.body && !rootRef.current?.contains(target);
            if (outside || e.defaultPrevented) return;
            // Escape still closes from a menu; a text field keeps it for itself.
            const escapeFromMenu = e.key === 'Escape' && target?.tagName === 'SELECT';
            if (e.key !== 'Tab' && !escapeFromMenu && (isTyping(target) || onKeyFirst?.(e.key)))
                return;
            // Tab stays inside the dialog: the page behind it is not reachable while it is open.
            if (e.key === 'Tab' && rootRef.current) {
                const stops = Array.from(
                    rootRef.current.querySelectorAll<HTMLElement>(
                        'button:not(:disabled), input, select, textarea, a[href], [tabindex="0"]'
                    )
                );
                const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
                const inside = rootRef.current.contains(document.activeElement);
                if (stops.length && (!inside || document.activeElement === edge)) {
                    e.preventDefault();
                    (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
                }
                return;
            }
            if (e.key === 'Escape') onClose();
            if (target?.getAttribute('role') === 'tab') return;
            if (e.key === 'ArrowLeft' && hasPrevious) onStep?.(-1);
            if (e.key === 'ArrowRight' && hasNext) onStep?.(1);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, onStep, hasPrevious, hasNext, onKeyFirst]);

    // Portalled to the body: the page column is a containing block, so `fixed` would stop at it.
    return createPortal(
        <div
            ref={rootRef}
            className={`${className} fixed inset-0 z-50 flex items-center justify-center bg-stone-950/75 md:p-6`}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            {/* Only the panel moves. A blurred, animated backdrop redraws the whole page behind it
                on every frame, which made opening stutter on a long outline. */}
            <div
                className={`animate-fade-in bg-surface w-full h-full md:rounded-2xl md:border md:border-edge shadow-xl flex flex-col overflow-hidden ${
                    compact ? 'md:h-auto md:max-h-full md:max-w-xl' : 'md:max-w-5xl'
                }`}
            >
                <header className="flex items-center gap-3 px-4 md:px-6 py-3 border-b border-edge">
                    {lead}
                    <div className="min-w-0 flex-1">
                        <h2 className="font-serif font-bold text-lg leading-snug text-ink-900 line-clamp-2 md:line-clamp-1 break-words">
                            {title}
                        </h2>
                        {subtitle && <p className="text-xs text-ink-500 truncate">{subtitle}</p>}
                    </div>
                    {onStep && (
                        <>
                            <button
                                type="button"
                                className={READER_ICON_BUTTON}
                                aria-label={`Previous ${noun}`}
                                disabled={!hasPrevious}
                                onClick={() => onStep(-1)}
                            >
                                <ChevronLeft size={18} />
                            </button>
                            <button
                                type="button"
                                className={READER_ICON_BUTTON}
                                aria-label={`Next ${noun}`}
                                disabled={!hasNext}
                                onClick={() => onStep(1)}
                            >
                                <ChevronRight size={18} />
                            </button>
                        </>
                    )}
                    <button
                        ref={closeRef}
                        type="button"
                        className={`${READER_ICON_BUTTON} ml-2`}
                        aria-label="Close"
                        onClick={onClose}
                    >
                        <X size={18} />
                    </button>
                </header>
                {bar}
                <div className="flex-1 min-h-0 flex">{children}</div>
                {footer}
            </div>
            {overlay}
        </div>,
        document.body
    );
}
