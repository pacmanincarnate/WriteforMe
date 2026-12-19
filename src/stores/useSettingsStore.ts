/**
 * @module stores/useSettingsStore
 * Zustand store managing theme, provider credentials, 3-role model allocation, thinking budgets,
 * slop/narrative-lens configs, ComfyUI/image settings, Reader & Audio Drama settings, and live model catalogs.
 */

import { create } from 'zustand';
import {
    CUSTOM_SCHEME,
    LIGHT_SCHEME,
    STORAGE_KEYS,
    TTS_PIPELINE_TIERS,
    applyMotionToDom,
    applyUiScaleToDom,
    clampUiScale,
    cleanInterfaceFont,
    cleanMotion
} from '@/config';
import { isPalette } from '@/domain/appearance';
import { applyColorSchemeToDom, resolveColorScheme, systemPrefersDark } from './colorSchemeDom';
import { readInitialSettingsState } from './settingsDefaults';
import { showColorScheme, showInterfaceFont } from './settingsDomEffects';
import type { SettingsState, SettingsStore } from './settingsStoreTypes';
import { writeStorageValue } from './storageHelpers';

export { applyThemeToDom } from './settingsDomEffects';
export { readInitialSettingsState } from './settingsDefaults';
export type {
    SettingsState,
    SettingsStore,
    SettingsStoreActions,
    ThemeMode
} from './settingsStoreTypes';

export const useSettingsStore = create<SettingsStore>((set, get) => ({
    ...readInitialSettingsState(),

    setTheme: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function' ? nextOrUpdater(get().theme) : nextOrUpdater;
        get().setColorScheme(next === 'dark' ? get().darkScheme : LIGHT_SCHEME);
    },

    setColorScheme: (id) => {
        writeStorageValue(STORAGE_KEYS.themeFollowsSystem, 'false');
        set({ themeFollowsSystem: false });
        showColorScheme(id, get, set);
    },

    setThemeFollowsSystem: (on) => {
        set({ themeFollowsSystem: on });
        writeStorageValue(STORAGE_KEYS.themeFollowsSystem, String(on));
        if (on) get().syncSystemTheme();
    },

    syncSystemTheme: () => {
        if (!get().themeFollowsSystem) return;
        showColorScheme(systemPrefersDark() ? get().darkScheme : LIGHT_SCHEME, get, set);
    },

    applyCustomPalette: (palette) => {
        if (!isPalette(palette)) return;
        set({ customPalette: palette });
        writeStorageValue(STORAGE_KEYS.customPalette, JSON.stringify(palette));
        get().setColorScheme(CUSTOM_SCHEME);
    },

    setInterfaceFont: (font) => {
        const next = cleanInterfaceFont(font);
        set({ interfaceFont: next });
        showInterfaceFont(next);
        writeStorageValue(STORAGE_KEYS.interfaceFont, next);
    },

    setMotion: (motion) => {
        const next = cleanMotion(motion);
        set({ motion: next });
        applyMotionToDom(next);
        writeStorageValue(STORAGE_KEYS.motion, next);
    },

    setUiScale: (scale) => {
        const next = clampUiScale(scale);
        set({ uiScale: next });
        applyUiScaleToDom(next);
        writeStorageValue(STORAGE_KEYS.uiScale, String(next));
    },

    toggleTheme: () => {
        get().setColorScheme(get().theme === 'dark' ? LIGHT_SCHEME : get().darkScheme);
    },

    updateSetting: (key, value, storageKey) => {
        set({ [key]: value } as Partial<SettingsState>);
        if (storageKey) {
            if (typeof value === 'object' && value !== null) {
                writeStorageValue(storageKey, JSON.stringify(value));
            } else {
                writeStorageValue(storageKey, String(value));
            }
        }
        if (key === 'apiTimeout' || storageKey === STORAGE_KEYS.apiTimeout) {
            writeStorageValue(STORAGE_KEYS.apiTimeoutMigratedV2, 'true');
        }
    },

    updateReaderSetting: (key, val) => {
        const next = { ...get().readerSettings, [key]: val };
        set({ readerSettings: next });
        writeStorageValue(STORAGE_KEYS.readerSettings, JSON.stringify(next));
    },

    setReaderSettings: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function'
                ? nextOrUpdater(get().readerSettings)
                : nextOrUpdater;
        set({ readerSettings: next });
        writeStorageValue(STORAGE_KEYS.readerSettings, JSON.stringify(next));
    },

    updateAudioDramaSetting: (key, val) => {
        const next = { ...get().audioDramaSettings, [key]: val };
        if (key === 'pipelineTier') {
            const tierIdx = Number(val);
            const tierObj = TTS_PIPELINE_TIERS[tierIdx] || null;
            if (tierObj) next.backend = tierObj.id;
        } else if (key === 'backend') {
            const backendVal = String(val);
            next.pipelineTier =
                backendVal === 'system'
                    ? 0
                    : backendVal === 'kokoro' || backendVal === 'browser'
                      ? 1
                      : backendVal === 'breeze'
                        ? 2
                        : backendVal === 'drama3_lines' || backendVal === 'drama3'
                          ? 3
                          : 4;
        }
        set({ audioDramaSettings: next });
        writeStorageValue(STORAGE_KEYS.audioDramaSettings, JSON.stringify(next));
    },

    setAudioDramaSettings: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function'
                ? nextOrUpdater(get().audioDramaSettings)
                : nextOrUpdater;
        set({ audioDramaSettings: next });
        writeStorageValue(STORAGE_KEYS.audioDramaSettings, JSON.stringify(next));
    },

    getModelSettingsSnapshot: () => {
        const s = get();
        return {
            apiProvider: s.apiProvider,
            devProvider: s.devProvider,
            devModel: s.devModel,
            reviewProvider: s.reviewProvider,
            reviewModel: s.reviewModel,
            proseProvider: s.proseProvider,
            proseModel: s.proseModel,
            geminiModel: s.geminiModel,
            openRouterModel: s.openRouterModel,
            nanoGptModel: s.nanoGptModel,
            anthropicModel: s.anthropicModel,
            codexModel: s.codexModel,
            claudeModel: s.claudeModel,
            basaltModel: s.basaltModel,
            koboldModel: s.koboldModel,
            koboldLoadedModel: s.koboldLoadedModel
        };
    },

    getThinkingSettingsSnapshot: () => {
        const s = get();
        return {
            enableThinkingAct: s.enableThinkingAct,
            enableThinkingScene: s.enableThinkingScene,
            enableThinkingWriting: s.enableThinkingWriting,
            thinkingBudgetStoryArc: s.thinkingBudgetStoryArc,
            thinkingBudgetAct: s.thinkingBudgetAct,
            thinkingBudgetScene: s.thinkingBudgetScene,
            thinkingBudgetWriting: s.thinkingBudgetWriting
        };
    },

    hydrateFromStorage: () => {
        const hydrated = readInitialSettingsState();
        set(hydrated);
        applyColorSchemeToDom(
            resolveColorScheme(hydrated.colorScheme, hydrated.customPalette, hydrated.theme === 'dark')
        );
        applyUiScaleToDom(hydrated.uiScale);
        showInterfaceFont(hydrated.interfaceFont);
        applyMotionToDom(hydrated.motion);
    }
}));
