/**
 * @module components/cards/SceneLensSelect
 * Picks the narrative lens a scene is written through, in the scene reader.
 */

import { useRef } from 'react';
import { STORAGE_KEYS, groupNarrativeModesForSelect, lensLabel, resolveNarrativeModeId } from '@/config';
import { useSettingsStore } from '@/stores';

export interface SceneLensSelectProps {
    value?: string;
    modes: Record<string, unknown>;
    /** False while lenses are switched off for generation: the choice is kept, and they can be turned on here. */
    enabled?: boolean;
    onChange: (mode: string) => void;
}

export function SceneLensSelect({
    value,
    modes,
    enabled = true,
    onChange
}: SceneLensSelectProps) {
    const selectRef = useRef<HTMLSelectElement>(null);
    const updateSetting = useSettingsStore((state) => state.updateSetting);
    const resolvedLens = resolveNarrativeModeId(value || 'BASELINE_NEUTRAL', modes);
    const activeModeMeta = modes[resolvedLens] as { context?: string } | undefined;
    const { grouped, uncategorized, hasCategories } = groupNarrativeModesForSelect(modes);
    const hasMissingCurrent =
        Boolean(resolvedLens) && !Object.prototype.hasOwnProperty.call(modes, resolvedLens);
    return (
        <>
            <select
                ref={selectRef}
                value={resolvedLens}
                title={activeModeMeta?.context || undefined}
                aria-label="Lens"
                onChange={(e) => onChange(e.target.value)}
                className="max-w-full min-w-0 [field-sizing:content] outline-none cursor-pointer bg-transparent text-ink-900 text-sm rounded-md hover:bg-wash focus-visible:ring-1 focus-visible:ring-gold -ml-1"
            >
                {hasMissingCurrent && (
                    <option value={resolvedLens}>{lensLabel(resolvedLens)}</option>
                )}
                {hasCategories ? (
                    <>
                        {grouped.map((grp) => (
                            <optgroup key={grp.category} label={grp.category}>
                                {grp.keys.map((modeKey) => (
                                    <option key={modeKey} value={modeKey}>
                                        {lensLabel(modeKey)}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                        {uncategorized.length > 0 && (
                            <optgroup label="Your own">
                                {uncategorized.map((modeKey) => (
                                    <option key={modeKey} value={modeKey}>
                                        {lensLabel(modeKey)}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                    </>
                ) : (
                    Object.keys(modes).map((modeKey) => (
                        <option key={modeKey} value={modeKey}>
                            {lensLabel(modeKey)}
                        </option>
                    ))
                )}
            </select>
            {!enabled && resolvedLens !== 'BASELINE_NEUTRAL' && (
                <button
                    type="button"
                    onClick={() => {
                        updateSetting('enableNarrativeLenses', true, STORAGE_KEYS.enableNarrativeLensesV2);
                        // The button goes away once they are on.
                        selectRef.current?.focus();
                    }}
                    className="min-h-11 md:min-h-0 text-xs font-semibold text-gold-ink hover:underline cursor-pointer"
                >
                    Turn on lenses for all scenes
                </button>
            )}
        </>
    );
}
