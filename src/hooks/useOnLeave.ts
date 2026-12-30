/**
 * @module hooks/useOnLeave
 * Runs a last action for what is open when another one is opened or the page is left, so an
 * editor can keep what was typed in it.
 */

import { useEffect, useRef } from 'react';

/** `onLeave` is the one from the last render that still showed `key`. */
export function useOnLeave(key: string, onLeave: () => void): void {
    const latest = useRef(onLeave);
    // Cleanups run before this, so on the render that changes `key` they still see the old one.
    useEffect(() => {
        latest.current = onLeave;
    });
    useEffect(() => () => latest.current(), [key]);
}
