/**
 * @module views/directive/DirectiveEntityPicker
 * Shared "add entity" picker control used by directive field editors
 * (relationship, thread, cast, arc & lore targets).
 */

export interface EntityPickerOption {
    value: string;
    label: string;
}

export function renderEntityPicker(
    items: EntityPickerOption[],
    onSelectVal: (val: string) => void,
    placeholderLabel: string,
    isExecutingDirective: boolean
) {
    if (items.length === 0) return null;
    return (
        <select
            value=""
            onChange={(e) => {
                if (e.target.value) onSelectVal(e.target.value);
            }}
            disabled={isExecutingDirective}
            className="bg-inset text-ink-600 border border-edge-strong rounded-lg px-2 py-1 text-[0.6875rem] font-mono outline-none focus:border-gold cursor-pointer max-w-[10.3125rem] shrink-0"
            aria-label={placeholderLabel}
            title={placeholderLabel}
        >
            <option value="">{placeholderLabel}</option>
            {items.map((opt, idx) => (
                <option key={`${opt.value}-${idx}`} value={opt.value}>
                    {opt.label}
                </option>
            ))}
        </select>
    );
}
