/**
 * @module pipeline/aiDispatchRouting
 * dispatchAI routing seams: role/model/thinking call-config resolution, the
 * provider request-parameter bundle, provider dispatch, error classification,
 * and retry budget rebalancing.
 */

import { CLOUD_API_URLS, DEFAULT_SERVICE_URLS, DEFAULT_TOKEN_LIMITS } from '@/config';
import {
    buildBasaltSamplerSummary,
    callGemini,
    callKoboldCPP,
    callAnthropic,
    callNanoGPT,
    callOpenRouter,
    getEffectiveModelConfig,
    getOpenRouterModelLimits,
    resolveAgentMaxTokens,
    resolveRole,
    resolveThinkingConfigForAgent,
    type KoboldSamplerSettings,
    type LlmCallOptions,
    type LlmThinkingConfig
} from '@/services/llm';
import {
    isCliBridgeProvider,
    isLocalProvider,
    type CliBridgeProviderId
} from '@/types';
import type { AiDispatchSettings } from './aiDispatchTypes';

export interface DispatchCallConfig {
    activeRole: string;
    targetProvider: string;
    currentModelToUse: string;
    thinkingConfig: Required<LlmThinkingConfig>;
    agentMaxTokens: number;
    finalSystemPrompt: string;
}

export function resolveDispatchCallConfig(input: {
    modelRoleOrSize: string;
    logName: string;
    systemPrompt: string;
    settings: AiDispatchSettings;
}): DispatchCallConfig {
    const { modelRoleOrSize, logName, systemPrompt, settings } = input;

    const activeRole = resolveRole(modelRoleOrSize, logName);
    const effectiveConfig = getEffectiveModelConfig(activeRole, settings.modelSettings);
    const targetProvider = effectiveConfig.provider;
    const currentModelToUse = effectiveConfig.model;

    const thinkingConfig: Required<LlmThinkingConfig> = resolveThinkingConfigForAgent(
        logName,
        settings.thinkingSettings
    );

    const agentMaxTokens = resolveAgentMaxTokens({
        targetProvider,
        currentModel: currentModelToUse,
        logName,
        thinkingConfig,
        openRouterMaxTokens: settings.openRouterMaxTokens
    });

    let finalSystemPrompt = systemPrompt || '';
    if (thinkingConfig && thinkingConfig.enabled) {
        finalSystemPrompt += `\n\n[REASONING CONTEXT DIRECTIVE]: You have an allocated internal reasoning budget (${thinkingConfig.budget || 4096} tokens). Focus internal reasoning strictly on structural logic, narrative constraints, and beat execution. Do not output draft scenes, multiple full iterations, or conversational chatter during reasoning. Conclude your thinking promptly and output your complete, unabridged final response outside of thinking tags well before reaching token limits.`;
    }
    return { activeRole, targetProvider, currentModelToUse, thinkingConfig, agentMaxTokens, finalSystemPrompt };
}

export interface DispatchRequestParametersInput {
    targetProvider: string;
    currentModelToUse: string;
    activeRole: string;
    modelRoleOrSize: string;
    isJson: boolean;
    agentMaxTokens: number;
    koboldSamplerSettings: KoboldSamplerSettings;
    isWritingAgent?: boolean;
    isCreativeArchitecture?: boolean;
    isSurgicalOrExtraction?: boolean;
    apiTimeoutSec: number;
    timeoutMs: number;
    thinkingConfig: Required<LlmThinkingConfig>;
    cliBridgeUrl: (provider: CliBridgeProviderId) => string;
    koboldUrl?: string;
    basaltUrl?: string;
    temperature?: number;
}

export function buildDispatchRequestParameters(input: DispatchRequestParametersInput): Record<string, unknown> {
    const {
        targetProvider,
        currentModelToUse,
        activeRole,
        modelRoleOrSize,
        isJson,
        agentMaxTokens,
        koboldSamplerSettings,
        isWritingAgent = false,
        isCreativeArchitecture = false,
        isSurgicalOrExtraction = false,
        apiTimeoutSec,
        timeoutMs,
        thinkingConfig,
        cliBridgeUrl,
        koboldUrl,
        basaltUrl,
        temperature: explicitTemperature
    } = input;

    const basaltSampler =
        targetProvider === 'basalt'
            ? buildBasaltSamplerSummary({
                  isWritingAgent,
                  isCreativeArchitecture,
                  isSurgicalOrExtraction,
                  ...(explicitTemperature !== undefined ? { temperature: explicitTemperature } : {})
              })
            : null;

    const requestParameters: Record<string, unknown> = {
        provider: targetProvider,
        model: currentModelToUse,
        modelRole: activeRole,
        modelSize: modelRoleOrSize,
        isJson,
        maxTokens: agentMaxTokens,
        temperature:
            explicitTemperature !== undefined
                ? explicitTemperature
                : targetProvider === 'gemini'
                  ? 0.8
                  : targetProvider === 'openrouter'
                    ? 0.85
                    : targetProvider === 'koboldcpp'
                      ? koboldSamplerSettings.temperature
                      : basaltSampler
                        ? basaltSampler.temperature
                        : 0.8,
        ...(targetProvider === 'koboldcpp' ? { sampler: koboldSamplerSettings } : {}),
        ...(basaltSampler ? { sampler: basaltSampler } : {}),
        timeoutSeconds:
            isLocalProvider(targetProvider) ? 15 * 60 : apiTimeoutSec,
        timeoutMs,
        thinking: {
            enabled: Boolean(thinkingConfig && thinkingConfig.enabled),
            budget: thinkingConfig?.budget || 0,
            effort: thinkingConfig?.effort || 'none',
            level: thinkingConfig?.level || 'MINIMAL'
        },
        endpoint:
            targetProvider === 'gemini'
                ? `${CLOUD_API_URLS.geminiModels}/${currentModelToUse}:generateContent`
                : targetProvider === 'nanogpt'
                  ? CLOUD_API_URLS.nanoGptChat
                  : targetProvider === 'anthropic'
                    ? CLOUD_API_URLS.anthropicMessages
                  : targetProvider === 'openrouter'
                    ? CLOUD_API_URLS.openRouterChat
                    : isCliBridgeProvider(targetProvider)
                      ? `${cliBridgeUrl(targetProvider)}/v1/chat/completions`
                      : targetProvider === 'basalt'
                        ? `${(basaltUrl || DEFAULT_SERVICE_URLS.basalt).replace(/\/+$/, '').replace(/\/v1\/?$/i, '')}/v1/chat/completions`
                        : `${koboldUrl || DEFAULT_SERVICE_URLS.koboldcpp}/v1/chat/completions`
    };
    return requestParameters;
}

export interface DispatchToProviderInput {
    targetProvider: string;
    settings: AiDispatchSettings;
    currentModelToUse: string;
    prompt: string;
    finalSystemPrompt: string;
    isJson: boolean;
    options: LlmCallOptions;
    cliBridgeUrl: (provider: CliBridgeProviderId) => string;
}

export async function dispatchToProvider(input: DispatchToProviderInput): Promise<unknown> {
    const {
        targetProvider,
        settings,
        currentModelToUse,
        prompt,
        finalSystemPrompt,
        isJson,
        options,
        cliBridgeUrl
    } = input;
    let response: unknown;

    if (targetProvider === 'gemini') {
        response = await callGemini(
            settings.apiKey || '',
            currentModelToUse,
            prompt,
            finalSystemPrompt,
            isJson,
            options
        );
    } else if (targetProvider === 'nanogpt') {
        response = await callNanoGPT(
            settings.nanoGptKey || '',
            currentModelToUse,
            prompt,
            finalSystemPrompt,
            isJson,
            options
        );
    } else if (targetProvider === 'anthropic') {
        response = await callAnthropic(
            settings.anthropicKey || '',
            currentModelToUse,
            prompt,
            finalSystemPrompt,
            isJson,
            options
        );
    } else if (isCliBridgeProvider(targetProvider)) {
        response = await callKoboldCPP(
            cliBridgeUrl(targetProvider),
            currentModelToUse,
            prompt,
            finalSystemPrompt,
            isJson,
            options
        );
    } else if (targetProvider === 'basalt') {
        response = await callKoboldCPP(
            settings.basaltUrl || DEFAULT_SERVICE_URLS.basalt,
            currentModelToUse,
            prompt,
            finalSystemPrompt,
            isJson,
            options
        );
    } else if (targetProvider === 'koboldcpp') {
        response = await callKoboldCPP(
            settings.koboldUrl || DEFAULT_SERVICE_URLS.koboldcpp,
            currentModelToUse,
            prompt,
            finalSystemPrompt,
            isJson,
            options
        );
    } else {
        response = await callOpenRouter(
            settings.openRouterKey || '',
            currentModelToUse,
            prompt,
            finalSystemPrompt,
            isJson,
            options
        );
    }
    return response;
}

export interface DispatchErrorClassification {
    isPermanentError: boolean;
    isClientTimeout: boolean;
    isThinkingOrLengthCeiling: boolean;
    isTransient: boolean;
    isAuthError: boolean;
    isCreditsError: boolean;
    isNotFoundError: boolean;
}

export function classifyDispatchError(input: {
    errMsg: string;
    errObj: { name?: string; message?: string; stack?: string } | null;
    error: unknown;
    timeoutRetries: number;
}): DispatchErrorClassification {
    const { errMsg, errObj, error, timeoutRetries } = input;

    const isAuthError =
        errMsg.includes('401') ||
        errMsg.includes('Authorization Failed') ||
        errMsg.includes('API Key is missing');
    const isCreditsError =
        errMsg.includes('402') ||
        errMsg.includes('Insufficient Credits') ||
        errMsg.includes('out of credits');
    const isForbiddenError =
        errMsg.includes('403') || errMsg.includes('Access Forbidden');
    const isNotFoundError =
        errMsg.includes('404') ||
        errMsg.includes('Model Not Found') ||
        errMsg.includes('no such model');
    const isFatalBadRequest =
        errMsg.includes('400') &&
        !errMsg.includes('token') &&
        !errMsg.includes('budget') &&
        !errMsg.includes('context');
    const isPermanentError =
        isAuthError ||
        isCreditsError ||
        isForbiddenError ||
        isNotFoundError ||
        isFatalBadRequest;

    const isClientTimeout =
        errObj?.name === 'AbortError' ||
        errMsg.toLowerCase().includes('request timed out after');
    const isThinkingOrLengthCeiling =
        errMsg.includes('exceeded thinking budget') ||
        errMsg.includes('exhausted token budget') ||
        errMsg.includes('completed thinking phase') ||
        errMsg.includes('finish_reason: "length"') ||
        errMsg.includes('was cut off at token limit') ||
        errMsg.includes('token limit') ||
        (errMsg.includes('400') &&
            (errMsg.includes('max_tokens') || errMsg.includes('budget')));

    const isTransient =
        !isPermanentError &&
        ((isClientTimeout && timeoutRetries < 1) ||
            isThinkingOrLengthCeiling ||
            errMsg.includes('500') ||
            errMsg.includes('502') ||
            errMsg.includes('503') ||
            errMsg.includes('504') ||
            errMsg.includes('Internal Server Error') ||
            errMsg.includes('Bad Gateway') ||
            errMsg.includes('Service Unavailable') ||
            errMsg.includes('Gateway Timeout') ||
            errMsg.includes('Overloaded') ||
            errMsg.includes('429') ||
            errMsg.includes('rate limit') ||
            errMsg.includes('Rate Limit') ||
            errMsg.includes('Failed to fetch') ||
            errMsg.includes('empty response') ||
            errMsg.includes('Unexpected end') ||
            errMsg.includes('invalid JSON') ||
            errMsg.includes('returned no content') ||
            error instanceof TypeError);
    return {
        isPermanentError,
        isClientTimeout,
        isThinkingOrLengthCeiling,
        isTransient,
        isAuthError,
        isCreditsError,
        isNotFoundError
    };
}

export interface ThinkingCeilingAdjustment {
    systemPromptAppend: string;
    modelToUse: string;
}

export function rebalanceThinkingCeiling(input: {
    attempt: number;
    targetProvider: string;
    currentModelToUse: string;
    options: LlmCallOptions;
    logName: string;
}): ThinkingCeilingAdjustment {
    const { attempt, targetProvider, currentModelToUse, options, logName } = input;
    let systemPromptAppend = '';
    let modelToUse = currentModelToUse;

    console.warn(
        `[AI Call - "${logName}"] Thinking/token ceiling hit on attempt ${attempt}. Rebalancing budget to prioritize generation headroom for retry...`
    );
    const modelLimits =
        targetProvider === 'openrouter'
            ? getOpenRouterModelLimits(currentModelToUse)
            : null;
    const maxAllowedCeiling = modelLimits
        ? modelLimits.maxOutputTokens
        : DEFAULT_TOKEN_LIMITS.fallbackMaxOutputTokens;

    if (attempt === 1) {
        options.max_tokens = maxAllowedCeiling;
        if (options.thinking && options.thinking.enabled) {
            options.thinking.budget = Math.max(
                1024,
                Math.min(options.thinking.budget || 4096, 4096)
            );
            options.thinking.effort = 'low';
        }
        systemPromptAppend =
            '\n\nCRITICAL RETRY DIRECTIVE: You previously ran out of output tokens during reasoning. Keep internal thinking focused and concise, and ensure you generate the complete unabridged response outside of thinking tags.';
    } else if (attempt === 2) {
        options.max_tokens = maxAllowedCeiling;
        if (options.thinking) {
            options.thinking = {
                enabled: false,
                budget: 0,
                effort: 'none',
                level: 'MINIMAL'
            };
        }
        systemPromptAppend =
            '\n\nCRITICAL RETRY DIRECTIVE: Do not deliberate or reason internally. Immediately output the complete final structured response directly.';

        if (
            targetProvider === 'openrouter' &&
            (currentModelToUse.includes('deepseek-r1') ||
                currentModelToUse.includes('deepseek/deepseek-r1'))
        ) {
            console.warn(
                `[AI Call - "${logName}"] Model ${currentModelToUse} cannot disable reasoning. Failing over to deepseek/deepseek-chat for retry...`
            );
            modelToUse = 'deepseek/deepseek-chat';
        }
    }
    return { systemPromptAppend, modelToUse };
}
