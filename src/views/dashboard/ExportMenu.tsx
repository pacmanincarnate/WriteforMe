/**
 * @module views/dashboard/ExportMenu
 * The Overview's one Export button: a menu of every form the story can be saved in. The menu is
 * as wide as the button, so it cannot leave the page sideways, and opens upward when there is
 * no room under it.
 */

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Download, Loader2 } from '@/components';

export interface ExportMenuItem {
    id: string;
    label: string;
    onSelect: () => void | Promise<void>;
    disabled?: boolean;
    /** This export is being built: its row spins and cannot be picked again. */
    busy?: boolean;
    testId?: string;
}

export interface ExportMenuProps {
    items: ExportMenuItem[];
}

export function ExportMenu({ items }: ExportMenuProps) {
    const busy = items.some((item) => item.busy);
    const [isOpen, setIsOpen] = useState(false);
    const [opensUp, setOpensUp] = useState(false);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);

    const menuItems = (): HTMLButtonElement[] =>
        Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []).filter(
            (item) => !item.disabled
        );

    useLayoutEffect(() => {
        if (!isOpen || !rootRef.current || !menuRef.current) return;
        const trigger = rootRef.current.getBoundingClientRect();
        const needed = menuRef.current.offsetHeight + 16;
        const below = (window.innerHeight || 0) - trigger.bottom;
        setOpensUp(below < needed && trigger.top > below);
        menuItems()[0]?.focus();
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        const onPointerDown = (event: MouseEvent | TouchEvent): void => {
            if (rootRef.current && !rootRef.current.contains(event.target as Node)) setIsOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('touchstart', onPointerDown, { passive: true });
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('touchstart', onPointerDown);
        };
    }, [isOpen]);

    const close = (returnFocus: boolean): void => {
        setIsOpen(false);
        if (returnFocus) triggerRef.current?.focus();
    };

    const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        const list = menuItems();
        const at = list.indexOf(document.activeElement as HTMLButtonElement);
        const move = (index: number): void => {
            event.preventDefault();
            list[(index + list.length) % list.length]?.focus();
        };
        if (event.key === 'Escape') {
            event.preventDefault();
            close(true);
        } else if (event.key === 'Tab') setIsOpen(false);
        else if (event.key === 'ArrowDown') move(at + 1);
        else if (event.key === 'ArrowUp') move(at - 1);
        else if (event.key === 'Home') move(0);
        else if (event.key === 'End') move(list.length - 1);
    };

    return (
        <div ref={rootRef} className="relative">
            <button
                ref={triggerRef}
                type="button"
                onClick={() => setIsOpen((open) => !open)}
                onKeyDown={(event) => {
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        setIsOpen(true);
                    }
                }}
                aria-busy={busy || undefined}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                data-testid="export-menu-trigger"
                className="w-full min-h-[2.75rem] px-3 rounded-xl bg-surface hover:bg-lift border border-edge-strong hover:border-gold/50 text-ink-800 font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-2xs cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
            >
                {busy ? (
                    <Loader2 size={14} className="animate-spin text-gold-ink" />
                ) : (
                    <Download size={14} className="text-gold-ink" />
                )}
                <span>Export</span>
                <ChevronDown
                    size={13}
                    className={`text-ink-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                />
            </button>

            {isOpen && (
                <div
                    ref={menuRef}
                    role="menu"
                    aria-label="Export"
                    data-testid="export-menu"
                    onKeyDown={onMenuKeyDown}
                    className={`absolute inset-x-0 ${
                        opensUp ? 'bottom-full mb-2' : 'top-full mt-2'
                    } z-50 rounded-2xl border border-edge-strong bg-surface shadow-2xl p-1.5 animate-fade-in`}
                >
                    {items.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            disabled={item.disabled || item.busy}
                            data-testid={item.testId}
                            onClick={() => {
                                close(true);
                                void item.onSelect();
                            }}
                            className="w-full min-h-[2.75rem] px-3 rounded-xl flex items-center justify-between gap-2.5 text-left text-sm font-semibold text-ink-800 hover:bg-wash outline-none focus-visible:bg-wash focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
                        >
                            <span>{item.label}</span>
                            {item.busy && (
                                <Loader2 size={14} className="animate-spin text-gold-ink shrink-0" />
                            )}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
