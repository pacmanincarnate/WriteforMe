/**
 * @module hooks/useStoryImagesTypes
 * Shared contracts for the story-images hook family: loaded-image map, the public
 * useStoryImages params/result, and the cover/portrait & scene/beat sub-hook params.
 */

import type { ChangeEvent, Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { ImageStylePreset } from '@/config';
import type { ComfyOptionsCatalog, ComfyStatusInfo } from '@/services/images';
import type { GeminiImageModelInfo, OpenRouterImageModelInfo } from '@/services/llm';
import type { ImageStore } from '@/services/storage';
import type { CastMember } from '@/types';

export type LoadedImagesMap = {
    cover?: string | null;
    portraits?: Record<string, string>;
    [key: string]: unknown;
};

export interface UseStoryImagesParams {
    story: Record<string, unknown> | null | undefined;
    selectedSequence: number | null;
    selectedScene: number | null;
    apiKey?: string;
    openRouterKey?: string;
    getLlmKeys?: () => { apiKey: string; openRouterKey: string };
    callAI: (
        prompt: string,
        systemPrompt: string,
        isJson?: boolean,
        logName?: string,
        modelRoleOrSize?: string
    ) => Promise<string>;
    showToast: (
        message: string,
        variant?: 'success' | 'error' | 'info' | 'warning',
        options?: { goTo?: string }
    ) => void;
    requestConfirm: (options: {
        title: string;
        message: string;
        confirmLabel?: string;
        danger?: boolean;
        onConfirm: () => void | Promise<void>;
    }) => void;
    notifyAlert?: (message: string) => void;
    imageStoreInstance?: ImageStore;
}

export interface UseStoryImagesResult {
    imageStore: ImageStore;
    imageProvider: string;
    setImageProvider: Dispatch<SetStateAction<string>>;
    imageModel: string;
    setImageModel: Dispatch<SetStateAction<string>>;
    geminiImageModelsList: GeminiImageModelInfo[];
    setGeminiImageModelsList: Dispatch<SetStateAction<GeminiImageModelInfo[]>>;
    openRouterImageModelsList: OpenRouterImageModelInfo[];
    setOpenRouterImageModelsList: Dispatch<SetStateAction<OpenRouterImageModelInfo[]>>;
    isFetchingImageModels: boolean;
    setIsFetchingImageModels: Dispatch<SetStateAction<boolean>>;
    imageApiKey: string;
    setImageApiKey: Dispatch<SetStateAction<string>>;
    comfyUrl: string;
    setComfyUrl: Dispatch<SetStateAction<string>>;
    comfyUnet: string;
    setComfyUnet: Dispatch<SetStateAction<string>>;
    comfyClip: string;
    setComfyClip: Dispatch<SetStateAction<string>>;
    comfyVae: string;
    setComfyVae: Dispatch<SetStateAction<string>>;
    comfyLora: string;
    setComfyLora: Dispatch<SetStateAction<string>>;
    comfyLoraStrength: number;
    setComfyLoraStrength: Dispatch<SetStateAction<number>>;
    comfySteps: number;
    setComfySteps: Dispatch<SetStateAction<number>>;
    comfyCfg: number;
    setComfyCfg: Dispatch<SetStateAction<number>>;
    comfySampler: string;
    setComfySampler: Dispatch<SetStateAction<string>>;
    comfyScheduler: string;
    setComfyScheduler: Dispatch<SetStateAction<string>>;
    comfyTimeoutSec: number;
    setComfyTimeoutSec: Dispatch<SetStateAction<number>>;
    comfyStatus: ComfyStatusInfo;
    setComfyStatus: Dispatch<SetStateAction<ComfyStatusInfo>>;
    comfyOptions: ComfyOptionsCatalog;
    setComfyOptions: Dispatch<SetStateAction<ComfyOptionsCatalog>>;
    comfyRefreshId: MutableRefObject<number>;
    customImageStyles: ImageStylePreset[];
    setCustomImageStyles: Dispatch<SetStateAction<ImageStylePreset[]>>;
    loadedImages: LoadedImagesMap;
    setLoadedImages: Dispatch<SetStateAction<LoadedImagesMap>>;
    portraitLoading: Record<string, boolean>;
    portraitReload: number;
    setPortraitReload: Dispatch<SetStateAction<number>>;
    loadingCover: boolean;
    loadingImages: Record<string, boolean>;
    newStyleName: string;
    setNewStyleName: Dispatch<SetStateAction<string>>;
    newStyleDesc: string;
    setNewStyleDesc: Dispatch<SetStateAction<string>>;
    callImageAPI: (
        prompt: string,
        aspectRatio?: string,
        shown?: ReadonlyArray<Partial<CastMember>>
    ) => Promise<string>;
    generateCoverImage: () => Promise<void>;
    updateCharacterPortrait: (
        c: (Partial<CastMember> & Record<string, unknown>) | null | undefined,
        createDataUrl: () => Promise<string | null>,
        successMessage: string,
        errorPrefix: string
    ) => Promise<void>;
    generateCharacterPortrait: (
        c: (Partial<CastMember> & Record<string, unknown>) | null | undefined
    ) => Promise<void>;
    uploadCharacterPortrait: (
        c: (Partial<CastMember> & Record<string, unknown>) | null | undefined,
        file: File | null | undefined
    ) => Promise<void>;
    removeCharacterPortrait: (
        c: (Partial<CastMember> & Record<string, unknown>) | null | undefined
    ) => Promise<void>;
    deleteCoverImage: () => Promise<void>;
    handleCoverUpload: (event: ChangeEvent<HTMLInputElement>) => void;
    generateBeatImage: (seqIdx?: number, sceneIdx?: number, beatIdx?: number) => Promise<void>;
    deleteBeatImage: (seqIdx?: number, sceneIdx?: number, beatIdx?: number) => Promise<void>;
    generateSceneImage: (seqIdx?: number | null, sceneIdx?: number | null) => Promise<void>;
    deleteSceneImage: (seqIdx?: number | null, sceneIdx?: number | null) => Promise<void>;
}

export interface UseCoverAndPortraitImagesParams {
    story: Record<string, unknown> | null | undefined;
    storyId: string | undefined;
    callAI: (
        prompt: string,
        systemPrompt: string,
        isJson?: boolean,
        logName?: string,
        modelRoleOrSize?: string
    ) => Promise<string>;
    callImageAPI: (
        prompt: string,
        aspectRatio?: string,
        shown?: ReadonlyArray<Partial<CastMember>>
    ) => Promise<string>;
    imageStore: ImageStore;
    customImageStyles: ImageStylePreset[];
    loadingCover: boolean;
    raiseAlert: (msg: string) => void;
    showToast: (
        message: string,
        variant?: 'success' | 'error' | 'info' | 'warning',
        options?: { goTo?: string }
    ) => void;
    requestConfirm: (options: {
        title: string;
        message: string;
        confirmLabel?: string;
        danger?: boolean;
        onConfirm: () => void | Promise<void>;
    }) => void;
    setLoadedImages: Dispatch<SetStateAction<LoadedImagesMap>>;
    setPortraitLoading: Dispatch<SetStateAction<Record<string, boolean>>>;
    setLoadingCover: Dispatch<SetStateAction<boolean>>;
    portraitOperations: MutableRefObject<Set<string>>;
    portraitRevisions: MutableRefObject<Map<string, number>>;
    portraitStoryId: MutableRefObject<string | undefined>;
}

export interface UseSceneAndBeatImagesParams {
    story: Record<string, unknown> | null | undefined;
    selectedSequence: number | null;
    selectedScene: number | null;
    storyId: string | undefined;
    callAI: (
        prompt: string,
        systemPrompt: string,
        isJson?: boolean,
        logName?: string,
        modelRoleOrSize?: string
    ) => Promise<string>;
    callImageAPI: (
        prompt: string,
        aspectRatio?: string,
        shown?: ReadonlyArray<Partial<CastMember>>
    ) => Promise<string>;
    imageStore: ImageStore;
    customImageStyles: ImageStylePreset[];
    raiseAlert: (msg: string) => void;
    showToast: (
        message: string,
        variant?: 'success' | 'error' | 'info' | 'warning',
        options?: { goTo?: string }
    ) => void;
    requestConfirm: (options: {
        title: string;
        message: string;
        confirmLabel?: string;
        danger?: boolean;
        onConfirm: () => void | Promise<void>;
    }) => void;
    setLoadedImages: Dispatch<SetStateAction<LoadedImagesMap>>;
    setLoadingImages: Dispatch<SetStateAction<Record<string, boolean>>>;
}
