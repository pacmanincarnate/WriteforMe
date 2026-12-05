/**
 * @module components/cards/SceneLensSelect
 * Picks the narrative lens a scene is written through. Used on the scene card and in the scene
 * reader, so both list the same lenses in the same groups.
 */

import { groupNarrativeModesForSelect, resolveNarrativeModeId } from '@/config';

export interface SceneLensSelectProps {
    value?: string;
    modes: Record<string, unknown>;
    /** False while lenses are switched off for generation: the choice is kept but marked. */
    enabled?: boolean;
    onChange: (mode: string) => void;
    /** Reads as plain text beside other values (the reader), not as a boxed code (the card). */
    plain?: boolean;
}

/** `ENVIRONMENTAL_IMMERSION` as the card shows it, or as words for the reader. */
export function lensLabel(mode: string, plain = false): string {
    const words = mode.replace(/_/g, ' ');
    return plain ? words.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : words;
}

export function SceneLensSelect({
    value,
    modes,
    enabled = true,
    onChange,
    plain = false
}: SceneLensSelectProps) {
    const resolvedLens = resolveNarrativeModeId(value || 'BASELINE_NEUTRAL', modes);
    const activeModeMeta = modes[resolvedLens] as { context?: string } | undefined;
    const { grouped, uncategorized, hasCategories } = groupNarrativeModesForSelect(modes);
    const hasMissingCurrent =
        Boolean(resolvedLens) && !Object.prototype.hasOwnProperty.call(modes, resolvedLens);
    return (
        <>
            <select
                value={resolvedLens}
                title={activeModeMeta?.context || undefined}
                aria-label="Lens"
                onChange={(e) => onChange(e.target.value)}
                className={`max-w-full min-w-0 outline-none cursor-pointer ${
                    plain
                        ? 'bg-transparent text-ink-900 text-sm rounded-md hover:bg-wash focus-visible:ring-1 focus-visible:ring-gold -ml-1'
                        : 'bg-surface border border-edge-strong text-ink-800 rounded px-2.5 py-0.5 text-xs font-mono focus:border-gold'
                }`}
            >
                {hasMissingCurrent && (
                    <option value={resolvedLens}>{lensLabel(resolvedLens, plain)}</option>
                )}
                {hasCategories ? (
                    <>
                        {grouped.map((grp) => (
                            <optgroup key={grp.category} label={grp.category}>
                                {grp.keys.map((modeKey) => (
                                    <option key={modeKey} value={modeKey}>
                                        {lensLabel(modeKey, plain)}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                        {uncategorized.length > 0 && (
                            <optgroup label="Custom Modes">
                                {uncategorized.map((modeKey) => (
                                    <option key={modeKey} value={modeKey}>
                                        {lensLabel(modeKey, plain)}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                    </>
                ) : (
                    Object.keys(modes).map((modeKey) => (
                        <option key={modeKey} value={modeKey}>
                            {lensLabel(modeKey, plain)}
                        </option>
                    ))
                )}
            </select>
            {!enabled && (
                <span
                    className="text-xs font-mono text-ink-400 italic bg-mist-100 px-1.5 py-0.5 rounded border border-edge"
                    title="Narrative lenses are temporarily disabled for generation in Settings / Writer header"
                >
                    bypassed
                </span>
            )}
        </>
    );
}
