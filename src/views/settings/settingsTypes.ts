/**
 * @module views/settings/settingsTypes
 * Shared TypeScript interfaces for the Studio & LLM Settings view (`view === 'settings'`).
 */

import type React from 'react';
import type { SearchableModelEntry } from '@/components';
import type { AudioDramaSettings } from '@/config';
import type { StoryResetStageKey } from '@/domain/lifecycle';
import type { VoiceActions } from '@/hooks';
import type { ComfyOptionsCatalog, ComfyStatusInfo } from '@/services/images';
import type {
    CodexModelInfo,
    GeminiImageModelInfo,
    OpenRouterImageModelInfo
} from '@/services/llm';
import type { CastMember, SlopConfig, SlopSeverity, Story } from '@/types';

export interface SettingsCustomMode {
    id: string;
    context?: string;
    prompt?: string;
    icon?: string;
    [key: string]: unknown;
}

export interface SettingsCustomImageStyle {
    id: string;
    name: string;
    description: string;
}

export type SettingsCastMember = CastMember;

export interface SettingsStory extends Story {
    imageStyle?: string;
    narrator_vocal_cadence?: string;
    narrator_voice_seed?: number;
    narrator_reference_text?: string;
    user_edited?: Record<string, boolean | undefined>;
}

export interface SettingsCodexStatus {
    online?: boolean;
    model?: string | null;
    error?: string | null;
}

/** One command-line bridge (Codex, Claude Code) as the Models tab shows it. */
export interface SettingsCliBridge {
    model: string;
    setModel: (model: string) => void;
    models: CodexModelInfo[];
    status: SettingsCodexStatus;
}

export interface SettingsCodexEmbeddingStatus {
    available?: boolean;
    model?: string;
    [key: string]: unknown;
}

export interface SettingsEffectiveModelConfig {
    provider: string;
    model: string;
}

export interface SettingsConfirmRequest {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void | Promise<void>;
}

export type SettingsShowToastFn = (message: string, type?: string) => void;

export interface SettingsModelsTabProps extends SettingsReasoningProps {
    devProvider: string;
    setDevProvider: (provider: string) => void;
    setApiProvider: (provider: string) => void;
    devModel: string;
    setDevModel: (model: string) => void;
    apiKey: string;
    setApiKey: (key: string) => void;
    geminiModel: string;
    setGeminiModel: (model: string) => void;
    openRouterKey: string;
    setOpenRouterKey: (key: string) => void;
    openRouterModel: string;
    setOpenRouterModel: (model: string) => void;
    openRouterMaxTokens: number;
    setOpenRouterMaxTokens: (tokens: number) => void;
    nanoGptKey: string;
    setNanoGptKey: (key: string) => void;
    nanoGptModel: string;
    setNanoGptModel: (model: string) => void;
    anthropicKey: string;
    setAnthropicKey: (key: string) => void;
    anthropicModel: string;
    setAnthropicModel: (model: string) => void;
    koboldUrl: string;
    setKoboldUrl: (url: string) => void;
    koboldModel: string;
    setKoboldModel: (model: string) => void;
    koboldStatus: string;
    koboldError: string | null;
    koboldLoadedModel: string;
    codexUrl: string;
    setCodexUrl: (url: string) => void;
    codexModel: string;
    setCodexModel: (model: string) => void;
    codexModelsList: CodexModelInfo[];
    codexStatus: SettingsCodexStatus;
    codexEmbeddingStatus: SettingsCodexEmbeddingStatus | null;
    refreshCodexModels: () => void | Promise<void>;
    claudeUrl: string;
    setClaudeUrl: (url: string) => void;
    claudeModel: string;
    setClaudeModel: (model: string) => void;
    claudeModelsList: CodexModelInfo[];
    claudeStatus: SettingsCodexStatus;
    refreshClaudeModels: () => void | Promise<void>;
    basaltUrl: string;
    setBasaltUrl: (url: string) => void;
    basaltModel: string;
    setBasaltModel: (model: string) => void;
    basaltModelsList: CodexModelInfo[];
    basaltStatus: SettingsCodexStatus;
    refreshBasaltModels: () => void | Promise<void>;
    savedModels: string[];
    saveModel: (modelId: string) => void;
    deleteModel: (modelId: string) => void;
    modelSearchQuery: string;
    setModelSearchQuery: (query: string) => void;
    isSearchingModels: boolean;
    searchResults: SearchableModelEntry[];
    isModelDropdownOpen: boolean;
    setIsModelDropdownOpen: (open: boolean) => void;
    getEffectiveModelConfig: (role: 'review' | 'prose' | string) => SettingsEffectiveModelConfig;
    reviewProvider: string;
    setReviewProvider: (provider: string) => void;
    reviewModel: string;
    setReviewModel: (model: string) => void;
    reviewModelSearchQuery: string;
    setReviewModelSearchQuery: (query: string) => void;
    isSearchingReviewModels: boolean;
    reviewSearchResults: SearchableModelEntry[];
    isReviewModelDropdownOpen: boolean;
    setIsReviewModelDropdownOpen: (open: boolean) => void;
    proseProvider: string;
    setProseProvider: (provider: string) => void;
    proseModel: string;
    setProseModel: (model: string) => void;
    proseModelSearchQuery: string;
    setProseModelSearchQuery: (query: string) => void;
    isSearchingProseModels: boolean;
    proseSearchResults: SearchableModelEntry[];
    isProseModelDropdownOpen: boolean;
    setIsProseModelDropdownOpen: (open: boolean) => void;
    handleCatalogRefresh: (provider: string) => void | Promise<void>;
    embeddingProvider: string;
    setEmbeddingProvider: (provider: string) => void;
    apiTimeout: number;
    setApiTimeout: (timeoutSec: number) => void;
}

/** Pictures: the style of the open story, and the service that draws. */
export interface SettingsPicturesTabProps {
    apiKey: string;
    openRouterKey: string;
    imageProvider: string;
    setImageProvider: (provider: string) => void;
    imageModel: string;
    setImageModel: (model: string) => void;
    imageApiKey: string;
    setImageApiKey: (key: string) => void;
    geminiImageModelsList: GeminiImageModelInfo[];
    fetchGeminiImageModels: (force?: boolean) => void | Promise<void>;
    openRouterImageModelsList: OpenRouterImageModelInfo[];
    fetchOpenRouterImageModels: (force?: boolean) => void | Promise<unknown>;
    isFetchingImageModels: boolean;
    comfyUrl: string;
    setComfyUrl: (url: string) => void;
    comfyRefreshId: React.MutableRefObject<number>;
    comfyStatus: ComfyStatusInfo;
    comfyOptions: ComfyOptionsCatalog;
    refreshComfyInfo: (opts?: { startIfNeeded?: boolean }) => void | Promise<void>;
    comfyUnet: string;
    setComfyUnet: (unet: string) => void;
    comfyClip: string;
    setComfyClip: (clip: string) => void;
    comfyVae: string;
    setComfyVae: (vae: string) => void;
    comfyLora: string;
    setComfyLora: (lora: string) => void;
    comfySampler: string;
    setComfySampler: (sampler: string) => void;
    comfyScheduler: string;
    setComfyScheduler: (scheduler: string) => void;
    comfyLoraStrength: number;
    setComfyLoraStrength: (strength: number) => void;
    comfySteps: number;
    setComfySteps: (steps: number) => void;
    comfyCfg: number;
    setComfyCfg: (cfg: number) => void;
    comfyTimeoutSec: number;
    setComfyTimeoutSec: (sec: number) => void;
    story: SettingsStory;
    setStory: React.Dispatch<React.SetStateAction<SettingsStory>>;
    customImageStyles: SettingsCustomImageStyle[];
    setCustomImageStyles: (styles: SettingsCustomImageStyle[]) => void;
    /** The style in the form, new while its id is empty; null while the form is closed. */
    imageStyleDraft: SettingsCustomImageStyle | null;
    setImageStyleDraft: (draft: SettingsCustomImageStyle | null) => void;
    requestConfirm: (req: SettingsConfirmRequest) => void;
    showToast: SettingsShowToastFn;
}

/** How long each step may think; shown in Models. */
export interface SettingsReasoningProps {
    thinkingBudgetStoryArc: number;
    setThinkingBudgetStoryArc: (budget: number) => void;
    thinkingBudgetAct: number;
    setThinkingBudgetAct: (budget: number) => void;
    enableThinkingAct: boolean;
    setEnableThinkingAct: (enabled: boolean) => void;
    thinkingBudgetScene: number;
    setThinkingBudgetScene: (budget: number) => void;
    enableThinkingScene: boolean;
    setEnableThinkingScene: (enabled: boolean) => void;
    thinkingBudgetWriting: number;
    setThinkingBudgetWriting: (budget: number) => void;
    enableThinkingWriting: boolean;
    setEnableThinkingWriting: (enabled: boolean) => void;
}

export interface SettingsPipelineTabProps {
    enableMcpBridge: boolean;
    setEnableMcpBridge: (enabled: boolean) => void;
    isMcpConnected: boolean;
    setMcpRetryTrigger: React.Dispatch<React.SetStateAction<number>>;
    enableReview: boolean;
    setEnableReview: (enabled: boolean) => void;
    enableStylePolish: boolean;
    setEnableStylePolish: (enabled: boolean) => void;
    enableEditorialHarnessAutopilot: boolean;
    setEnableEditorialHarnessAutopilot: (enabled: boolean) => void;
    enableNarrativeLenses: boolean;
    setEnableNarrativeLenses: (enabled: boolean) => void;
    customModes: Record<string, SettingsCustomMode>;
    editingModeId: string | null;
    newModeId: string;
    setNewModeId: (id: string) => void;
    newModeContext: string;
    setNewModeContext: (context: string) => void;
    newModeIcon: string;
    newModePrompt: string;
    setNewModePrompt: (prompt: string) => void;
    setIsIconPickerOpen: (open: boolean) => void;
    handleStartEditCustomMode: (mode: SettingsCustomMode) => void;
    handleDeleteCustomMode: (modeId: string) => void;
    handleSaveCustomMode: () => boolean;
    handleCancelEditCustomMode: () => void;
    slopConfig: SlopConfig;
    setSlopConfig: React.Dispatch<React.SetStateAction<SlopConfig>>;
    bannedPhrases: string[];
    handleSetSlopCategorySeverity: (categoryId: string, severity: SlopSeverity) => void;
    handleAddSlopCategoryItem: (categoryId: string, item: string) => void;
    handleRemoveSlopCategoryItem: (categoryId: string, item: string) => void;
    handleImportSlopJson: (file: File) => void | Promise<void>;
    handleExportSlopJson: () => void;
    handleResetSlopConfig: () => void;
    requestConfirm: (req: SettingsConfirmRequest) => void;
    showToast: SettingsShowToastFn;
}

export interface SettingsAudioTabProps extends VoiceActions {
    enableAudioDramaDirectionPass: boolean;
    setEnableAudioDramaDirectionPass: (enabled: boolean) => void;
    story: SettingsStory;
    audioDramaSettings: AudioDramaSettings;
    updateAudioDramaSetting: <K extends keyof AudioDramaSettings>(
        key: K,
        value: AudioDramaSettings[K]
    ) => void;
    handleResetAllVoiceAndAudioCaches: () => void | Promise<void>;
}

export interface SettingsDangerTabProps {
    story: SettingsStory;
    setStory: React.Dispatch<React.SetStateAction<SettingsStory>>;
    showToast: SettingsShowToastFn;
    availableSceneAudioMap: Record<string, unknown>;
    loading: boolean;
    handleExport: () => void;
    handleResetStoryStage: (stage: StoryResetStageKey) => void | Promise<void>;
    handleDeleteStory: () => void | Promise<void>;
}

export interface SettingsViewProps
    extends SettingsModelsTabProps,
        SettingsPicturesTabProps,
        SettingsPipelineTabProps,
        SettingsAudioTabProps,
        SettingsDangerTabProps {
    view: string;
    settingsTab: string;
    setSettingsTab: (tab: string) => void;
}
