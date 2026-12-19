/**
 * @module views/setup/ContentDialSelect
 * The content dial preset of a new story, as one menu.
 */

import { ChevronDown } from '@/components';
import {
    CONTENT_DIAL_TITLE,
    CONTENT_LEVELS,
    CONTENT_PRESETS,
    type ContentPreset
} from '@/domain/story';

export interface ContentDialSelectProps {
    /** A preset, or '' for a story without a dial. */
    value: string;
    onChange: (preset: string) => void;
}

export function ContentDialSelect({ value, onChange }: ContentDialSelectProps) {
    return (
        <div className="mb-4 relative">
            <div className="absolute right-3.5 top-3.5 text-ink-400 pointer-events-none">
                <ChevronDown size={15} />
            </div>
            <select
                aria-label={CONTENT_DIAL_TITLE}
                className="w-full bg-surface border border-edge-strong rounded-xl p-3.5 pr-10 text-xs text-ink-700 focus:border-gold outline-none appearance-none cursor-pointer hover:bg-lift transition-colors shadow-2xs font-medium"
                value={value}
                onChange={(e) => onChange(e.target.value)}
            >
                <option value="">{CONTENT_DIAL_TITLE}: not set</option>
                {(Object.keys(CONTENT_PRESETS) as ContentPreset[]).map((preset) => (
                    <option key={preset} value={preset}>
                        {CONTENT_DIAL_TITLE}: {CONTENT_LEVELS[CONTENT_PRESETS[preset]]}
                    </option>
                ))}
            </select>
        </div>
    );
}
