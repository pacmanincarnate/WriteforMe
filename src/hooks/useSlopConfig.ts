/**
 * @module hooks/useSlopConfig
 * Owns the AI Slop & Naming configuration (Phase 6E-3): the config and legacy banned-phrase list
 * with their localStorage persistence, and the handlers of the editor in Settings. The edits themselves are pure functions in `@/domain/slop`.
 */

import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { DEFAULT_BANNED_PHRASES, STORAGE_KEYS } from '@/config';
import {
    CUSTOM_SLOP_LIST,
    addSlopCategoryItem,
    buildEffectiveSlopData,
    exportSlopConfigAsJson,
    normalizeSlopConfig,
    removeSlopCategoryItem,
    setSlopCategorySeverity,
    validateImportedSlopJson,
    withDefaultSlopLists,
    withImportedSlopPack
} from '@/domain/slop';
import type { SlopConfig, SlopPack } from '@/types';
import { problemInWords, safeLocalStorageSet } from '@/utils';

export const SLOP_CONFIG_STORAGE_KEY = STORAGE_KEYS.slopConfigV1;
export const BANNED_PHRASES_STORAGE_KEY = STORAGE_KEYS.bannedPhrases;

type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface UseSlopConfigParams {
    showToast: (message: string, variant?: ToastVariant) => void;
}

export interface UseSlopConfigResult {
    bannedPhrases: string[];
    setBannedPhrases: Dispatch<SetStateAction<string[]>>;
    slopConfig: SlopConfig;
    setSlopConfig: Dispatch<SetStateAction<SlopConfig>>;
    handleSetSlopCategorySeverity: (categoryId: string, severity: string) => void;
    handleAddSlopCategoryItem: (categoryId: string, rawValue: string) => void;
    handleRemoveSlopCategoryItem: (categoryId: string, itemText: string) => void;
    handleResetSlopConfig: () => void;
    handleImportSlopJson: (file: File | null | undefined) => Promise<void>;
    handleExportSlopJson: () => void;
}

const defaultBannedPhrases = (): string[] => [...DEFAULT_BANNED_PHRASES];

function readStoredBannedPhrases(): string[] {
    try {
        const saved = localStorage.getItem(BANNED_PHRASES_STORAGE_KEY);
        return saved ? (JSON.parse(saved) as string[]) : defaultBannedPhrases();
    } catch {
        return defaultBannedPhrases();
    }
}

function readStoredSlopConfig(): SlopConfig {
    try {
        const rawSlop = localStorage.getItem(SLOP_CONFIG_STORAGE_KEY);
        const rawLegacy = localStorage.getItem(BANNED_PHRASES_STORAGE_KEY);
        return normalizeSlopConfig(rawSlop ? JSON.parse(rawSlop) : null, rawLegacy ? JSON.parse(rawLegacy) : null);
    } catch (err) {
        console.warn('Failed loading slopConfig, using defaults:', err);
    }
    return normalizeSlopConfig(null, defaultBannedPhrases());
}

export function useSlopConfig({ showToast }: UseSlopConfigParams): UseSlopConfigResult {
    const [bannedPhrases, setBannedPhrases] = useState<string[]>(readStoredBannedPhrases);
    const [slopConfig, setSlopConfig] = useState<SlopConfig>(readStoredSlopConfig);

    useEffect(() => {
        safeLocalStorageSet(BANNED_PHRASES_STORAGE_KEY, bannedPhrases);
    }, [bannedPhrases]);
    useEffect(() => {
        safeLocalStorageSet(SLOP_CONFIG_STORAGE_KEY, slopConfig);
    }, [slopConfig]);

    const handleSetSlopCategorySeverity = (categoryId: string, severity: string): void => {
        setSlopConfig((prev) => setSlopCategorySeverity(prev, categoryId, severity));
    };

    const handleAddSlopCategoryItem = (categoryId: string, rawValue: string): void => {
        const val = rawValue.trim();
        if (!val) return;
        const isValue = (phrase: string): boolean => phrase.toLowerCase() === val.toLowerCase();
        const list = buildEffectiveSlopData(slopConfig, bannedPhrases).categories.find(({ id }) => id === categoryId);
        if (list?.items.some(isValue)) {
            showToast(`“${val}” is already on this list`, 'info');
            return;
        }
        if (categoryId === CUSTOM_SLOP_LIST) {
            // The legacy banned-phrase list mirrors the author's own words.
            setBannedPhrases((prev) => (prev.some(isValue) ? prev : [...prev, val]));
        }
        setSlopConfig((prev) => addSlopCategoryItem(prev, categoryId, val));
        showToast(`“${val}” added`, 'success');
    };

    const handleRemoveSlopCategoryItem = (categoryId: string, itemText: string): void => {
        const targetLow = String(itemText || '').trim().toLowerCase();
        if (!targetLow) return;
        if (categoryId === CUSTOM_SLOP_LIST) {
            setBannedPhrases((prev) => prev.filter((p) => p.toLowerCase() !== targetLow));
        }
        setSlopConfig((prev) => removeSlopCategoryItem(prev, categoryId, itemText));
        showToast(`“${itemText}” removed`, 'info');
    };

    const handleResetSlopConfig = (): void => {
        setSlopConfig(withDefaultSlopLists);
        showToast('Back to the lists the app comes with', 'info');
    };

    const handleImportSlopJson = async (file: File | null | undefined): Promise<void> => {
        if (!file) return;
        try {
            const parsed = JSON.parse(await file.text()) as SlopPack;
            const validation = validateImportedSlopJson(parsed);
            if (!validation.valid) {
                showToast(validation.error || 'That file is not a phrase list', 'error');
                return;
            }
            setSlopConfig((prev) => withImportedSlopPack(prev, parsed, file.name));
            showToast(`“${parsed.name || file.name}” replaces the lists of the app`, 'success');
        } catch (err) {
            showToast(`The file could not be read: ${problemInWords(err)}`, 'error');
        }
    };

    const handleExportSlopJson = (): void => {
        try {
            const payload = exportSlopConfigAsJson(slopConfig);
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `ellipsisprose-ai-slop-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast('Phrase lists saved', 'success');
        } catch (err) {
            showToast(`The lists could not be saved: ${problemInWords(err)}`, 'error');
        }
    };

    return {
        bannedPhrases,
        setBannedPhrases,
        slopConfig,
        setSlopConfig,
        handleSetSlopCategorySeverity,
        handleAddSlopCategoryItem,
        handleRemoveSlopCategoryItem,
        handleResetSlopConfig,
        handleImportSlopJson,
        handleExportSlopJson
    };
}
