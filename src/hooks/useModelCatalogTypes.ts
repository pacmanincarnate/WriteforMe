/**
 * @module hooks/useModelCatalogTypes
 * Parameter and result contracts for `useModelCatalog` and its provider-catalog
 * fetchers / callAI dispatcher sub-hooks.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { CallAiExtraOptions, PromptLogEntry } from '@/pipeline';
import type { ComfyOptionsCatalog, ComfyStatusInfo } from '@/services/images';
import type {
    CodexModelInfo,
    EffectiveModelConfig,
    GeminiImageModelInfo,
    KoboldStatusResult,
    OpenRouterCatalogModel,
    OpenRouterImageModelInfo,
    ProviderModelSettings
} from '@/services/llm';
import type { ModelDescriptor } from '@/types';
import type { NanoGptCatalogEntry, SearchModelResult } from './useModelSearch';
import type { UseModelSettingsStateResult } from './useModelSettingsState';

export interface UseModelCatalogParams {
    view: string;
    story: Record<string, unknown> | null | undefined;
    storyRef: MutableRefObject<Record<string, unknown>>;
    setCurrentPipelineStep: (stepId: number) => void;
    setPromptLog: Dispatch<SetStateAction<PromptLogEntry[]>>;
    showToast: (message: string, variant?: 'success' | 'error' | 'info' | 'warning') => void;
    logPipelineDelay: (stageName: string, durationMs: number, reason: string) => void;
    // Image catalog hook-ins owned by useStoryImages
    imageProvider: string;
    imageApiKey: string;
    geminiImageModelsList: GeminiImageModelInfo[];
    setGeminiImageModelsList: Dispatch<SetStateAction<GeminiImageModelInfo[]>>;
    openRouterImageModelsList: OpenRouterImageModelInfo[];
    setOpenRouterImageModelsList: Dispatch<SetStateAction<OpenRouterImageModelInfo[]>>;
    setIsFetchingImageModels: Dispatch<SetStateAction<boolean>>;
    comfyUrl: string;
    setComfyStatus: Dispatch<SetStateAction<ComfyStatusInfo>>;
    setComfyOptions: Dispatch<SetStateAction<ComfyOptionsCatalog>>;
    setComfyUnet: Dispatch<SetStateAction<string>>;
    setComfyClip: Dispatch<SetStateAction<string>>;
    setComfyVae: Dispatch<SetStateAction<string>>;
    comfyRefreshId: MutableRefObject<number>;
}

export interface UseModelCatalogResult {
    enableReview: boolean;
    setEnableReview: Dispatch<SetStateAction<boolean>>;
    enableStylePolish: boolean;
    setEnableStylePolish: Dispatch<SetStateAction<boolean>>;
    enableAudioDramaDirectionPass: boolean;
    setEnableAudioDramaDirectionPass: Dispatch<SetStateAction<boolean>>;
    apiProvider: string;
    setApiProvider: Dispatch<SetStateAction<string>>;
    embeddingProvider: string;
    setEmbeddingProvider: Dispatch<SetStateAction<string>>;
    apiKey: string;
    setApiKey: Dispatch<SetStateAction<string>>;
    apiTimeout: number;
    setApiTimeout: Dispatch<SetStateAction<number>>;
    geminiModel: string;
    setGeminiModel: Dispatch<SetStateAction<string>>;
    geminiModelsList: string[];
    openRouterKey: string;
    setOpenRouterKey: Dispatch<SetStateAction<string>>;
    openRouterModel: string;
    setOpenRouterModel: Dispatch<SetStateAction<string>>;
    openRouterMaxTokens: number;
    setOpenRouterMaxTokens: Dispatch<SetStateAction<number>>;
    nanoGptKey: string;
    setNanoGptKey: Dispatch<SetStateAction<string>>;
    nanoGptModel: string;
    setNanoGptModel: Dispatch<SetStateAction<string>>;
    anthropicKey: string;
    setAnthropicKey: Dispatch<SetStateAction<string>>;
    anthropicModel: string;
    setAnthropicModel: Dispatch<SetStateAction<string>>;
    anthropicModelsList: ModelDescriptor[];
    koboldUrl: string;
    setKoboldUrl: Dispatch<SetStateAction<string>>;
    koboldModel: string;
    setKoboldModel: Dispatch<SetStateAction<string>>;
    codexUrl: string;
    setCodexUrl: Dispatch<SetStateAction<string>>;
    codexModel: string;
    setCodexModel: Dispatch<SetStateAction<string>>;
    codexModelsList: CodexModelInfo[];
    codexStatus: KoboldStatusResult;
    codexEmbeddingStatus: Record<string, unknown> | null;
    claudeUrl: string;
    setClaudeUrl: Dispatch<SetStateAction<string>>;
    claudeModel: string;
    setClaudeModel: Dispatch<SetStateAction<string>>;
    claudeModelsList: CodexModelInfo[];
    claudeStatus: KoboldStatusResult;
    basaltUrl: string;
    setBasaltUrl: Dispatch<SetStateAction<string>>;
    basaltModel: string;
    setBasaltModel: Dispatch<SetStateAction<string>>;
    basaltModelsList: CodexModelInfo[];
    basaltStatus: KoboldStatusResult;
    savedModels: string[];
    setSavedModels: Dispatch<SetStateAction<string[]>>;
    openRouterModelsList: OpenRouterCatalogModel[];
    nanoGptModelsList: NanoGptCatalogEntry[];
    koboldStatus: string;
    koboldLoadedModel: string;
    koboldError: string | null;
    devProvider: string;
    setDevProvider: Dispatch<SetStateAction<string>>;
    devModel: string;
    setDevModel: Dispatch<SetStateAction<string>>;
    reviewProvider: string;
    setReviewProvider: Dispatch<SetStateAction<string>>;
    reviewModel: string;
    setReviewModel: Dispatch<SetStateAction<string>>;
    proseProvider: string;
    setProseProvider: Dispatch<SetStateAction<string>>;
    proseModel: string;
    setProseModel: Dispatch<SetStateAction<string>>;
    modelSearchQuery: string;
    setModelSearchQuery: Dispatch<SetStateAction<string>>;
    isSearchingModels: boolean;
    searchResults: SearchModelResult[];
    setSearchResults: Dispatch<SetStateAction<SearchModelResult[]>>;
    isModelDropdownOpen: boolean;
    setIsModelDropdownOpen: Dispatch<SetStateAction<boolean>>;
    reviewModelSearchQuery: string;
    setReviewModelSearchQuery: Dispatch<SetStateAction<string>>;
    isSearchingReviewModels: boolean;
    reviewSearchResults: SearchModelResult[];
    setReviewSearchResults: Dispatch<SetStateAction<SearchModelResult[]>>;
    isReviewModelDropdownOpen: boolean;
    setIsReviewModelDropdownOpen: Dispatch<SetStateAction<boolean>>;
    proseModelSearchQuery: string;
    setProseModelSearchQuery: Dispatch<SetStateAction<string>>;
    isSearchingProseModels: boolean;
    proseSearchResults: SearchModelResult[];
    setProseSearchResults: Dispatch<SetStateAction<SearchModelResult[]>>;
    isProseModelDropdownOpen: boolean;
    setIsProseModelDropdownOpen: Dispatch<SetStateAction<boolean>>;
    useProseModel: boolean;
    setUseProseModel: Dispatch<SetStateAction<boolean>>;
    geminiProseModel: string;
    setGeminiProseModel: Dispatch<SetStateAction<string>>;
    openRouterProseModel: string;
    setOpenRouterProseModel: Dispatch<SetStateAction<string>>;
    nanoGptProseModel: string;
    setNanoGptProseModel: Dispatch<SetStateAction<string>>;
    koboldProseModel: string;
    setKoboldProseModel: Dispatch<SetStateAction<string>>;
    codexProseModel: string;
    setCodexProseModel: Dispatch<SetStateAction<string>>;
    enableThinkingAct: boolean;
    setEnableThinkingAct: Dispatch<SetStateAction<boolean>>;
    enableThinkingScene: boolean;
    setEnableThinkingScene: Dispatch<SetStateAction<boolean>>;
    enableThinkingWriting: boolean;
    setEnableThinkingWriting: Dispatch<SetStateAction<boolean>>;
    thinkingBudgetStoryArc: number;
    setThinkingBudgetStoryArc: Dispatch<SetStateAction<number>>;
    thinkingBudgetAct: number;
    setThinkingBudgetAct: Dispatch<SetStateAction<number>>;
    thinkingBudgetScene: number;
    setThinkingBudgetScene: Dispatch<SetStateAction<number>>;
    thinkingBudgetWriting: number;
    setThinkingBudgetWriting: Dispatch<SetStateAction<number>>;
    getModelSettingsSnapshot: () => ProviderModelSettings;
    getDefaultModelForProvider: (prov: string) => string;
    sanitizeLocalKoboldModel: (candidate: string) => string;
    getEffectiveModelConfig: (role?: string) => EffectiveModelConfig;
    saveModel: (modelToSave?: unknown) => void;
    deleteModel: (modelToDelete: string) => void;
    fetchGeminiModels: () => Promise<void>;
    fetchGeminiImageModels: (showFeedback?: boolean) => Promise<GeminiImageModelInfo[]>;
    fetchOpenRouterImageModels: (showFeedback?: boolean) => Promise<OpenRouterImageModelInfo[]>;
    refreshOpenRouterModels: (force?: boolean) => Promise<void>;
    refreshNanoGptModels: (force?: boolean) => Promise<void>;
    refreshAnthropicModels: () => Promise<void>;
    checkKoboldStatus: () => Promise<void>;
    refreshCodexModels: () => Promise<void>;
    refreshClaudeModels: () => Promise<void>;
    refreshBasaltModels: () => Promise<void>;
    refreshComfyInfo: (opts?: { startIfNeeded?: boolean }) => Promise<void>;
    handleCatalogRefresh: (targetProvider?: string | null) => Promise<void>;
    callAI: (
        prompt: string,
        systemPrompt: string,
        isJson?: boolean,
        logName?: string,
        modelRoleOrSize?: string,
        extraOptions?: CallAiExtraOptions
    ) => Promise<string>;
}

/** State bundle handed to the provider catalog fetchers (image/comfy inputs plus the
 * full settings-state bundle). */
export interface UseProviderCatalogFetchersParams {
    imageApiKey: string;
    setGeminiImageModelsList: Dispatch<SetStateAction<GeminiImageModelInfo[]>>;
    setOpenRouterImageModelsList: Dispatch<SetStateAction<OpenRouterImageModelInfo[]>>;
    setIsFetchingImageModels: Dispatch<SetStateAction<boolean>>;
    comfyUrl: string;
    setComfyStatus: Dispatch<SetStateAction<ComfyStatusInfo>>;
    setComfyOptions: Dispatch<SetStateAction<ComfyOptionsCatalog>>;
    setComfyUnet: Dispatch<SetStateAction<string>>;
    setComfyClip: Dispatch<SetStateAction<string>>;
    setComfyVae: Dispatch<SetStateAction<string>>;
    comfyRefreshId: MutableRefObject<number>;
    catalogState: UseModelSettingsStateResult;
}

/** Inputs for the centralized `callAI` dispatcher wrapper. */
export interface UseModelCallAIDispatcherParams {
    story: Record<string, unknown> | null | undefined;
    storyRef: MutableRefObject<Record<string, unknown>>;
    setCurrentPipelineStep: (stepId: number) => void;
    setPromptLog: Dispatch<SetStateAction<PromptLogEntry[]>>;
    logPipelineDelay: (stageName: string, durationMs: number, reason: string) => void;
    catalogState: UseModelSettingsStateResult;
}
