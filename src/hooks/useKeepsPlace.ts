/**
 * @module hooks/useKeepsPlace
 * Keeps the keyboard where it was when a pressed button gives way to the progress it started.
 */

import { useEffect, useRef } from 'react';

export function useKeepsPlace(isReplaced: boolean) {
    /** Goes on the element around both, with `tabIndex={-1}`. */
    const placeRef = useRef<HTMLDivElement>(null);
    const wasPressed = useRef(false);
    useEffect(() => {
        if (!isReplaced || !wasPressed.current) return;
        wasPressed.current = false;
        if (document.activeElement === document.body) placeRef.current?.focus({ preventScroll: true });
    }, [isReplaced]);
    return {
        placeRef,
        notePress: () => {
            wasPressed.current = true;
        }
    };
}
