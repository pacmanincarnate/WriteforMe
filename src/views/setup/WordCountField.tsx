/**
 * @module views/setup/WordCountField
 * The book's length in words, typed freely: it is only brought into range when the author is done.
 */

import { useEffect, useState } from 'react';
import { LENGTH_CONTROL } from '@/domain/story';

const MAX_TARGET_WORDS = 500_000;

export interface WordCountFieldProps {
    value: number;
    onChange: (words: number) => void;
}

export function WordCountField({ value, onChange }: WordCountFieldProps) {
    const [text, setText] = useState(String(value));
    useEffect(() => setText(String(value)), [value]);

    const finish = (): void => {
        const asked = parseInt(text, 10) || value;
        const words = Math.min(MAX_TARGET_WORDS, Math.max(LENGTH_CONTROL.MIN_TARGET_WORDS, asked));
        setText(String(words));
        onChange(words);
    };
    return (
        <label className="flex shrink-0 items-center gap-2 text-sm text-ink-700">
            <input
                type="number"
                inputMode="numeric"
                min={LENGTH_CONTROL.MIN_TARGET_WORDS}
                max={MAX_TARGET_WORDS}
                step="any"
                value={text}
                onChange={(e) => {
                    setText(e.target.value);
                    const words = parseInt(e.target.value, 10);
                    // Kept while typing too, so starting the story without leaving the field uses it.
                    if (words >= LENGTH_CONTROL.MIN_TARGET_WORDS && words <= MAX_TARGET_WORDS)
                        onChange(words);
                }}
                onBlur={finish}
                aria-label="Length in words"
                className="w-28 bg-surface border border-edge-strong rounded-xl min-h-11 p-3 text-sm max-md:text-base text-ink-900 tabular-nums focus:border-gold outline-none shadow-2xs"
            />
            words
        </label>
    );
}
