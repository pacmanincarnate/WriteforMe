/**
 * @module hooks/useMenuDismiss
 * Escape and a press anywhere else close an open menu, and do nothing more: Escape does not also
 * leave the page, and a press on the page being read does not also turn it.
 */

import { useEffect, useRef, type RefObject } from 'react';

export interface MenuDismissOptions {
    isOpen: boolean;
    /** The menu with the button that opens it. That button has `aria-expanded`. */
    menuRef: RefObject<HTMLElement | null>;
    close: () => void;
    /** Presses inside this only close the menu; anything else outside works as well. */
    quietZone?: string;
}

export function useMenuDismiss({ isOpen, menuRef, close, quietZone }: MenuDismissOptions): void {
    const closeRef = useRef(close);
    closeRef.current = close;

    useEffect(() => {
        if (!isOpen) return undefined;
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            menuRef.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
            closeRef.current();
        };
        const onClick = (event: MouseEvent): void => {
            const target = event.target;
            if (!(target instanceof Element) || !target.isConnected || menuRef.current?.contains(target))
                return;
            if (quietZone && target.closest(quietZone)) {
                event.preventDefault();
                event.stopPropagation();
            }
            closeRef.current();
        };
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('click', onClick, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('click', onClick, true);
        };
    }, [isOpen, menuRef, quietZone]);
}
