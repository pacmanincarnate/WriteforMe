/**
 * @module components/common/SizeSlider
 * A labelled size slider: the name, the value it is at, and a way back to the default once it
 * has moved. With `settleMs` the number follows the thumb but `onChange` waits until the thumb
 * rests, for a size that would otherwise move the page under the drag.
 */

import React, { useEffect, useId, useRef, useState } from 'react';

export interface SizeSliderProps {
    label: string;
    value: number;
    range: { min: number; max: number; step: number; default: number };
    format: (value: number) => string;
    onChange: (next: number) => void;
    settleMs?: number;
}

export const SizeSlider: React.FC<SizeSliderProps> = ({
    label,
    value,
    range,
    format,
    onChange,
    settleMs = 0
}) => {
    const id = useId();
    const [moving, setMoving] = useState<number | null>(null);
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);

    const shown = moving ?? value;
    const commit = (next: number) => {
        window.clearTimeout(timer.current);
        setMoving(null);
        onChange(next);
    };
    const move = (next: number) => {
        if (!settleMs) return commit(next);
        setMoving(next);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => commit(next), settleMs);
    };

    return (
        <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-3 mb-2">
                <label
                    htmlFor={id}
                    className="text-[0.625rem] font-bold text-ink-400 uppercase tracking-wider font-mono"
                >
                    {label}
                </label>
                <span className="flex items-baseline gap-3 whitespace-nowrap">
                    {shown !== range.default && (
                        <button
                            type="button"
                            onClick={() => commit(range.default)}
                            className="text-xs font-semibold text-ink-500 hover:text-ink-900 underline underline-offset-2 cursor-pointer"
                        >
                            Reset
                        </button>
                    )}
                    <output htmlFor={id} className="font-mono text-xs font-bold text-gold-ink tabular-nums">
                        {format(shown)}
                    </output>
                </span>
            </div>
            <input
                id={id}
                type="range"
                min={range.min}
                max={range.max}
                step={range.step}
                value={shown}
                aria-valuetext={format(shown)}
                onChange={(e) => move(Number(e.target.value))}
                className="block w-full h-6 accent-[#C9A96E] cursor-pointer"
            />
        </div>
    );
};
