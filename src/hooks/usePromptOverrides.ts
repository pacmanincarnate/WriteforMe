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
    /**
     * Merges an exported file's text into the saved wordings. When it would replace a wording the
     * user saved, nothing is written unless `replace` is true; `pending` says so.
     */
    importPrompts: (
        fileText: string,
        replace?: boolean
    ) => { report: PromptImportReport; pending: boolean } | { error: string };
}

export function usePromptOverrides(): UsePromptOverridesResult {
    const [overrides, setOverrides] = useState<PromptOverrides>(readStored);

    const commit = useCallback((next: PromptOverrides) => {
        setOverrides(next);
        safeLocalStorageSet(PROMPT_OVERRIDES_STORAGE_KEY, next);
        applyPromptOverrides(next);
    }, []);

    const savePrompt = useCallback(
        (key: string, wording: string): string | null => {
            const result = savePromptOverride(overrides, key, wording);
            if (!result.ok) return result.error;
            commit(result.overrides);
            return null;
        },
        [overrides, commit]
    );

    const resetPrompt = useCallback(
        (key: string) => commit(resetPromptOverride(overrides, key)),
        [overrides, commit]
    );

    const exportPrompts = useCallback(() => exportPromptOverrides(overrides), [overrides]);

    const importPrompts = useCallback(
        (fileText: string, replace = false) => {
            const result = importPromptOverrides(overrides, fileText);
            if (!result.ok) return { error: result.error };
            const pending = result.report.replaced.length > 0 && !replace;
            if (!pending) commit(result.overrides);
            return { report: result.report, pending };
        },
        [overrides, commit]
    );

    const prompts = useMemo(() => listEditablePrompts(overrides), [overrides]);
    return { prompts, savePrompt, resetPrompt, exportPrompts, importPrompts };
}
