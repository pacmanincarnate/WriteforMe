/**
 * @module stores/useFeatureOptionsStore
 * Options for optional pipeline safeguards. One persisted object, so a new option needs no
 * new storage key or shell wiring: the pipeline reads `getFeatureOptions()`, Settings writes
 * through the store.
 */

import { isCharacterLinesMode, type CharacterLinesMode } from '@/domain/cast/characterLines';
import { checkModeFromStored, type CheckMode } from '@/domain/checks/checkMode';
import { create } from 'zustand';
import { STORAGE_KEYS } from '@/config';
import {
    cleanSpendCap,
    cleanTokenCapK,
    isAutopilotPauseAt,
    type AutopilotPauseAt
} from '@/domain/autopilot/limits';
import { readStorageJson, writeStorageValue } from './storageHelpers';

export interface FeatureOptions {
    /** After a scene is written, one extra call reads it for unrevealed secrets told in other words. */
    secretLeakCheck: CheckMode;
    /** Find the phrases the last few scenes keep reusing; 'fix' tells the writer to stop. */
    phraseHabitWatch: CheckMode;
    /** When a new scene names someone the record holds dead; 'fix' has those paragraphs put right. */
    deadCharacterCheck: CheckMode;
    /** Reviewers report what they find and repair nothing. Only read while Pipeline Review Agents is on. */
    reviewFlagOnly: boolean;
    /** Hold lore the model adds by itself for the author to approve, instead of adding it at once. */
    reviewNewLore: boolean;
    /** Ask the main characters in a scene for their own lines before it is written: 'off', 'key' or 'all'. */
    characterLines: CharacterLinesMode;
    /** Outline the next story from its ends inward instead of front to back. See `docs/BOOKENDS.md`. */
    bookendsOutline: boolean;
    /** Where Autopilot pauses by itself: 'never', 'scene', 'sequence' or 'act'. */
    autopilotPauseAt: AutopilotPauseAt;
    /** Thousands of tokens one Autopilot run may use; 0 means no cap. */
    autopilotTokenCap: number;
    /** Dollars one Autopilot run may spend, where the provider reports spending; 0 means no cap. */
    autopilotSpendCap: number;
}

export const DEFAULT_FEATURE_OPTIONS: FeatureOptions = {
    secretLeakCheck: 'fix',
    phraseHabitWatch: 'fix',
    deadCharacterCheck: 'fix',
    reviewFlagOnly: false,
    reviewNewLore: false,
    characterLines: 'off',
    bookendsOutline: false,
    autopilotPauseAt: 'never',
    autopilotTokenCap: 0,
    autopilotSpendCap: 0
};

/** The options that are a check mode. Stored as true/false before they had a Flag state. */
const CHECK_MODE_KEYS = ['secretLeakCheck', 'phraseHabitWatch', 'deadCharacterCheck'] as const;

export function normalizeFeatureOptions(raw: unknown): FeatureOptions {
    const next: FeatureOptions = { ...DEFAULT_FEATURE_OPTIONS };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
    const source = raw as Record<string, unknown>;
    (Object.keys(DEFAULT_FEATURE_OPTIONS) as Array<keyof FeatureOptions>).forEach((key) => {
        if (typeof source[key] === typeof DEFAULT_FEATURE_OPTIONS[key]) {
            (next as unknown as Record<string, unknown>)[key] = source[key];
        }
    });
    CHECK_MODE_KEYS.forEach((key) => {
        next[key] = checkModeFromStored(source[key], DEFAULT_FEATURE_OPTIONS[key]);
    });
    if (!isAutopilotPauseAt(next.autopilotPauseAt)) next.autopilotPauseAt = 'never';
    if (!isCharacterLinesMode(next.characterLines)) next.characterLines = 'off';
    next.autopilotTokenCap = cleanTokenCapK(next.autopilotTokenCap);
    next.autopilotSpendCap = cleanSpendCap(next.autopilotSpendCap);
    return next;
}

function readStored(): FeatureOptions {
    return normalizeFeatureOptions(readStorageJson<unknown>(STORAGE_KEYS.featureOptionsV1, null));
}

export interface FeatureOptionsState {
    options: FeatureOptions;
    setOption: <K extends keyof FeatureOptions>(key: K, value: FeatureOptions[K]) => void;
    hydrateFromStorage: () => void;
}

export const useFeatureOptionsStore = create<FeatureOptionsState>((set, get) => ({
    options: readStored(),
    setOption: (key, value) => {
        const options = { ...get().options, [key]: value };
        set({ options });
        writeStorageValue(STORAGE_KEYS.featureOptionsV1, JSON.stringify(options));
    },
    hydrateFromStorage: () => set({ options: readStored() })
}));

/** The options as they are now, for code outside React. */
export function getFeatureOptions(): FeatureOptions {
    return useFeatureOptionsStore.getState().options;
}
