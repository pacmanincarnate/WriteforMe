/**
 * @module stores/settingsStoreTypes
 * Shared settings-store contracts: persisted state shape and action signatures.
 */

import type {
    AudioDramaSettings,
    InterfaceFont,
    MotionPreference,
    ReaderSettings
} from '@/config';
import type { Palette } from '@/domain/appearance';
import type { ComfyOptionsCatalog, ComfyStatusInfo } from '@/services/images';
import type {
    CodexModelInfo,
    GeminiImageModelInfo,
    KoboldStatusResult,
    OpenRouterImageModelInfo,
    ProviderModelSettings,
    ThinkingBudgetSettings
} from '@/services/llm';
import type { ModelDescriptor, SlopConfig } from '@/types';

export type ThemeMode = 'light' | 'dark' | string;

export interface SettingsState {
    theme: ThemeMode;
    /** A scheme id from `COLOR_SCHEMES`, or `custom`. `theme` is the light or dark base it sits on. */
    colorScheme: string;
    /** The dark scheme the header's light/dark button goes back to. */
    darkScheme: string;
    themeFollowsSystem: boolean;
    customPalette: Palette | null;
    uiScale: number;
    interfaceFont: InterfaceFont;
    motion: MotionPreference;
    enableReview: boolean;
    enableStylePolish: boolean;
    enableAudioDramaDirectionPass: boolean;
    apiProvider: string;
    embeddingProvider: string;
    apiKey: string;
    apiTimeout: number;
    geminiModel: string;
    openRouterKey: string;
    openRouterModel: string;
    openRouterMaxTokens: number;
    nanoGptKey: string;
    nanoGptModel: string;
    anthropicKey: string;
    anthropicModel: string;
    koboldUrl: string;
    koboldModel: string;
    koboldLoadedModel: string;
    basaltUrl: string;
    basaltModel: string;
    codexUrl: string;
    codexModel: string;
    claudeUrl: string;
    claudeModel: string;
    savedModels: string[];
    devProvider: string;
    devModel: string;
    reviewProvider: string;
    reviewModel: string;
    proseProvider: string;
    proseModel: string;
    useProseModel: boolean;
    geminiProseModel: string;
    openRouterProseModel: string;
    nanoGptProseModel: string;
    koboldProseModel: string;
    codexProseModel: string;
    enableThinkingAct: boolean;
    enableThinkingScene: boolean;
    enableThinkingWriting: boolean;
    thinkingBudgetStoryArc: number;
    thinkingBudgetAct: number;
    thinkingBudgetScene: number;
    thinkingBudgetWriting: number;
    enableNarrativeLenses: boolean;
    customModes: Record<string, Record<string, unknown>>;
    bannedPhrases: string[];
    slopConfig: SlopConfig;
    cascadeSceneChanges: boolean;
    verifyDirectiveEdits: boolean;
    editorialUseDeepLLM: boolean;
    enableEditorialHarnessAutopilot: boolean;
    enableMcpBridge: boolean;
    imageProvider: string;
    imageModel: string;
    imageApiKey: string;
    comfyUrl: string;
    comfyUnet: string;
    comfyClip: string;
    comfyVae: string;
    comfyLora: string;
    comfyLoraStrength: number;
    comfySteps: number;
    comfyCfg: number;
    comfySampler: string;
    comfyScheduler: string;
    comfyTimeoutSec: number;
    customImageStyles: Array<Record<string, unknown>>;
    readerSettings: ReaderSettings;
    audioDramaSettings: AudioDramaSettings;
    geminiModelsList: string[];
    geminiImageModelsList: GeminiImageModelInfo[];
    openRouterImageModelsList: OpenRouterImageModelInfo[];
    openRouterModelsList: ModelDescriptor[];
    nanoGptModelsList: ModelDescriptor[];
    codexModelsList: CodexModelInfo[];
    codexStatus: KoboldStatusResult;
    claudeModelsList: CodexModelInfo[];
    claudeStatus: KoboldStatusResult;
    basaltModelsList: CodexModelInfo[];
    basaltStatus: KoboldStatusResult;
    codexEmbeddingStatus: Record<string, unknown> | null;
    koboldStatus: string;
    koboldError: string | null;
    comfyOptions: ComfyOptionsCatalog;
    comfyStatus: ComfyStatusInfo;
}

export interface SettingsStoreActions {
    setTheme: (nextOrUpdater: ThemeMode | ((prev: ThemeMode) => ThemeMode)) => void;
    toggleTheme: () => void;
    setColorScheme: (id: string) => void;
    setThemeFollowsSystem: (on: boolean) => void;
    /** Re-reads the computer's light or dark setting while `themeFollowsSystem` is on. */
    syncSystemTheme: () => void;
    /** Saves the writer's own four colours and switches to them. */
    applyCustomPalette: (palette: Palette) => void;
    setUiScale: (scale: number) => void;
    setInterfaceFont: (font: InterfaceFont) => void;
    setMotion: (motion: MotionPreference) => void;
    updateSetting: <K extends keyof SettingsState>(
        key: K,
        value: SettingsState[K],
        storageKey?: string
    ) => void;
    updateReaderSetting: <K extends keyof ReaderSettings>(key: K, val: ReaderSettings[K]) => void;
    setReaderSettings: (
        nextOrUpdater: ReaderSettings | ((prev: ReaderSettings) => ReaderSettings)
    ) => void;
    updateAudioDramaSetting: <K extends keyof AudioDramaSettings>(
        key: K,
        val: AudioDramaSettings[K]
    ) => void;
    setAudioDramaSettings: (
        nextOrUpdater: AudioDramaSettings | ((prev: AudioDramaSettings) => AudioDramaSettings)
    ) => void;
    getModelSettingsSnapshot: () => ProviderModelSettings;
    getThinkingSettingsSnapshot: () => ThinkingBudgetSettings;
    hydrateFromStorage: () => void;
}

export type SettingsStore = SettingsState & SettingsStoreActions;
