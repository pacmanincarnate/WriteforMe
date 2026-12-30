/**
 * @module hooks/useModelCatalog
 * Debounced per-role model search, provider/model/thinking state, live catalog
 * fetchers, and the centralized `callAI` dispatcher. Composes useModelSettingsState,
 * useProviderCatalogFetchers, and useModelCallAIDispatcher; owns the window
 * publications and the settings-view auto-fetch effect.
 */

import { useCallback, useEffect } from 'react';
import { checkServiceKey, isKeyedService, keyProblem, type EffectiveModelConfig } from '@/services/llm';
import { serviceKeys } from './mainService';
import { useModelCallAIDispatcher } from './useModelCallAIDispatcher';
import { type UseModelCatalogParams, type UseModelCatalogResult } from './useModelCatalogTypes';
import { useModelSearch, type UseModelSearchDependencies } from './useModelSearch';
import { useModelSettingsState } from './useModelSettingsState';
import { useProviderCatalogFetchers } from './useProviderCatalogFetchers';

export { useModelSearch } from './useModelSearch';
export type {
    NanoGptCatalogEntry,
    SearchModelResult,
    UseModelSearchDependencies,
    UseModelSearchResult
} from './useModelSearch';
export type { UseModelCatalogParams, UseModelCatalogResult } from './useModelCatalogTypes';

/** Manages LLM providers, three-role model configuration, catalogs, thinking budgets, and `callAI`. */
export function useModelCatalog({
    view,
    story,
    storyRef,
    setCurrentPipelineStep,
    setPromptLog,
    showToast,
    logPipelineDelay,
    imageProvider,
    imageApiKey,
    geminiImageModelsList,
    setGeminiImageModelsList,
    openRouterImageModelsList,
    setOpenRouterImageModelsList,
    setIsFetchingImageModels,
    comfyUrl,
    setComfyStatus,
    setComfyOptions,
    setComfyUnet,
    setComfyClip,
    setComfyVae,
    comfyRefreshId
}: UseModelCatalogParams): UseModelCatalogResult {
    const catalogState = useModelSettingsState(showToast);
    const {
        publicState,
        stableShowToast,
        getEffectiveModelConfig,
        getModelSettingsSnapshot,
        getDefaultModelForProvider,
        sanitizeLocalKoboldModel
    } = catalogState;
    const {
        apiKey,
        openRouterKey,
        nanoGptKey,
        koboldUrl,
        codexUrl,
        claudeUrl,
        basaltUrl,
        anthropicKey,
        geminiModelsList,
        openRouterModelsList,
        nanoGptModelsList,
        anthropicModelsList,
        basaltModelsList,
        devProvider,
        apiProvider,
        reviewProvider,
        proseProvider,
        embeddingProvider,
        openRouterModel,
        geminiModel,
        nanoGptModel,
        savedModels,
        setSavedModels,
    } = publicState;
    const { codexRefreshId, claudeRefreshId, basaltRefreshId } = catalogState.internalState;

    if (typeof window !== 'undefined') {
        (
            window as unknown as {
                getEffectiveModelConfig?: (role?: string) => EffectiveModelConfig;
            }
        ).getEffectiveModelConfig = getEffectiveModelConfig;
    }

    const {
        fetchGeminiModels,
        fetchGeminiImageModels,
        fetchOpenRouterImageModels,
        refreshOpenRouterModels,
        refreshNanoGptModels,
        checkKoboldStatus,
        refreshAnthropicModels,
        refreshCodexModels,
        refreshClaudeModels,
        refreshBasaltModels,
        refreshComfyInfo
    } = useProviderCatalogFetchers({
        imageApiKey,
        setGeminiImageModelsList,
        setOpenRouterImageModelsList,
        setIsFetchingImageModels,
        comfyUrl,
        setComfyStatus,
        setComfyOptions,
        setComfyUnet,
        setComfyClip,
        setComfyVae,
        comfyRefreshId,
        catalogState
    });

    const handleCatalogRefresh = useCallback(
        async (targetProvider: string | null = null): Promise<void> => {
            const prov = targetProvider || devProvider || apiProvider;
            if (isKeyedService(prov)) {
                // The lists fall back to built-in names without a word, so the key says how it went.
                const key = serviceKeys(publicState)[prov].value;
                const problem = key.trim() ? keyProblem(prov, await checkServiceKey(prov, key)) : '';
                stableShowToast(problem || 'Model list updated', problem ? 'error' : 'success');
                if (problem) return;
            }
            if (prov === 'gemini') {
                await fetchGeminiModels();
                await fetchGeminiImageModels(false);
            } else if (prov === 'openrouter') {
                await refreshOpenRouterModels();
                await fetchOpenRouterImageModels(false);
            } else if (prov === 'nanogpt') {
                await refreshNanoGptModels();
            } else if (prov === 'anthropic') {
                await refreshAnthropicModels();
            } else if (prov === 'codex') {
                await refreshCodexModels();
            } else if (prov === 'claude') {
                await refreshClaudeModels();
            } else if (prov === 'basalt') {
                await refreshBasaltModels();
            } else if (prov === 'koboldcpp') {
                await checkKoboldStatus();
            }
        },
        [
            publicState,
            stableShowToast,
            apiProvider,
            checkKoboldStatus,
            devProvider,
            fetchGeminiImageModels,
            fetchGeminiModels,
            fetchOpenRouterImageModels,
            refreshAnthropicModels,
            refreshBasaltModels,
            refreshClaudeModels,
            refreshCodexModels,
            refreshNanoGptModels,
            refreshOpenRouterModels
        ]
    );

    useEffect(() => {
        const currentComfyRef = comfyRefreshId;
        if (view === 'settings') {
            const activeProviders = new Set([
                devProvider || apiProvider,
                reviewProvider || devProvider || apiProvider,
                proseProvider || devProvider || apiProvider,
                embeddingProvider
            ]);
            if (activeProviders.has('gemini') && apiKey && geminiModelsList.length === 0) {
                void fetchGeminiModels();
            }
            if (
                imageProvider === 'gemini' &&
                (imageApiKey || apiKey) &&
                geminiImageModelsList.length === 0
            ) {
                void fetchGeminiImageModels(false);
            }
            if (imageProvider === 'openrouter' && openRouterImageModelsList.length === 0) {
                void fetchOpenRouterImageModels(false);
            }
            if (activeProviders.has('openrouter') && openRouterModelsList.length === 0) {
                void refreshOpenRouterModels();
            }
            if (activeProviders.has('nanogpt') && nanoGptModelsList.length === 0) {
                void refreshNanoGptModels();
            }
            if (activeProviders.has('anthropic') && anthropicKey) {
                void refreshAnthropicModels();
            }
            if (activeProviders.has('koboldcpp')) {
                void checkKoboldStatus();
            }
            if (activeProviders.has('codex') || embeddingProvider === 'codex') {
                void refreshCodexModels();
            }
            if (activeProviders.has('claude')) {
                void refreshClaudeModels();
            }
            if (activeProviders.has('basalt')) {
                void refreshBasaltModels();
            }
            if (imageProvider === 'comfyui') void refreshComfyInfo();
        }
        return () => {
            codexRefreshId.current++;
            claudeRefreshId.current++;
            basaltRefreshId.current++;
            currentComfyRef.current++;
        };
    }, [
        view,
        devProvider,
        reviewProvider,
        proseProvider,
        apiProvider,
        embeddingProvider,
        apiKey,
        imageApiKey,
        openRouterKey,
        nanoGptKey,
        koboldUrl,
        codexUrl,
        claudeUrl,
        basaltUrl,
        imageProvider,
        comfyUrl,
        geminiModelsList.length,
        geminiImageModelsList.length,
        openRouterImageModelsList.length,
        openRouterModelsList.length,
        nanoGptModelsList.length,
        comfyRefreshId,
        fetchGeminiModels,
        fetchGeminiImageModels,
        fetchOpenRouterImageModels,
        refreshOpenRouterModels,
        refreshNanoGptModels,
        anthropicKey,
        refreshAnthropicModels,
        checkKoboldStatus,
        refreshCodexModels,
        refreshClaudeModels,
        refreshBasaltModels,
        refreshComfyInfo
    ]);

    const searchDeps: UseModelSearchDependencies = {
        devProvider,
        apiKey,
        openRouterKey,
        nanoGptKey,
        geminiModelsList,
        openRouterModelsList,
        nanoGptModelsList,
        anthropicModelsList,
        basaltModelsList,
        fetchGeminiModels
    };

    const devSearch = useModelSearch('Development', devProvider, searchDeps);
    const reviewSearch = useModelSearch('Review', reviewProvider || devProvider, searchDeps);
    const proseSearch = useModelSearch('Prose', proseProvider || devProvider, searchDeps);

    const saveModel = useCallback(
        (modelToSave?: unknown) => {
            const target =
                typeof modelToSave === 'string'
                    ? modelToSave
                    : openRouterModel || geminiModel || nanoGptModel;
            if (target && typeof target === 'string' && !savedModels.includes(target.trim())) {
                setSavedModels([...savedModels, target.trim()]);
            }
        },
        [geminiModel, nanoGptModel, openRouterModel, savedModels]
    );

    const deleteModel = useCallback(
        (modelToDelete: string) => {
            setSavedModels(savedModels.filter((m) => m !== modelToDelete));
        },
        [savedModels]
    );

    const callAI = useModelCallAIDispatcher({
        story,
        storyRef,
        setCurrentPipelineStep,
        setPromptLog,
        logPipelineDelay,
        catalogState
    });

    if (typeof window !== 'undefined') {
        (window as unknown as { callAI?: typeof callAI }).callAI = callAI;
    }

    return {
        ...publicState,
        modelSearchQuery: devSearch.query,
        setModelSearchQuery: devSearch.setQuery,
        isSearchingModels: devSearch.isSearching,
        searchResults: devSearch.results,
        setSearchResults: devSearch.setResults,
        isModelDropdownOpen: devSearch.isDropdownOpen,
        setIsModelDropdownOpen: devSearch.setIsDropdownOpen,
        reviewModelSearchQuery: reviewSearch.query,
        setReviewModelSearchQuery: reviewSearch.setQuery,
        isSearchingReviewModels: reviewSearch.isSearching,
        reviewSearchResults: reviewSearch.results,
        setReviewSearchResults: reviewSearch.setResults,
        isReviewModelDropdownOpen: reviewSearch.isDropdownOpen,
        setIsReviewModelDropdownOpen: reviewSearch.setIsDropdownOpen,
        proseModelSearchQuery: proseSearch.query,
        setProseModelSearchQuery: proseSearch.setQuery,
        isSearchingProseModels: proseSearch.isSearching,
        proseSearchResults: proseSearch.results,
        setProseSearchResults: proseSearch.setResults,
        isProseModelDropdownOpen: proseSearch.isDropdownOpen,
        setIsProseModelDropdownOpen: proseSearch.setIsDropdownOpen,
        getModelSettingsSnapshot,
        getDefaultModelForProvider,
        sanitizeLocalKoboldModel,
        getEffectiveModelConfig,
        saveModel,
        deleteModel,
        fetchGeminiModels,
        fetchGeminiImageModels,
        fetchOpenRouterImageModels,
        refreshOpenRouterModels,
        refreshNanoGptModels,
        refreshAnthropicModels,
        checkKoboldStatus,
        refreshCodexModels,
        refreshClaudeModels,
        refreshBasaltModels,
        refreshComfyInfo,
        handleCatalogRefresh,
        callAI
    };
}
