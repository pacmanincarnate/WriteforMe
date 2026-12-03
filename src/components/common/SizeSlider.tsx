/**
 * @module components/common/SizeSlider
 * A labelled size slider: the name, the value it is at, and a way back to the default once it
 * has moved. With `applyOnRelease` the number follows the thumb but `onChange` waits until the
 * thumb is let go (or a key comes up), for a size that would otherwise move the page under the
 * drag.
 */

import React, { useId, useState } from 'react';

export interface SizeSliderProps {
    label: string;
    value: number;
    range: { min: number; max: number; step: number; default: number };
    format: (value: number) => string;
    onChange: (next: number) => void;
    applyOnRelease?: boolean;
}

export const SizeSlider: React.FC<SizeSliderProps> = ({
    label,
    value,
    range,
    format,
    onChange,
    applyOnRelease = false
}) => {
    const id = useId();
    const [moving, setMoving] = useState<number | null>(null);

    const shown = moving ?? value;
    const commit = (next: number) => {
        setMoving(null);
        if (next !== value) onChange(next);
    };
    const move = (next: number) => (applyOnRelease ? setMoving(next) : commit(next));
    const release = () => {
        if (moving !== null) commit(moving);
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
                            className="-my-3 py-3 text-xs font-semibold text-ink-500 hover:text-ink-900 underline underline-offset-2 cursor-pointer"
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
                onPointerUp={release}
                onKeyUp={release}
                onBlur={release}
                className="block w-full h-11 -my-2.5 accent-[#C9A96E] cursor-pointer"
            />
        </div>
    );
};
