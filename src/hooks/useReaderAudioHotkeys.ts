/**
 * @module hooks/useReaderAudioHotkeys
 * Keyboard control of the Reading Room's audio player. Mounted by the player, so the keys
 * only mean audio while the player is open; otherwise they turn pages as before.
 */

import { useEffect, useRef } from 'react';
import { readerAudioActionForKey, type ReaderAudioAction } from '@/domain/audio';

function isTypingTarget(el: HTMLElement | null): boolean {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function pressableOf(el: EventTarget | null): Element | null {
    return el instanceof Element ? el.closest('button, a[href], [role="button"]') : null;
}

/** An action without a handler leaves its key to the page. */
export function useReaderAudioHotkeys(
    handlers: Partial<Record<ReaderAudioAction, () => void>>
): void {
    const handlersRef = useRef(handlers);
    handlersRef.current = handlers;
    /** The button the pointer last pressed: it holds focus, but nobody tabbed to it. */
    const clickedRef = useRef<Element | null>(null);

    useEffect(() => {
        const onPointerDown = (e: Event): void => {
            clickedRef.current = pressableOf(e.target);
        };
        const onKeyDown = (e: KeyboardEvent): void => {
            if (e.key === 'Tab') clickedRef.current = null;
            if (e.defaultPrevented) return;
            const action = readerAudioActionForKey(e);
            const run = action ? handlersRef.current[action] : undefined;
            if (!action || !run) return;
            const target = e.target as HTMLElement | null;
            if (isTypingTarget(target)) return;
            const pressable = action === 'toggle' ? pressableOf(target) : null;
            if (pressable && pressable !== clickedRef.current) {
                // Someone tabbing through the buttons presses the one they are on, and that
                // press must not turn the page as well.
                e.stopPropagation();
                return;
            }
            // A button that only holds focus from a click must not swallow Space.
            if (pressable) target?.blur();
            // Capture phase, so the page-turn handler never sees a key the player took.
            e.preventDefault();
            e.stopPropagation();
            if (e.repeat) return;
            run();
        };
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('pointerdown', onPointerDown, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('pointerdown', onPointerDown, true);
        };
    }, []);
}
