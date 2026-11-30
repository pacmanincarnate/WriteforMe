/**
 * @module views/settings/ColorSchemePicker
 * Settings > Appearance: pick a colour scheme, follow the computer, or make one from four
 * colours. Rules and derived tokens are in `domain/appearance/palette`; see docs/COLOR_SCHEMES.md.
 */

import React, { useId, useState } from 'react';
import {
    COLOR_SCHEMES,
    COLOR_SCHEME_LABELS,
    CUSTOM_SCHEME,
    DARK_STARTING_PALETTE,
    LIGHT_STARTING_PALETTE,
    findColorScheme
} from '@/config';
import {
    MIN_ACCENT_CONTRAST,
    MIN_TEXT_CONTRAST,
    PALETTE_KEYS,
    isHex,
    isPalette,
    paletteReadability,
    paletteTokens,
    type Palette
} from '@/domain/appearance';
import { useSettingsStore } from '@/stores';

const SYSTEM = 'system';
const PALETTE_FIELD_LABELS: Record<keyof Palette, string> = {
    accent: 'Accent',
    background: 'Background',
    surface: 'Surface',
    text: 'Text'
};

interface Choice {
    id: string;
    label: string;
    /** A CSS background for the dot. */
    swatch: string;
}

function choices(customPalette: Palette | null): Choice[] {
    const light = findColorScheme('folio')?.swatch ?? '#FFFFFF';
    const dark = findColorScheme('atelier')?.swatch ?? '#1E1E22';
    return [
        {
            id: SYSTEM,
            label: COLOR_SCHEME_LABELS.system,
            swatch: `linear-gradient(90deg, ${light} 50%, ${dark} 50%)`
        },
        ...COLOR_SCHEMES.map(({ id, label, swatch }) => ({ id, label, swatch })),
        {
            id: CUSTOM_SCHEME,
            label: COLOR_SCHEME_LABELS.custom,
            swatch: customPalette
                ? customPalette.accent
                : 'conic-gradient(#C9706E, #C9A96E, #6EA98C, #6E8CC9, #A96EC9, #C9706E)'
        }
    ];
}

export const ColorSchemePicker: React.FC = () => {
    const name = useId();
    const colorScheme = useSettingsStore((s) => s.colorScheme);
    const followsSystem = useSettingsStore((s) => s.themeFollowsSystem);
    const customPalette = useSettingsStore((s) => s.customPalette);
    const setColorScheme = useSettingsStore((s) => s.setColorScheme);
    const setFollowsSystem = useSettingsStore((s) => s.setThemeFollowsSystem);
    const theme = useSettingsStore((s) => s.theme);
    const [editing, setEditing] = useState(false);
    const chosen = followsSystem ? SYSTEM : colorScheme;
    // Custom opens its editor; it only becomes the scheme once a palette has been applied.
    const pick = (id: string) => {
        setEditing(id === CUSTOM_SCHEME);
        if (id === SYSTEM) setFollowsSystem(true);
        else if (id !== CUSTOM_SCHEME || customPalette) setColorScheme(id);
    };
    const startingPalette =
        customPalette ??
        findColorScheme(colorScheme)?.palette ??
        (theme === 'dark' ? DARK_STARTING_PALETTE : LIGHT_STARTING_PALETTE);

    return (
        <div className="space-y-3">
            <div role="radiogroup" aria-label="Color scheme" className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {choices(customPalette).map((choice) => (
                    <label
                        key={choice.id}
                        className={`min-w-0 min-h-[2.75rem] pl-2.5 pr-3 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold ${
                            (editing ? choice.id === CUSTOM_SCHEME : chosen === choice.id)
                                ? 'bg-btn text-btn-ink border-transparent shadow-2xs'
                                : 'bg-mist-100 border-edge-strong text-ink-600 hover:text-ink-900'
                        }`}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={choice.id}
                            checked={editing ? choice.id === CUSTOM_SCHEME : chosen === choice.id}
                            onChange={() => pick(choice.id)}
                            onClick={() => choice.id === CUSTOM_SCHEME && pick(choice.id)}
                            className="sr-only"
                        />
                        <span
                            aria-hidden="true"
                            className="h-5 w-5 shrink-0 rounded-full border border-black/25 ring-1 ring-white/25"
                            style={{ background: choice.swatch }}
                        />
                        <span className="min-w-0 break-words">{choice.label}</span>
                    </label>
                ))}
            </div>
            {editing && <CustomPaletteEditor key={colorScheme} start={startingPalette} />}
        </div>
    );
};

/** Four colours, a line drawn with them, and Apply once they read. */
const CustomPaletteEditor: React.FC<{ start: Palette }> = ({ start }) => {
    const apply = useSettingsStore((s) => s.applyCustomPalette);
    const [draft, setDraft] = useState<Palette>(start);
    const valid = isPalette(draft);
    const readability = valid ? paletteReadability(draft) : null;
    const problem = !valid
        ? 'Use six-digit hex colors, like #C9A96E.'
        : readability && readability.text < MIN_TEXT_CONTRAST
          ? `Text is ${readability.text.toFixed(1)}:1 against its background and needs ${MIN_TEXT_CONTRAST}:1.`
          : readability && readability.accent < MIN_ACCENT_CONTRAST
            ? `Accent is ${readability.accent.toFixed(1)}:1 against its background and needs ${MIN_ACCENT_CONTRAST}:1.`
            : '';

    return (
        <div className="space-y-2">
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
                {PALETTE_KEYS.map((key) => (
                    <ColorField
                        key={key}
                        label={PALETTE_FIELD_LABELS[key]}
                        value={draft[key]}
                        onChange={(value) => setDraft({ ...draft, [key]: value })}
                    />
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {valid && (
                    <div
                        aria-hidden="true"
                        style={paletteTokens(draft) as React.CSSProperties}
                        className="flex-1 min-w-[12rem] rounded-xl bg-void p-1.5"
                    >
                        <p className="min-h-[2rem] rounded-lg bg-surface border border-edge px-3 flex items-center font-serif text-sm text-ink-900">
                            <span className="min-w-0 truncate">
                                The table had been moved. <span className="text-gold-ink">Not far.</span>
                            </span>
                        </p>
                    </div>
                )}
                <button
                    type="button"
                    disabled={!readability?.ok}
                    onClick={() => valid && apply({ ...draft })}
                    className="min-h-[2.75rem] px-5 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Apply
                </button>
            </div>
            {problem && (
                <p role="status" className="text-xs text-blush-700 break-words">
                    {problem}
                </p>
            )}
        </div>
    );
};

const ColorField: React.FC<{ label: string; value: string; onChange: (value: string) => void }> = ({
    label,
    value,
    onChange
}) => {
    const id = useId();
    return (
        <div className="min-w-0 flex items-center gap-2 rounded-xl bg-inset border border-edge-strong pl-1.5 pr-2.5 min-h-[2.75rem]">
            <input
                type="color"
                aria-label={`${label} color`}
                value={isHex(value) ? value : '#000000'}
                onChange={(e) => onChange(e.target.value.toUpperCase())}
                className="h-8 w-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0"
            />
            <div className="min-w-0 flex-1">
                <label htmlFor={id} className="block text-[0.6875rem] font-semibold text-ink-500">
                    {label}
                </label>
                <input
                    id={id}
                    value={value}
                    maxLength={7}
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={!isHex(value)}
                    onChange={(e) => onChange(e.target.value)}
                    className="block w-full bg-transparent border-0 p-0 text-xs font-mono text-ink-800 outline-none focus:ring-0"
                />
            </div>
        </div>
    );
};
