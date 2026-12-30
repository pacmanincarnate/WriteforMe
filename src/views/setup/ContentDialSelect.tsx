/**
 * @module views/setup/ContentDialSelect
 * The content dial preset of a new story, as one menu.
 */

import { MenuField } from '@/components';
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
        <MenuField name={CONTENT_DIAL_TITLE} value={value} onChange={onChange}>
            <option value="">{CONTENT_DIAL_TITLE}: not set</option>
            {(Object.keys(CONTENT_PRESETS) as ContentPreset[]).map((preset) => (
                <option key={preset} value={preset}>
                    {CONTENT_DIAL_TITLE}: {CONTENT_LEVELS[CONTENT_PRESETS[preset]]}
                </option>
            ))}
        </MenuField>
    );
}
