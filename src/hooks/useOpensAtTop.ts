/**
 * @module hooks/useOpensAtTop
 * All screens share one scrolling element, so a new one would open as far down as the last was left.
 */

import { useLayoutEffect, type RefObject } from 'react';

/** Goes to the top when `place` changes. Runs before anything the new screen scrolls to itself. */
export function useOpensAtTop(scroller: RefObject<HTMLElement>, place: string): void {
    useLayoutEffect(() => {
        if (scroller.current) scroller.current.scrollTop = 0;
    }, [place]);
}
