/**
 * @module views/writer/SelectionEcho
 * Keeps a text box's selection visible while the box does not have focus. Browsers stop drawing
 * a selection the moment another field is clicked, so selecting a passage and then typing how to
 * rewrite it looked as if the selection had been lost (it had not). This is a copy of the box's
 * text laid exactly under it, invisible except for a mark where the selection is.
 *
 * Give it the same className as the text box (font, padding, border, background) and make the
 * text box itself `relative bg-transparent`, inside a `relative` wrapper.
 */

import React, { useEffect, useRef, useState } from 'react';

export interface SelectionEchoProps {
    boxRef: React.RefObject<HTMLTextAreaElement | null>;
    text: string;
    className: string;
}

export const SelectionEcho: React.FC<SelectionEchoProps> = ({ boxRef, text, className }) => {
    const echoRef = useRef<HTMLDivElement | null>(null);
    const [held, setHeld] = useState<{ start: number; end: number; text: string } | null>(null);

    useEffect(() => {
        const box = boxRef.current;
        if (!box) return;
        const follow = (): void => {
            if (echoRef.current) echoRef.current.scrollTop = box.scrollTop;
        };
        const onBlur = (): void => {
            // Form fields can be given their own type size (phones enlarge them so the page does
            // not zoom), so the copy takes the box's real size rather than trusting the classes.
            const echo = echoRef.current;
            if (echo) {
                const real = getComputedStyle(box);
                echo.style.fontSize = real.fontSize;
                echo.style.lineHeight = real.lineHeight;
            }
            const start = box.selectionStart ?? 0;
            const end = box.selectionEnd ?? 0;
            setHeld(end > start ? { start, end, text: box.value } : null);
        };
        const onFocus = (): void => setHeld(null);
        box.addEventListener('blur', onBlur);
        box.addEventListener('focus', onFocus);
        box.addEventListener('scroll', follow);
        return () => {
            box.removeEventListener('blur', onBlur);
            box.removeEventListener('focus', onFocus);
            box.removeEventListener('scroll', follow);
        };
    }, [boxRef]);

    // The mark belongs to the text it was made in: once the text changes it points at nothing.
    const mark = held && held.text === text ? held : null;
    useEffect(() => {
        if (mark && echoRef.current && boxRef.current) echoRef.current.scrollTop = boxRef.current.scrollTop;
    }, [mark, boxRef]);

    return (
        <div
            ref={echoRef}
            aria-hidden="true"
            data-testid="selection-echo"
            className={`${className} absolute inset-0 pointer-events-none select-none overflow-y-auto whitespace-pre-wrap break-words !text-transparent`}
        >
            {mark ? (
                <>
                    {text.slice(0, mark.start)}
                    <mark className="selection-echo-mark">{text.slice(mark.start, mark.end)}</mark>
                    {text.slice(mark.end)}
                </>
            ) : (
                text
            )}
            {'​'}
        </div>
    );
};
