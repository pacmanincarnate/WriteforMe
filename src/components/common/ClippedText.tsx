/**
 * @module components/common/ClippedText
 * Text that ends in an ellipsis when it does not fit in one line (or two, with `lines={2}`). While
 * it is cut short, hovering shows the whole text and a click, tap or Enter unfolds it in place;
 * text that fits is plain text.
 */

import React, { useEffect, useRef, useState } from 'react';

export interface ClippedTextProps {
    text: string;
    /** Lines the text may take before it is cut. */
    lines?: 1 | 2;
    className?: string;
}

export function ClippedText({ text, lines = 1, className = '' }: ClippedTextProps) {
    const ref = useRef<HTMLSpanElement | null>(null);
    const [isClipped, setIsClipped] = useState(false);
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        const el = ref.current;
        if (!el || isOpen) return;
        const measure = () =>
            setIsClipped(
                el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1
            );
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [text, lines, isOpen]);

    const folded = lines === 2 ? 'line-clamp-2 break-words' : 'truncate';
    const layout = isOpen ? 'whitespace-normal break-words' : folded;
    if (!isClipped && !isOpen) {
        return (
            <span ref={ref} className={`min-w-0 ${layout} ${className}`}>
                {text}
            </span>
        );
    }
    return (
        <span
            ref={ref}
            role="button"
            tabIndex={0}
            aria-expanded={isOpen}
            title={isOpen ? undefined : text}
            onClick={() => setIsOpen((open) => !open)}
            onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                setIsOpen((open) => !open);
            }}
            className={`min-w-0 -my-1 py-1 cursor-default rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gold-ink ${layout} ${className}`}
        >
            {text}
        </span>
    );
}
