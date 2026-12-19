/**
 * @module hooks/useImageApiClient
 * Image provider/model/ComfyUI settings state (localStorage persistence, session model-list
 * caches, per-provider API keys) plus the callImageAPI client every artwork generator
 * dispatches through.
 */

import { useCallback, useRef, useState } from 'react';
import {
    DEFAULT_COMFY_CONFIG,
    DEFAULT_IMAGE_MODELS,
    DEFAULT_SERVICE_URLS,
    STORAGE_KEYS,
    type ImageStylePreset
} from '@/config';
import { generateLoggedImage } from '@/pipeline';
import { loadPortraitReferences, takesImageReferences } from '@/services/images';
import type { ComfyOptionsCatalog, ComfyStatusInfo } from '@/services/images';
import type { GeminiImageModelInfo, OpenRouterImageModelInfo } from '@/services/llm';
import { ImageStore } from '@/services/storage';
import type { CastMember } from '@/types';
import { useImageApiKeys } from './useImageApiKeys';
import { useLocalStorageState } from './useLocalStorageState';

/** Persisted image settings: provider/model selection, model-list caches, ComfyUI config, and the selected provider's key. */
export function useImageApiSettings() {
    const [imageProvider, setImageProvider] = useLocalStorageState(
        STORAGE_KEYS.imageProvider,
        'gemini'
    );
    const [imageModel, setImageModel] = useLocalStorageState(
        STORAGE_KEYS.imageModel,
        DEFAULT_IMAGE_MODELS.gemini,
        {
            parse: (raw) => (raw && raw !== 'imagen-3.0-generate-002' ? raw : DEFAULT_IMAGE_MODELS.gemini)
        }
    );
    const [geminiImageModelsList, setGeminiImageModelsList] = useState<GeminiImageModelInfo[]>(() => {
        try {
            const cached = sessionStorage.getItem(STORAGE_KEYS.geminiImageModelsCache);
            return cached ? (JSON.parse(cached) as GeminiImageModelInfo[]) : [];
        } catch {
            return [];
        }
    });
    const [openRouterImageModelsList, setOpenRouterImageModelsList] = useState<
        OpenRouterImageModelInfo[]
    >(() => {
        try {
            const cached = sessionStorage.getItem(STORAGE_KEYS.openRouterImageModelsCache);
            return cached ? (JSON.parse(cached) as OpenRouterImageModelInfo[]) : [];
        } catch {
            return [];
        }
    });
    const [isFetchingImageModels, setIsFetchingImageModels] = useState(false);
    const { imageApiKey, setImageApiKey } = useImageApiKeys(imageProvider);
    const [comfyUrl, setComfyUrl] = useLocalStorageState<string>(
        STORAGE_KEYS.comfyUrl,
        DEFAULT_SERVICE_URLS.comfyui
    );
    const [comfyUnet, setComfyUnet] = useLocalStorageState(STORAGE_KEYS.comfyUnet, '');
    const [comfyClip, setComfyClip] = useLocalStorageState(STORAGE_KEYS.comfyClip, '');
    const [comfyVae, setComfyVae] = useLocalStorageState(STORAGE_KEYS.comfyVae, '');
    const [comfyLora, setComfyLora] = useLocalStorageState(STORAGE_KEYS.comfyLora, '');
    const [comfyLoraStrength, setComfyLoraStrength] = useLocalStorageState<number>(
        STORAGE_KEYS.comfyLoraStrength,
        DEFAULT_COMFY_CONFIG.loraStrength
    );
    const [comfySteps, setComfySteps] = useLocalStorageState<number>(
        STORAGE_KEYS.comfySteps,
        DEFAULT_COMFY_CONFIG.steps
    );
    const [comfyCfg, setComfyCfg] = useLocalStorageState<number>(STORAGE_KEYS.comfyCfg, DEFAULT_COMFY_CONFIG.cfg);
    const [comfySampler, setComfySampler] = useLocalStorageState<string>(
        STORAGE_KEYS.comfySampler,
        DEFAULT_COMFY_CONFIG.sampler
    );
    const [comfyScheduler, setComfyScheduler] = useLocalStorageState<string>(
        STORAGE_KEYS.comfyScheduler,
        DEFAULT_COMFY_CONFIG.scheduler
    );
    const [comfyTimeoutSec, setComfyTimeoutSec] = useLocalStorageState<number>(
        STORAGE_KEYS.comfyTimeoutSec,
        DEFAULT_COMFY_CONFIG.timeoutSec
    );
    const [comfyStatus, setComfyStatus] = useState<ComfyStatusInfo>({
        online: false,
        version: '',
        device: '',
        error: ''
    });
    const [comfyOptions, setComfyOptions] = useState<ComfyOptionsCatalog>({
        unet: [],
        clip: [],
        vae: [],
        lora: [],
        sampler: [],
        scheduler: []
    });
    const comfyRefreshId = useRef(0);
    const [customImageStyles, setCustomImageStyles] = useLocalStorageState<ImageStylePreset[]>(
        STORAGE_KEYS.customImageStyles,
        []
    );

    return {
        imageProvider,
        setImageProvider,
        imageModel,
        setImageModel,
        geminiImageModelsList,
        setGeminiImageModelsList,
        openRouterImageModelsList,
        setOpenRouterImageModelsList,
        isFetchingImageModels,
        setIsFetchingImageModels,
        imageApiKey,
        setImageApiKey,
        comfyUrl,
        setComfyUrl,
        comfyUnet,
        setComfyUnet,
        comfyClip,
        setComfyClip,
        comfyVae,
        setComfyVae,
        comfyLora,
        setComfyLora,
        comfyLoraStrength,
        setComfyLoraStrength,
        comfySteps,
        setComfySteps,
        comfyCfg,
        setComfyCfg,
        comfySampler,
        setComfySampler,
        comfyScheduler,
        setComfyScheduler,
        comfyTimeoutSec,
        setComfyTimeoutSec,
        comfyStatus,
        setComfyStatus,
        comfyOptions,
        setComfyOptions,
        comfyRefreshId,
        customImageStyles,
        setCustomImageStyles
    };
}

interface UseImageApiClientParams {
    imageStore: ImageStore;
    storyId: string | undefined;
    apiKey: string;
    openRouterKey: string;
    getLlmKeys?: () => { apiKey: string; openRouterKey: string };
    settings: ReturnType<typeof useImageApiSettings>;
}

/** Builds callImageAPI: resolves portrait references for providers that accept them, then dispatches through generateLoggedImage. */
export function useImageApiClient({
    imageStore,
    storyId,
    apiKey,
    openRouterKey,
    getLlmKeys,
    settings
}: UseImageApiClientParams) {
    const {
        imageApiKey,
        imageModel,
        setImageModel,
        imageProvider,
        comfyUrl,
        comfyUnet,
        comfyClip,
        comfyVae,
        comfyLora,
        comfyLoraStrength,
        comfySteps,
        comfyCfg,
        comfySampler,
        comfyScheduler,
        comfyTimeoutSec
    } = settings;

    const callImageAPI = useCallback(
        async (
            prompt: string,
            aspectRatio = '1:1',
            shown: ReadonlyArray<Partial<CastMember>> = []
        ): Promise<string> => {
            const keys = getLlmKeys ? getLlmKeys() : { apiKey, openRouterKey };
            // The people in the picture bring their portraits, where the provider can look at them.
            const references = takesImageReferences(imageProvider, imageModel)
                ? await loadPortraitReferences(imageStore, storyId, shown)
                : [];
            return generateLoggedImage(prompt, aspectRatio, {
                references,
                provider: imageProvider,
                model: imageModel,
                apiKey: imageApiKey,
                fallbackGeminiKey: keys.apiKey,
                fallbackOpenRouterKey: keys.openRouterKey,
                onModelMigrated: setImageModel,
                comfy: {
                    url: comfyUrl,
                    unet: comfyUnet,
                    clip: comfyClip,
                    vae: comfyVae,
                    lora: comfyLora,
                    loraStrength: comfyLoraStrength,
                    steps: comfySteps,
                    cfg: comfyCfg,
                    sampler: comfySampler,
                    scheduler: comfyScheduler,
                    timeoutSec: comfyTimeoutSec
                }
            });
        },
        [
            apiKey,
            comfyCfg,
            comfyClip,
            comfyLora,
            comfyLoraStrength,
            comfySampler,
            comfyScheduler,
            comfySteps,
            comfyTimeoutSec,
            comfyUnet,
            comfyUrl,
            comfyVae,
            getLlmKeys,
            imageApiKey,
            imageModel,
            imageProvider,
            imageStore,
            openRouterKey,
            storyId
        ]
    );

    return { callImageAPI };
}
