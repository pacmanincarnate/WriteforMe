/**
 * @module views/settings/SettingsFileButtons
 * Import and Export at the end of a list of settings that can be kept in a file.
 */

import { useRef } from 'react';

const BUTTON =
    'min-h-11 md:min-h-[2.25rem] px-3 rounded-lg text-xs font-bold bg-surface enabled:hover:bg-lift border border-edge-strong text-ink-800 transition-colors enabled:cursor-pointer disabled:opacity-50';

interface SettingsFileButtonsProps {
    onImport: (file: File) => void;
    onExport: () => void;
    hasNothingToExport?: boolean;
    testId: string;
}

export function SettingsFileButtons(props: SettingsFileButtonsProps) {
    const { onImport, onExport, hasNothingToExport = false, testId } = props;
    const input = useRef<HTMLInputElement>(null);
    return (
        <>
            <button type="button" onClick={() => input.current?.click()} className={BUTTON}>
                Import
            </button>
            <button type="button" onClick={onExport} disabled={hasNothingToExport} className={BUTTON}>
                Export
            </button>
            <input
                ref={input}
                type="file"
                accept=".json,application/json"
                hidden
                data-testid={testId}
                onChange={(e) => {
                    const picked = e.target.files?.[0];
                    if (picked) onImport(picked);
                    e.target.value = '';
                }}
            />
        </>
    );
}
