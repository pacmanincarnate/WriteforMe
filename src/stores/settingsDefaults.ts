/**
 * @module stores/settingsDefaults
 * Rebuilds the initial settings state from localStorage/sessionStorage, including
 * legacy migrations (colour schemes, API timeout, reader & audio drama settings).
 */

import {
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    DEFAULT_BANNED_PHRASES,
    DEFAULT_COMFY_CONFIG,
    DEFAULT_DARK_SCHEME,
    DEFAULT_IMAGE_MODELS,
    DEFAULT_LLM_MODELS,
    DEFAULT_READER_SETTINGS,
    DEFAULT_SAVED_MODELS,
    DEFAULT_SERVICE_URLS,
    DEFAULT_THINKING_BUDGETS,
    DEFAULT_TOKEN_LIMITS,
    LIGHT_SCHEME,
    NANO_GPT_DEFAULT_MODELS,
    STORAGE_KEYS,
    clampReaderTextSize,
    clampUiScale,
    cleanInterfaceFont,
    cleanMotion,
    migrateAudioDramaSettings,
    resolveStoredApiTimeout,
    type AudioDramaSettings,
    type ReaderSettings
} from '@/config';
import { isPalette } from '@/domain/appearance';
import { normalizeSlopConfig } from '@/domain/slop';
import type { GeminiImageModelInfo, OpenRouterImageModelInfo } from '@/services/llm';
import {
    CLI_BRIDGE_DEFAULT_URLS,
    isCliBridgeProvider,
    type ModelDescriptor,
    type SlopConfig
} from '@/types';
import { resolveColorScheme, systemPrefersDark } from './colorSchemeDom';
import type { SettingsState } from './settingsStoreTypes';
import {
    readSessionJson,
    readStorageBool,
    readStorageInt,
    readStorageJson,
    readStorageNullableString,
    readStorageNumber,
    readStorageString,
    writeStorageValue
} from './storageHelpers';

type ColorSchemeState = Pick<
    SettingsState,
    'theme' | 'colorScheme' | 'darkScheme' | 'themeFollowsSystem' | 'customPalette'
>;

/** A browser that only ever saved `theme` (before colour schemes) keeps its light or dark. */
function readInitialColorScheme(): ColorSchemeState {
    const savedTheme = readStorageString(STORAGE_KEYS.theme, 'light');
    const savedPalette = readStorageJson<unknown>(STORAGE_KEYS.customPalette, null);
    const customPalette = isPalette(savedPalette) ? savedPalette : null;
    const themeFollowsSystem = readStorageBool(STORAGE_KEYS.themeFollowsSystem, false);
    const savedDark = resolveColorScheme(
        readStorageString(STORAGE_KEYS.darkScheme, DEFAULT_DARK_SCHEME),
        customPalette,
        true
    );
    const darkScheme = savedDark.theme === 'dark' ? savedDark.id : DEFAULT_DARK_SCHEME;
    const wanted = themeFollowsSystem
        ? systemPrefersDark()
            ? darkScheme
            : LIGHT_SCHEME
        : readStorageString(
              STORAGE_KEYS.colorScheme,
              savedTheme === 'dark' ? darkScheme : LIGHT_SCHEME
          );
    const resolved = resolveColorScheme(wanted, customPalette, savedTheme === 'dark');
    return {
        theme: resolved.theme,
        colorScheme: resolved.id,
        darkScheme,
        themeFollowsSystem,
        customPalette
    };
}

export function readInitialSettingsState(): SettingsState {
    const apiProvider = readStorageString(STORAGE_KEYS.apiProvider, 'gemini');
    const embeddingProvider =
        readStorageString(STORAGE_KEYS.embeddingProvider) ||
        (isCliBridgeProvider(apiProvider) || apiProvider === 'anthropic'
                ? 'gemini'
                : apiProvider);
    const geminiModel = readStorageString(STORAGE_KEYS.geminiModel, DEFAULT_LLM_MODELS.gemini);
    const koboldModel = readStorageString(STORAGE_KEYS.koboldModel, DEFAULT_LLM_MODELS.koboldcpp);

    const rawImageModel = readStorageString(STORAGE_KEYS.imageModel);
    const imageModel =
        rawImageModel && rawImageModel !== 'imagen-3.0-generate-002'
            ? rawImageModel
            : DEFAULT_IMAGE_MODELS.gemini;

    const bannedPhrases = readStorageJson<string[]>(
        STORAGE_KEYS.bannedPhrases,
        [...DEFAULT_BANNED_PHRASES]
    );
    const rawSlop = readStorageJson<Partial<SlopConfig> | null>(
        STORAGE_KEYS.slopConfigV1,
        null
    );
    const slopConfig = normalizeSlopConfig(rawSlop, bannedPhrases);

    const savedReader = readStorageJson<Partial<ReaderSettings> | null>(
        STORAGE_KEYS.readerSettings,
        null
    );
    const normalizedReader: ReaderSettings = savedReader
        ? {
              ...DEFAULT_READER_SETTINGS,
              ...savedReader,
              fontSize: clampReaderTextSize(savedReader.fontSize),
              ttsDevice: savedReader.ttsDevice === 'auto' ? 'wasm' : savedReader.ttsDevice || 'wasm'
          }
        : { ...DEFAULT_READER_SETTINGS };

    const savedAudioDrama = readStorageJson<Partial<AudioDramaSettings> | null>(
        STORAGE_KEYS.audioDramaSettings,
        null
    );
    const audioDramaSettings: AudioDramaSettings = savedAudioDrama
        ? migrateAudioDramaSettings(savedAudioDrama)
        : { ...DEFAULT_AUDIO_DRAMA_SETTINGS };

    const rawApiTimeout = readStorageNullableString(STORAGE_KEYS.apiTimeout);
    const migratedApiTimeoutFlag = readStorageNullableString(STORAGE_KEYS.apiTimeoutMigratedV2);
    const { value: resolvedApiTimeout, didMigrate: didMigrateApiTimeout } = resolveStoredApiTimeout(
        rawApiTimeout,
        migratedApiTimeoutFlag
    );
    if (didMigrateApiTimeout) {
        writeStorageValue(STORAGE_KEYS.apiTimeout, resolvedApiTimeout);
    }
    if (didMigrateApiTimeout || (rawApiTimeout !== null && migratedApiTimeoutFlag !== 'true')) {
        writeStorageValue(STORAGE_KEYS.apiTimeoutMigratedV2, 'true');
    }

    return {
        ...readInitialColorScheme(),
        uiScale: clampUiScale(readStorageNullableString(STORAGE_KEYS.uiScale)),
        interfaceFont: cleanInterfaceFont(readStorageNullableString(STORAGE_KEYS.interfaceFont)),
        motion: cleanMotion(readStorageNullableString(STORAGE_KEYS.motion)),
        enableReview: readStorageBool(STORAGE_KEYS.enableReview, true),
        enableStylePolish: readStorageBool(STORAGE_KEYS.enableStylePolish, true),
        enableAudioDramaDirectionPass: readStorageBool(
            STORAGE_KEYS.enableAudioDramaDirection,
            true
        ),
        apiProvider,
        embeddingProvider,
        apiKey: readStorageString(STORAGE_KEYS.geminiApiKey, ''),
        apiTimeout: resolvedApiTimeout,
        geminiModel,
        openRouterKey: readStorageString(STORAGE_KEYS.openRouterKey, ''),
        openRouterModel: readStorageString(
            STORAGE_KEYS.openRouterModel,
            DEFAULT_LLM_MODELS.openrouter
        ),
        openRouterMaxTokens: readStorageInt(
            STORAGE_KEYS.openRouterMaxTokens,
            DEFAULT_TOKEN_LIMITS.openRouterMaxTokens
        ),
        nanoGptKey: readStorageString(STORAGE_KEYS.nanoGptKey, ''),
        nanoGptModel: readStorageString(STORAGE_KEYS.nanoGptModel, DEFAULT_LLM_MODELS.nanogpt),
        anthropicKey: readStorageString(STORAGE_KEYS.anthropicKey, ''),
        anthropicModel: readStorageString(
            STORAGE_KEYS.anthropicModel,
            DEFAULT_LLM_MODELS.anthropic
        ),
        koboldUrl: readStorageString(STORAGE_KEYS.koboldUrl, DEFAULT_SERVICE_URLS.koboldcpp),
        koboldModel,
        koboldLoadedModel: koboldModel || DEFAULT_LLM_MODELS.koboldcpp,
        basaltUrl: readStorageString(STORAGE_KEYS.basaltUrl, DEFAULT_SERVICE_URLS.basalt),
        basaltModel: readStorageString(STORAGE_KEYS.basaltModel, DEFAULT_LLM_MODELS.basalt),
        codexUrl: readStorageString(STORAGE_KEYS.codexUrl, CLI_BRIDGE_DEFAULT_URLS.codex),
        codexModel: readStorageString(STORAGE_KEYS.codexModel, DEFAULT_LLM_MODELS.codex),
        claudeUrl: readStorageString(STORAGE_KEYS.claudeUrl, CLI_BRIDGE_DEFAULT_URLS.claude),
        claudeModel: readStorageString(STORAGE_KEYS.claudeModel, DEFAULT_LLM_MODELS.claude),
        savedModels: readStorageJson<string[]>(STORAGE_KEYS.savedModels, [
            ...DEFAULT_SAVED_MODELS
        ]),
        devProvider:
            readStorageString(STORAGE_KEYS.devProvider) ||
            readStorageString(STORAGE_KEYS.apiProvider) ||
            'gemini',
        devModel:
            readStorageString(STORAGE_KEYS.devModel) ||
            readStorageString(STORAGE_KEYS.geminiModel) ||
            DEFAULT_LLM_MODELS.gemini,
        reviewProvider: readStorageString(STORAGE_KEYS.reviewProvider, ''),
        reviewModel: readStorageString(STORAGE_KEYS.reviewModel, ''),
        proseProvider: readStorageString(STORAGE_KEYS.proseProvider, ''),
        proseModel: readStorageString(STORAGE_KEYS.proseModel, ''),
        useProseModel: readStorageBool(STORAGE_KEYS.useProseModel, false),
        geminiProseModel: readStorageString(STORAGE_KEYS.geminiProseModel, ''),
        openRouterProseModel: readStorageString(STORAGE_KEYS.openRouterProseModel, ''),
        nanoGptProseModel: readStorageString(STORAGE_KEYS.nanoGptProseModel, ''),
        koboldProseModel: readStorageString(STORAGE_KEYS.koboldProseModel, ''),
        codexProseModel: readStorageString(STORAGE_KEYS.codexProseModel, ''),
        enableThinkingAct: readStorageBool(STORAGE_KEYS.enableThinkingAct, true),
        enableThinkingScene: readStorageBool(STORAGE_KEYS.enableThinkingScene, true),
        enableThinkingWriting: readStorageBool(STORAGE_KEYS.enableThinkingWriting, true),
        thinkingBudgetStoryArc: readStorageInt(
            STORAGE_KEYS.thinkingBudgetStoryArc,
            DEFAULT_THINKING_BUDGETS.storyArc
        ),
        thinkingBudgetAct: readStorageInt(
            STORAGE_KEYS.thinkingBudgetAct,
            DEFAULT_THINKING_BUDGETS.act
        ),
        thinkingBudgetScene: readStorageInt(
            STORAGE_KEYS.thinkingBudgetScene,
            DEFAULT_THINKING_BUDGETS.scene
        ),
        thinkingBudgetWriting: readStorageInt(
            STORAGE_KEYS.thinkingBudgetWriting,
            DEFAULT_THINKING_BUDGETS.writing
        ),
        enableNarrativeLenses: readStorageBool(STORAGE_KEYS.enableNarrativeLensesV2, true),
        customModes: readStorageJson<Record<string, Record<string, unknown>>>(
            STORAGE_KEYS.customModes,
            {}
        ),
        bannedPhrases,
        slopConfig,
        cascadeSceneChanges: readStorageBool(STORAGE_KEYS.directiveCascade, true),
        verifyDirectiveEdits: readStorageBool(STORAGE_KEYS.directiveVerify, true),
        editorialUseDeepLLM: readStorageBool(STORAGE_KEYS.editorialDeepLlm, false),
        enableEditorialHarnessAutopilot: readStorageBool(STORAGE_KEYS.editorialAutopilot, true),
        enableMcpBridge: readStorageBool(STORAGE_KEYS.enableMcpBridge, false),
        imageProvider: readStorageString(STORAGE_KEYS.imageProvider, 'gemini'),
        imageModel,
        imageApiKey: readStorageString(STORAGE_KEYS.imageApiKey, ''),
        comfyUrl: readStorageString(STORAGE_KEYS.comfyUrl, DEFAULT_SERVICE_URLS.comfyui),
        comfyUnet: readStorageString(STORAGE_KEYS.comfyUnet, ''),
        comfyClip: readStorageString(STORAGE_KEYS.comfyClip, ''),
        comfyVae: readStorageString(STORAGE_KEYS.comfyVae, ''),
        comfyLora: readStorageString(STORAGE_KEYS.comfyLora, ''),
        comfyLoraStrength: readStorageNumber(
            STORAGE_KEYS.comfyLoraStrength,
            DEFAULT_COMFY_CONFIG.loraStrength
        ),
        comfySteps: readStorageNumber(STORAGE_KEYS.comfySteps, DEFAULT_COMFY_CONFIG.steps),
        comfyCfg: readStorageNumber(STORAGE_KEYS.comfyCfg, DEFAULT_COMFY_CONFIG.cfg),
        comfySampler: readStorageString(
            STORAGE_KEYS.comfySampler,
            DEFAULT_COMFY_CONFIG.sampler
        ),
        comfyScheduler: readStorageString(
            STORAGE_KEYS.comfyScheduler,
            DEFAULT_COMFY_CONFIG.scheduler
        ),
        comfyTimeoutSec: readStorageNumber(
            STORAGE_KEYS.comfyTimeoutSec,
            DEFAULT_COMFY_CONFIG.timeoutSec
        ),
        customImageStyles: readStorageJson<Array<Record<string, unknown>>>(
            STORAGE_KEYS.customImageStyles,
            []
        ),
        readerSettings: normalizedReader,
        audioDramaSettings,
        geminiModelsList: [],
        geminiImageModelsList: readSessionJson<GeminiImageModelInfo[]>(
            STORAGE_KEYS.geminiImageModelsCache,
            []
        ),
        openRouterImageModelsList: readSessionJson<OpenRouterImageModelInfo[]>(
            STORAGE_KEYS.openRouterImageModelsCache,
            []
        ),
        openRouterModelsList: readStorageJson<ModelDescriptor[]>(
            STORAGE_KEYS.openRouterModelsCache,
            []
        ),
        nanoGptModelsList: readStorageJson<ModelDescriptor[]>(
            STORAGE_KEYS.nanoGptModelsCache,
            [...NANO_GPT_DEFAULT_MODELS]
        ),
        codexModelsList: [],
        codexStatus: { online: false, model: null, error: null },
        claudeModelsList: [],
        claudeStatus: { online: false, model: null, error: null },
        basaltModelsList: [],
        basaltStatus: { online: false, model: null, error: null },
        codexEmbeddingStatus: null,
        koboldStatus: 'idle',
        koboldError: null,
        comfyOptions: {
            unet: [],
            clip: [],
            vae: [],
            lora: [],
            sampler: [],
            scheduler: []
        },
        comfyStatus: { online: false, version: '', device: '', error: '' }
    };
}
