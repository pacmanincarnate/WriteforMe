/**
 * @module hooks/useProviderCatalogFetchers
 * The ten provider/model catalog fetchers (Gemini, OpenRouter, NanoGPT, KoboldCPP,
 * Anthropic, Codex, Claude, ComfyUI) lifted out of `useModelCatalog`.
 */

import { useCallback } from 'react';
import { DEFAULT_LLM_MODELS, STORAGE_KEYS } from '@/config';
import { fetchComfyInfoCatalog } from '@/services/images';
import {
    checkKoboldCPPStatus,
    fetchAnthropicModels,
    fetchBasaltCatalog,
    fetchClaudeCatalog,
    fetchCodexCatalog,
    fetchGeminiCatalog,
    fetchGeminiImageModelsCatalog,
    fetchNanoGPTModels,
    fetchOpenRouterImageModelsCatalog,
    fetchOpenRouterModels,
    type GeminiImageModelInfo,
    type OpenRouterImageModelInfo,
    setKoboldLoadedModelName
} from '@/services/llm';
import { safeSessionStorageSet } from '@/utils';
import type { UseProviderCatalogFetchersParams } from './useModelCatalogTypes';

/**
 * Reconciles a persisted model ID against the models currently served by Basalt.
 * Replaces the `'basalt'` placeholder, stale IDs no longer served by Basalt when the
 * role targets Basalt, and empty values when `allowEmpty` is false.
 */
export function reconcileBasaltModelId(
    prev: string,
    availableIds: ReadonlySet<string>,
    loadedId: string,
    options: { allowEmpty?: boolean; providerActive?: boolean } = {}
): string {
    const { allowEmpty = false, providerActive = true } = options;
    if (!prev) return allowEmpty ? prev : loadedId;
    if (prev === DEFAULT_LLM_MODELS.basalt) return loadedId;
    if (providerActive && !availableIds.has(prev)) return loadedId;
    return prev;
}

/** Fetches and refreshes every provider catalog; dependency arrays are verbatim from the original hook. */
export function useProviderCatalogFetchers({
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
}: UseProviderCatalogFetchersParams) {
    const {
        apiProvider,
        devProvider,
        reviewProvider,
        proseProvider,
        apiKey,
        openRouterKey,
        nanoGptKey,
        koboldUrl,
        anthropicKey,
        codexUrl,
        claudeUrl,
        basaltUrl,
        setKoboldModel,
        setBasaltModel,
        setDevModel,
        setReviewModel,
        setProseModel,
    } = catalogState.publicState;
    const { stableShowToast, internalState } = catalogState;
    const {
        setGeminiModelsList,
        setOpenRouterModelsList,
        setNanoGptModelsList,
        setKoboldStatus,
        setKoboldError,
        setKoboldLoadedModel,
        setAnthropicModelsList,
        setCodexStatus,
        setCodexEmbeddingStatus,
        setCodexModelsList,
        setClaudeStatus,
        setClaudeModelsList,
        setBasaltStatus,
        setBasaltModelsList,
        anthropicRefreshId,
        codexRefreshId,
        claudeRefreshId,
        basaltRefreshId,
    } = internalState;

    const fetchGeminiModels = useCallback(async (): Promise<void> => {
        if (!apiKey) return;
        try {
            const { models, imageModels } = await fetchGeminiCatalog(apiKey);
            setGeminiModelsList(models);
            if (imageModels.length > 0) {
                setGeminiImageModelsList(imageModels);
                safeSessionStorageSet(STORAGE_KEYS.geminiImageModelsCache, imageModels);
            }
        } catch (e) {
            console.error('Error fetching Gemini models:', e);
        }
    }, [apiKey, setGeminiImageModelsList]);

    const fetchGeminiImageModels = useCallback(
        async (showFeedback = false): Promise<GeminiImageModelInfo[]> => {
            const keyToUse = (imageApiKey || apiKey || '').trim();
            if (!keyToUse) {
                if (showFeedback) {
                    stableShowToast('Please configure your Gemini API Key first.', 'info');
                }
                return [];
            }
            setIsFetchingImageModels(true);
            try {
                const imgModels = await fetchGeminiImageModelsCatalog(keyToUse);
                if (imgModels.length > 0) {
                    setGeminiImageModelsList(imgModels);
                    safeSessionStorageSet(STORAGE_KEYS.geminiImageModelsCache, imgModels);
                    if (showFeedback) {
                        stableShowToast(
                            `Loaded ${imgModels.length} Gemini image models on the fly!`,
                            'success'
                        );
                    }
                    return imgModels;
                }
                if (showFeedback) {
                    stableShowToast('No dedicated image models found for this API key.', 'info');
                }
            } catch (err) {
                console.error('Error fetching Gemini image models:', err);
                const msg = err instanceof Error ? err.message : String(err);
                if (showFeedback) stableShowToast(`Failed to fetch image models: ${msg}`, 'error');
            } finally {
                setIsFetchingImageModels(false);
            }
            return [];
        },
        [apiKey, imageApiKey, setGeminiImageModelsList, setIsFetchingImageModels, stableShowToast]
    );

    const fetchOpenRouterImageModels = useCallback(
        async (showFeedback = false): Promise<OpenRouterImageModelInfo[]> => {
            const keyToUse = (imageApiKey || openRouterKey || '').trim();
            setIsFetchingImageModels(true);
            try {
                const imgModels = await fetchOpenRouterImageModelsCatalog(keyToUse);
                if (imgModels.length > 0) {
                    setOpenRouterImageModelsList(imgModels);
                    safeSessionStorageSet(STORAGE_KEYS.openRouterImageModelsCache, imgModels);
                    if (showFeedback) {
                        stableShowToast(
                            `Loaded ${imgModels.length} OpenRouter image models!`,
                            'success'
                        );
                    }
                    return imgModels;
                }
                if (showFeedback) {
                    stableShowToast('No OpenRouter text-to-image models found.', 'info');
                }
            } catch (err) {
                console.error('Error fetching OpenRouter image models:', err);
                const msg = err instanceof Error ? err.message : String(err);
                if (showFeedback) {
                    stableShowToast(`Failed to fetch OpenRouter image models: ${msg}`, 'error');
                }
            } finally {
                setIsFetchingImageModels(false);
            }
            return [];
        },
        [imageApiKey, openRouterKey, setIsFetchingImageModels, setOpenRouterImageModelsList, stableShowToast]
    );

    const refreshOpenRouterModels = useCallback(async (): Promise<void> => {
        try {
            const models = await fetchOpenRouterModels(openRouterKey);
            if (models && models.length > 0) {
                setOpenRouterModelsList(models);
                safeSessionStorageSet(STORAGE_KEYS.openRouterModelsCache, models);
                try {
                    localStorage.removeItem(STORAGE_KEYS.openRouterModelsCache);
                } catch {
                    // Ignore storage quota / privacy errors
                }
            }
        } catch (e) {
            console.warn('Failed to fetch OpenRouter model catalog:', e);
        }
    }, [openRouterKey]);

    const refreshNanoGptModels = useCallback(async (): Promise<void> => {
        try {
            const models = await fetchNanoGPTModels(nanoGptKey);
            if (models && models.length > 0) {
                setNanoGptModelsList([...models]);
                safeSessionStorageSet(STORAGE_KEYS.nanoGptModelsCache, models);
                try {
                    localStorage.removeItem(STORAGE_KEYS.nanoGptModelsCache);
                } catch {
                    // Ignore storage quota / privacy errors
                }
            }
        } catch (e) {
            console.warn('Failed to fetch nano-GPT model catalog:', e);
        }
    }, [nanoGptKey]);

    const checkKoboldStatus = useCallback(async (): Promise<void> => {
        setKoboldStatus('checking');
        setKoboldError(null);
        try {
            const res = await checkKoboldCPPStatus(koboldUrl);
            if (res.online) {
                setKoboldStatus('connected');
                const mName = res.model || 'KoboldCPP Loaded Model';
                setKoboldLoadedModel(mName);
                setKoboldModel(mName);
                setKoboldLoadedModelName(mName);
            } else {
                setKoboldStatus('offline');
                setKoboldError(res.error || 'Connection Refused / Server Offline');
            }
        } catch (err) {
            setKoboldStatus('offline');
            const msg = err instanceof Error ? err.message : String(err);
            setKoboldError(msg || 'Failed to connect to KoboldCPP');
        }
    }, [koboldUrl]);

    const refreshAnthropicModels = useCallback(async (): Promise<void> => {
        const refreshId = ++anthropicRefreshId.current;
        const models = await fetchAnthropicModels(anthropicKey);
        if (refreshId !== anthropicRefreshId.current) return;
        setAnthropicModelsList(models);
    }, [anthropicKey]);

    const refreshCodexModels = useCallback(async (): Promise<void> => {
        const refreshId = ++codexRefreshId.current;
        setCodexStatus({ online: false, model: null, error: null });
        setCodexEmbeddingStatus(null);
        setCodexModelsList([]);
        const result = await fetchCodexCatalog(codexUrl);
        if (refreshId !== codexRefreshId.current) return;
        setCodexEmbeddingStatus(result.embeddingStatus);
        setCodexModelsList(result.models);
        setCodexStatus(result.status);
    }, [codexUrl]);

    const refreshClaudeModels = useCallback(async (): Promise<void> => {
        const refreshId = ++claudeRefreshId.current;
        setClaudeStatus({ online: false, model: null, error: null });
        setClaudeModelsList([]);
        const result = await fetchClaudeCatalog(claudeUrl);
        if (refreshId !== claudeRefreshId.current) return;
        setClaudeModelsList(result.models);
        setClaudeStatus(result.status);
    }, [claudeUrl]);

    const refreshBasaltModels = useCallback(async (): Promise<void> => {
        const refreshId = ++basaltRefreshId.current;
        setBasaltStatus({ online: false, model: null, error: null });
        setBasaltModelsList([]);
        const result = await fetchBasaltCatalog(basaltUrl);
        if (refreshId !== basaltRefreshId.current) return;
        setBasaltModelsList(result.models);
        setBasaltStatus(result.status);
        const loadedId = result.status.online ? result.models[0]?.id : undefined;
        if (loadedId) {
            const availableIds = new Set(result.models.map((m) => m.id));
            const effectiveDevProvider = devProvider || apiProvider;
            const effectiveReviewProvider = reviewProvider || effectiveDevProvider;
            const effectiveProseProvider = proseProvider || effectiveDevProvider;
            setBasaltModel((prev) => reconcileBasaltModelId(prev, availableIds, loadedId));
            setDevModel((prev) =>
                reconcileBasaltModelId(prev, availableIds, loadedId, {
                    providerActive: effectiveDevProvider === 'basalt'
                })
            );
            setReviewModel((prev) =>
                reconcileBasaltModelId(prev, availableIds, loadedId, {
                    allowEmpty: true,
                    providerActive: effectiveReviewProvider === 'basalt'
                })
            );
            setProseModel((prev) =>
                reconcileBasaltModelId(prev, availableIds, loadedId, {
                    allowEmpty: true,
                    providerActive: effectiveProseProvider === 'basalt'
                })
            );
        }
    }, [apiProvider, basaltUrl, devProvider, proseProvider, reviewProvider]);

    const refreshComfyInfo = useCallback(async (opts?: { startIfNeeded?: boolean }): Promise<void> => {
        const refreshId = ++comfyRefreshId.current;
        setComfyStatus({
            online: false,
            version: '',
            device: '',
            error: 'Checking ComfyUI...'
        });
        setComfyOptions({ unet: [], clip: [], vae: [], lora: [], sampler: [], scheduler: [] });
        const result = await fetchComfyInfoCatalog(comfyUrl, opts);
        if (refreshId !== comfyRefreshId.current) return;
        if (result.status.online) {
            setComfyOptions(result.options);
            if (result.defaults.unet) setComfyUnet((value) => value || result.defaults.unet);
            if (result.defaults.clip) setComfyClip((value) => value || result.defaults.clip);
            if (result.defaults.vae) setComfyVae((value) => value || result.defaults.vae);
        }
        setComfyStatus(result.status);
    }, [
        comfyRefreshId,
        comfyUrl,
        setComfyClip,
        setComfyOptions,
        setComfyStatus,
        setComfyUnet,
        setComfyVae
    ]);

    return {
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
    };
}
