/**
 * @module hooks/useModelSettingsState
 * Provider/model/thinking-bucket state for the model catalog: all localStorage-backed
 * settings, session-cache persistence, and the settings-snapshot accessors. Returns the
 * public result surface (`publicState`), fetcher-internal state (`internalState`), and
 * the stable callbacks.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ANTHROPIC_DEFAULT_MODELS,
    DEFAULT_API_TIMEOUT_SEC,
    DEFAULT_LLM_MODELS,
    DEFAULT_SAVED_MODELS,
    DEFAULT_SERVICE_URLS,
    DEFAULT_THINKING_BUDGETS,
    DEFAULT_TOKEN_LIMITS,
    NANO_GPT_DEFAULT_MODELS,
    STORAGE_KEYS,
    resolveStoredApiTimeout
} from '@/config';
import {
    type CodexModelInfo,
    type EffectiveModelConfig,
    getDefaultModelForProvider as resolveDefaultModelForProvider,
    getEffectiveModelConfig as resolveEffectiveModelConfig,
    type KoboldStatusResult,
    type OpenRouterCatalogModel,
    type ProviderModelSettings,
    sanitizeLocalKoboldModel as resolveSanitizedKoboldModel
} from '@/services/llm';
import { CLI_BRIDGE_DEFAULT_URLS, isCliBridgeProvider, type ModelDescriptor } from '@/types';
import { safeLocalStorageSet, safeSessionStorageSet } from '@/utils';
import { useLocalStorageState } from './useLocalStorageState';
import type { NanoGptCatalogEntry } from './useModelSearch';
import { useSettingsMirror } from './useSettingsMirror';

/** Owns every model-catalog state slice; `showToast` is kept behind a ref for stable callbacks. */
export function useModelSettingsState(
    showToast: (message: string, variant?: 'success' | 'error' | 'info' | 'warning') => void
) {
    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;
    const stableShowToast = useCallback(
        (message: string, variant?: 'success' | 'error' | 'info' | 'warning') => {
            showToastRef.current(message, variant);
        },
        []
    );
    const [enableReview, setEnableReview] = useLocalStorageState(STORAGE_KEYS.enableReview, true);
    const [enableStylePolish, setEnableStylePolish] = useLocalStorageState(STORAGE_KEYS.enableStylePolish, true);
    const [enableAudioDramaDirectionPass, setEnableAudioDramaDirectionPass] = useLocalStorageState(
        STORAGE_KEYS.enableAudioDramaDirection,
        true
    );
    const [apiProvider, setApiProvider] = useLocalStorageState(STORAGE_KEYS.apiProvider, 'gemini');
    const [embeddingProvider, setEmbeddingProvider] = useLocalStorageState(
        STORAGE_KEYS.embeddingProvider,
        () => (isCliBridgeProvider(apiProvider) || apiProvider === 'anthropic' ? 'gemini' : apiProvider)
    );
    const [apiKey, setApiKey] = useLocalStorageState(STORAGE_KEYS.geminiApiKey, '');
    const [apiTimeout, setApiTimeout] = useLocalStorageState(
        STORAGE_KEYS.apiTimeout,
        DEFAULT_API_TIMEOUT_SEC,
        {
            parse: (raw) => {
                const migratedFlag = localStorage.getItem(STORAGE_KEYS.apiTimeoutMigratedV2);
                const { value, didMigrate } = resolveStoredApiTimeout(raw, migratedFlag);
                if (didMigrate) {
                    safeLocalStorageSet(STORAGE_KEYS.apiTimeout, value);
                }
                // Mirrors the old persistence effect, which stamped the migration
                // flag on every mount so a deliberate 120s is never re-migrated.
                safeLocalStorageSet(STORAGE_KEYS.apiTimeoutMigratedV2, 'true');
                return value;
            }
        }
    );
    const [geminiModel, setGeminiModel] = useLocalStorageState<string>(
        STORAGE_KEYS.geminiModel,
        DEFAULT_LLM_MODELS.gemini
    );
    const [geminiModelsList, setGeminiModelsList] = useState<string[]>([]);
    const [openRouterKey, setOpenRouterKey] = useLocalStorageState(STORAGE_KEYS.openRouterKey, '');
    const [openRouterModel, setOpenRouterModel] = useLocalStorageState<string>(
        STORAGE_KEYS.openRouterModel,
        DEFAULT_LLM_MODELS.openrouter
    );
    const [openRouterMaxTokens, setOpenRouterMaxTokens] = useLocalStorageState(
        STORAGE_KEYS.openRouterMaxTokens,
        DEFAULT_TOKEN_LIMITS.openRouterMaxTokens,
        { parse: (raw) => (raw !== null ? parseInt(raw, 10) : DEFAULT_TOKEN_LIMITS.openRouterMaxTokens) }
    );
    const [nanoGptKey, setNanoGptKey] = useLocalStorageState(STORAGE_KEYS.nanoGptKey, '');
    const [nanoGptModel, setNanoGptModel] = useLocalStorageState<string>(
        STORAGE_KEYS.nanoGptModel,
        DEFAULT_LLM_MODELS.nanogpt
    );
    const [anthropicKey, setAnthropicKey] = useLocalStorageState(STORAGE_KEYS.anthropicKey, '');
    const [anthropicModel, setAnthropicModel] = useLocalStorageState<string>(
        STORAGE_KEYS.anthropicModel,
        DEFAULT_LLM_MODELS.anthropic
    );
    const [anthropicModelsList, setAnthropicModelsList] = useState<ModelDescriptor[]>(() => [
        ...ANTHROPIC_DEFAULT_MODELS
    ]);
    const anthropicRefreshId = useRef(0);
    const [koboldUrl, setKoboldUrl] = useLocalStorageState<string>(
        STORAGE_KEYS.koboldUrl,
        DEFAULT_SERVICE_URLS.koboldcpp
    );
    const [koboldModel, setKoboldModel] = useLocalStorageState<string>(
        STORAGE_KEYS.koboldModel,
        DEFAULT_LLM_MODELS.koboldcpp
    );
    const [codexUrl, setCodexUrl] = useLocalStorageState<string>(
        STORAGE_KEYS.codexUrl,
        CLI_BRIDGE_DEFAULT_URLS.codex
    );
    const [codexModel, setCodexModel] = useLocalStorageState(
        STORAGE_KEYS.codexModel,
        DEFAULT_LLM_MODELS.codex,
        { parse: (raw) => raw ?? DEFAULT_LLM_MODELS.codex }
    );
    const [codexModelsList, setCodexModelsList] = useState<CodexModelInfo[]>([]);
    const [codexStatus, setCodexStatus] = useState<KoboldStatusResult>({
        online: false,
        model: null,
        error: null
    });
    const [codexEmbeddingStatus, setCodexEmbeddingStatus] = useState<Record<
        string,
        unknown
    > | null>(null);
    const codexRefreshId = useRef(0);
    const [claudeUrl, setClaudeUrl] = useLocalStorageState<string>(
        STORAGE_KEYS.claudeUrl,
        CLI_BRIDGE_DEFAULT_URLS.claude
    );
    const [claudeModel, setClaudeModel] = useLocalStorageState(
        STORAGE_KEYS.claudeModel,
        DEFAULT_LLM_MODELS.claude,
        { parse: (raw) => raw ?? DEFAULT_LLM_MODELS.claude }
    );
    const [claudeModelsList, setClaudeModelsList] = useState<CodexModelInfo[]>([]);
    const [claudeStatus, setClaudeStatus] = useState<KoboldStatusResult>({
        online: false,
        model: null,
        error: null
    });
    const claudeRefreshId = useRef(0);
    const [basaltUrl, setBasaltUrl] = useLocalStorageState<string>(
        STORAGE_KEYS.basaltUrl,
        DEFAULT_SERVICE_URLS.basalt
    );
    const [basaltModel, setBasaltModel] = useLocalStorageState(
        STORAGE_KEYS.basaltModel,
        DEFAULT_LLM_MODELS.basalt,
        { parse: (raw) => raw ?? DEFAULT_LLM_MODELS.basalt }
    );
    const [basaltModelsList, setBasaltModelsList] = useState<CodexModelInfo[]>([]);
    const [basaltStatus, setBasaltStatus] = useState<KoboldStatusResult>({
        online: false,
        model: null,
        error: null
    });
    const basaltRefreshId = useRef(0);
    const [savedModels, setSavedModels] = useLocalStorageState<string[]>(
        STORAGE_KEYS.savedModels,
        () => [...DEFAULT_SAVED_MODELS]
    );

    const [openRouterModelsList, setOpenRouterModelsList] = useState<OpenRouterCatalogModel[]>(() => {
        const cached = localStorage.getItem(STORAGE_KEYS.openRouterModelsCache);
        return cached ? (JSON.parse(cached) as OpenRouterCatalogModel[]) : [];
    });
    const [nanoGptModelsList, setNanoGptModelsList] = useState<NanoGptCatalogEntry[]>(() => {
        const cached = localStorage.getItem(STORAGE_KEYS.nanoGptModelsCache);
        return cached
            ? (JSON.parse(cached) as NanoGptCatalogEntry[])
            : [...NANO_GPT_DEFAULT_MODELS];
    });
    const [koboldStatus, setKoboldStatus] = useState('idle');
    const [koboldLoadedModel, setKoboldLoadedModel] = useState(
        koboldModel || DEFAULT_LLM_MODELS.koboldcpp
    );
    const [koboldError, setKoboldError] = useState<string | null>(null);

    const [devProvider, setDevProvider] = useLocalStorageState(
        STORAGE_KEYS.devProvider,
        () => localStorage.getItem(STORAGE_KEYS.apiProvider) || 'gemini'
    );
    const [devModel, setDevModel] = useLocalStorageState(
        STORAGE_KEYS.devModel,
        () => localStorage.getItem(STORAGE_KEYS.geminiModel) || DEFAULT_LLM_MODELS.gemini
    );
    const [reviewProvider, setReviewProvider] = useLocalStorageState(STORAGE_KEYS.reviewProvider, '');
    const [reviewModel, setReviewModel] = useLocalStorageState(STORAGE_KEYS.reviewModel, '');
    const [proseProvider, setProseProvider] = useLocalStorageState(STORAGE_KEYS.proseProvider, '');
    const [proseModel, setProseModel] = useLocalStorageState(STORAGE_KEYS.proseModel, '');

    const [useProseModel, setUseProseModel] = useLocalStorageState(STORAGE_KEYS.useProseModel, false);
    const [geminiProseModel, setGeminiProseModel] = useLocalStorageState(STORAGE_KEYS.geminiProseModel, '');
    const [openRouterProseModel, setOpenRouterProseModel] = useLocalStorageState(
        STORAGE_KEYS.openRouterProseModel,
        ''
    );
    const [nanoGptProseModel, setNanoGptProseModel] = useLocalStorageState(STORAGE_KEYS.nanoGptProseModel, '');
    const [koboldProseModel, setKoboldProseModel] = useLocalStorageState(STORAGE_KEYS.koboldProseModel, '');
    const [codexProseModel, setCodexProseModel] = useLocalStorageState(STORAGE_KEYS.codexProseModel, '');

    const [enableThinkingAct, setEnableThinkingAct] = useLocalStorageState(
        STORAGE_KEYS.enableThinkingAct,
        true
    );
    const [enableThinkingScene, setEnableThinkingScene] = useLocalStorageState(
        STORAGE_KEYS.enableThinkingScene,
        true
    );
    const [enableThinkingWriting, setEnableThinkingWriting] = useLocalStorageState(
        STORAGE_KEYS.enableThinkingWriting,
        true
    );

    const [thinkingBudgetStoryArc, setThinkingBudgetStoryArc] = useLocalStorageState(
        STORAGE_KEYS.thinkingBudgetStoryArc,
        DEFAULT_THINKING_BUDGETS.storyArc,
        { parse: (raw) => (raw !== null ? parseInt(raw, 10) : DEFAULT_THINKING_BUDGETS.storyArc) }
    );
    const [thinkingBudgetAct, setThinkingBudgetAct] = useLocalStorageState(
        STORAGE_KEYS.thinkingBudgetAct,
        DEFAULT_THINKING_BUDGETS.act,
        { parse: (raw) => (raw !== null ? parseInt(raw, 10) : DEFAULT_THINKING_BUDGETS.act) }
    );
    const [thinkingBudgetScene, setThinkingBudgetScene] = useLocalStorageState(
        STORAGE_KEYS.thinkingBudgetScene,
        DEFAULT_THINKING_BUDGETS.scene,
        { parse: (raw) => (raw !== null ? parseInt(raw, 10) : DEFAULT_THINKING_BUDGETS.scene) }
    );
    const [thinkingBudgetWriting, setThinkingBudgetWriting] = useLocalStorageState(
        STORAGE_KEYS.thinkingBudgetWriting,
        DEFAULT_THINKING_BUDGETS.writing,
        { parse: (raw) => (raw !== null ? parseInt(raw, 10) : DEFAULT_THINKING_BUDGETS.writing) }
    );

    // Persist session-cached model lists
    useEffect(() => {
        if (openRouterModelsList.length > 0) {
            safeSessionStorageSet(STORAGE_KEYS.openRouterModelsCache, openRouterModelsList);
        }
    }, [openRouterModelsList]);
    useEffect(() => {
        if (nanoGptModelsList.length > 0) {
            safeSessionStorageSet(STORAGE_KEYS.nanoGptModelsCache, nanoGptModelsList);
        }
    }, [nanoGptModelsList]);

    const getModelSettingsSnapshot = useCallback(
        (): ProviderModelSettings => ({
            apiProvider,
            devProvider,
            devModel,
            reviewProvider,
            reviewModel,
            proseProvider,
            proseModel,
            geminiModel,
            openRouterModel,
            nanoGptModel,
            anthropicModel,
            codexModel,
            claudeModel,
            basaltModel,
            koboldModel,
            koboldLoadedModel
        }),
        [
            anthropicModel,
            apiProvider,
            basaltModel,
            claudeModel,
            codexModel,
            devModel,
            devProvider,
            geminiModel,
            koboldLoadedModel,
            koboldModel,
            nanoGptModel,
            openRouterModel,
            proseModel,
            proseProvider,
            reviewModel,
            reviewProvider
        ]
    );

    useSettingsMirror({
        ...getModelSettingsSnapshot(),
        apiKey,
        openRouterKey,
        nanoGptKey,
        anthropicKey,
        enableReview
    });

    const getDefaultModelForProvider = useCallback(
        (prov: string): string => resolveDefaultModelForProvider(prov, getModelSettingsSnapshot()),
        [getModelSettingsSnapshot]
    );

    const sanitizeLocalKoboldModel = useCallback(
        (candidate: string): string =>
            resolveSanitizedKoboldModel(candidate, getModelSettingsSnapshot()),
        [getModelSettingsSnapshot]
    );

    const getEffectiveModelConfig = useCallback(
        (role = 'dev'): EffectiveModelConfig =>
            resolveEffectiveModelConfig(role, getModelSettingsSnapshot()),
        [getModelSettingsSnapshot]
    );

    return {
        publicState: {
            enableReview,
            setEnableReview,
            enableStylePolish,
            setEnableStylePolish,
            enableAudioDramaDirectionPass,
            setEnableAudioDramaDirectionPass,
            apiProvider,
            setApiProvider,
            embeddingProvider,
            setEmbeddingProvider,
            apiKey,
            setApiKey,
            apiTimeout,
            setApiTimeout,
            geminiModel,
            setGeminiModel,
            geminiModelsList,
            openRouterKey,
            setOpenRouterKey,
            openRouterModel,
            setOpenRouterModel,
            openRouterMaxTokens,
            setOpenRouterMaxTokens,
            nanoGptKey,
            setNanoGptKey,
            nanoGptModel,
            setNanoGptModel,
            anthropicKey,
            setAnthropicKey,
            anthropicModel,
            setAnthropicModel,
            anthropicModelsList,
            koboldUrl,
            setKoboldUrl,
            koboldModel,
            setKoboldModel,
            codexUrl,
            setCodexUrl,
            codexModel,
            setCodexModel,
            codexModelsList,
            codexStatus,
            codexEmbeddingStatus,
            claudeUrl,
            setClaudeUrl,
            claudeModel,
            setClaudeModel,
            claudeModelsList,
            claudeStatus,
            basaltUrl,
            setBasaltUrl,
            basaltModel,
            setBasaltModel,
            basaltModelsList,
            basaltStatus,
            savedModels,
            setSavedModels,
            openRouterModelsList,
            nanoGptModelsList,
            koboldStatus,
            koboldLoadedModel,
            koboldError,
            devProvider,
            setDevProvider,
            devModel,
            setDevModel,
            reviewProvider,
            setReviewProvider,
            reviewModel,
            setReviewModel,
            proseProvider,
            setProseProvider,
            proseModel,
            setProseModel,
            useProseModel,
            setUseProseModel,
            geminiProseModel,
            setGeminiProseModel,
            openRouterProseModel,
            setOpenRouterProseModel,
            nanoGptProseModel,
            setNanoGptProseModel,
            koboldProseModel,
            setKoboldProseModel,
            codexProseModel,
            setCodexProseModel,
            enableThinkingAct,
            setEnableThinkingAct,
            enableThinkingScene,
            setEnableThinkingScene,
            enableThinkingWriting,
            setEnableThinkingWriting,
            thinkingBudgetStoryArc,
            setThinkingBudgetStoryArc,
            thinkingBudgetAct,
            setThinkingBudgetAct,
            thinkingBudgetScene,
            setThinkingBudgetScene,
            thinkingBudgetWriting,
            setThinkingBudgetWriting,
        },
        internalState: {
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
        },
        stableShowToast,
        getModelSettingsSnapshot,
        getDefaultModelForProvider,
        sanitizeLocalKoboldModel,
        getEffectiveModelConfig
    };
}

export type UseModelSettingsStateResult = ReturnType<typeof useModelSettingsState>;
