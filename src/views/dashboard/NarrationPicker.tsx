/**
 * @module views/dashboard/NarrationPicker
 * Picks the point of view and tense a story is told in. Each is one of a few choices, so each
 * is a segmented bar where the label is the control.
 */

import React from 'react';
import { NARRATION_POV_OPTIONS, NARRATION_TENSE_OPTIONS, type ChoiceOption } from '@/config';
import { rememberNarration, storyNarration, type Narration } from '@/domain/story';

interface SegmentsProps {
    label: string;
    options: ChoiceOption[];
    value: string;
    onPick: (value: string) => void;
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** A radio group: one tab stop, arrow keys move the pick. Styled like the Writing mode bar above it. */
const Segments: React.FC<SegmentsProps> = ({ label, options, value, onPick }) => {
    const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const last = options.length - 1;
        const at = options.findIndex((option) => option.value === value);
        const to =
            event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? last
                  : event.key in STEP
                    ? (at + STEP[event.key] + options.length) % options.length
                    : -1;
        if (to < 0) return;
        event.preventDefault();
        (event.currentTarget.children[to] as HTMLElement | undefined)?.focus();
        if (to !== at) onPick(options[to].value);
    };
    return (
        <div
            role="radiogroup"
            aria-label={label}
            onKeyDown={onKeyDown}
            className="flex flex-wrap gap-1 bg-inset p-1 rounded-xl border border-edge"
        >
            {options.map((option) => {
                const selected = option.value === value;
                return (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => !selected && onPick(option.value)}
                        className={`flex-1 px-2 py-2 max-sm:min-h-11 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-all border outline-none focus-visible:ring-1 focus-visible:ring-gold ${
                            selected
                                ? 'bg-surface text-ink-900 shadow-2xs border-edge-strong'
                                : 'border-transparent text-ink-500 hover:text-ink-800'
                        }`}
                    >
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
};

export interface NarrationPickerProps {
    style: unknown;
    onChange: (change: Partial<Narration>) => void;
}

export const NarrationPicker: React.FC<NarrationPickerProps> = ({ style, onChange }) => {
    const { pov, tense } = storyNarration(style);
    const change = (next: Partial<Narration>) => {
        rememberNarration(next);
        onChange(next);
    };
    return (
        <div className="flex flex-col gap-1.5">
            <Segments
                label="Point of view"
                options={NARRATION_POV_OPTIONS}
                value={pov}
                onPick={(value) => change({ pov: value })}
            />
            <Segments
                label="Tense"
                options={NARRATION_TENSE_OPTIONS}
                value={tense}
                onPick={(value) => change({ tense: value })}
            />
        </div>
    );
};
