/**
 * @module components/common/SettingSlider
 * The slider of a size setting, at the right of a `SettingRow`, with the value it is at and a way
 * back to the default once it has moved. With `applyOnRelease` the number follows the thumb but
 * `onChange` waits until the thumb is let go (or a key comes up), for a size that would otherwise
 * move the page under the drag.
 */

import { useId, useRef, useState } from 'react';
import { useSettingHelp } from './SettingRow';

export interface SettingSliderProps {
    /** What is being sized, for screen readers. Not shown. */
    name: string;
    value: number;
    range: { min: number; max: number; step: number; default: number };
    format: (value: number) => string;
    onChange: (next: number) => void;
    applyOnRelease?: boolean;
}

export function SettingSlider(props: SettingSliderProps) {
    const { name, value, range, format, onChange, applyOnRelease = false } = props;
    const id = useId();
    const help = useSettingHelp();
    const slider = useRef<HTMLInputElement>(null);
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

    // On a phone the slider takes the line under the name, the value and the reset.
    return (
        <>
            {/* Its place is kept while it is hidden, so the thumb does not move under the drag. */}
            <button
                type="button"
                onClick={() => {
                    commit(range.default);
                    // The button hides, so the keyboard goes to what it belongs to.
                    slider.current?.focus({ preventScroll: true });
                }}
                aria-label={`Reset ${name.toLowerCase()}`}
                className={`min-h-11 md:min-h-[2.25rem] px-1 text-xs font-semibold text-ink-600 hover:text-ink-900 underline underline-offset-2 cursor-pointer ${
                    shown === range.default ? 'invisible' : ''
                }`}
            >
                Reset
            </button>
            <input
                ref={slider}
                id={id}
                type="range"
                aria-label={name}
                aria-describedby={help}
                min={range.min}
                max={range.max}
                step={range.step}
                value={shown}
                aria-valuetext={format(shown)}
                onChange={(e) => move(Number(e.target.value))}
                onPointerUp={release}
                onKeyUp={release}
                onBlur={release}
                className="max-sm:order-last max-sm:-mt-4 max-sm:-mb-2 w-full sm:w-52 h-11 md:h-9 accent-gold-ink cursor-pointer"
            />
            <output
                htmlFor={id}
                className="min-w-9 shrink-0 whitespace-nowrap text-right tabular-nums text-xs font-semibold text-ink-800"
            >
                {format(shown)}
            </output>
        </>
    );
}
