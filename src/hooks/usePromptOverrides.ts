/**
 * @module hooks/usePromptOverrides
 * The user's reworded prompts: read from storage, checked on save, written back, and applied
 * to the live prompt registry so the next pipeline call uses them.
 */

import { useCallback, useMemo, useState } from 'react';
import { STORAGE_KEYS } from '@/config';
import {
    applyPromptOverrides,
    exportPromptOverrides,
    importPromptOverrides,
    listEditablePrompts,
    parsePromptOverrides,
    resetPromptOverride,
    savePromptOverride,
    type EditablePromptView,
    type PromptExportFile,
    type PromptImportReport,
    type PromptOverrides
} from '@/prompts/overrides';
import { safeLocalStorageSet } from '@/utils';

export const PROMPT_OVERRIDES_STORAGE_KEY = STORAGE_KEYS.promptOverridesV1;

const NO_ROOM = 'Not saved: this browser has no room left';

function readStored(): PromptOverrides {
    try {
        return parsePromptOverrides(localStorage.getItem(PROMPT_OVERRIDES_STORAGE_KEY));
    } catch {
        return {};
    }
}

export interface UsePromptOverridesResult {
    prompts: EditablePromptView[];
    /** Saves a wording. Returns the reason when it is refused. */
    savePrompt: (key: string, wording: string) => string | null;
    resetPrompt: (key: string) => void;
    /** The file contents for Export. */
    exportPrompts: () => PromptExportFile;
    /** Reads an exported file. Nothing is written until `accept` is called, which returns why not. */
    readImport: (
        fileText: string
    ) => { report: PromptImportReport; accept: () => string | null } | { error: string };
}

export function usePromptOverrides(): UsePromptOverridesResult {
    const [overrides, setOverrides] = useState<PromptOverrides>(readStored);

    /** False when the browser has no room for it: then nothing changes. */
    const commit = useCallback((next: PromptOverrides): boolean => {
        safeLocalStorageSet(PROMPT_OVERRIDES_STORAGE_KEY, next);
        if (localStorage.getItem(PROMPT_OVERRIDES_STORAGE_KEY) !== JSON.stringify(next)) return false;
        setOverrides(next);
        applyPromptOverrides(next);
        return true;
    }, []);

    const savePrompt = useCallback(
        (key: string, wording: string): string | null => {
            const result = savePromptOverride(overrides, key, wording);
            if (!result.ok) return result.error;
            return commit(result.overrides) ? null : NO_ROOM;
        },
        [overrides, commit]
    );

    const resetPrompt = useCallback(
        (key: string) => void commit(resetPromptOverride(overrides, key)),
        [overrides, commit]
    );

    const exportPrompts = useCallback(() => exportPromptOverrides(overrides), [overrides]);

    const readImport = useCallback(
        (fileText: string) => {
            const result = importPromptOverrides(overrides, fileText);
            if (!result.ok) return { error: result.error };
            return { report: result.report, accept: () => (commit(result.overrides) ? null : NO_ROOM) };
        },
        [overrides, commit]
    );

    const prompts = useMemo(() => listEditablePrompts(overrides), [overrides]);
    return { prompts, savePrompt, resetPrompt, exportPrompts, readImport };
}
