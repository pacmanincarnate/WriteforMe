/**
 * @module pipeline/aiDispatch
 * Centralized AI agent dispatcher handling three-role allocation, thinking budgets,
 * token ceilings, Kobold sampler profiles, prompt-log telemetry, and transient/timeout/budget retries.
 */

import { takeCachePoint } from '@/domain/prompt/cacheLayout';
import { sharedPrefixPoints } from '@/domain/prompt/sharedPrefix';
import { capLog } from '@/domain/story/logCap';
import { stepNameOf } from '@/domain/story/usageSummary';
import {
    API_TIMEOUT_BOUNDS,
    DEFAULT_API_TIMEOUT_SEC,
    MODEL_TIMEOUT_LABEL,
    RETRY_LIMITS,
    mapLogNameToStepId
} from '@/config';
import {
    buildKoboldSamplerSettings,
    invalidateOpenRouterStickyProvider,
    isModelStop,
    modelCallsStopped,
    modelStopSignal,
    noteModelUsageFrom,
    sleepUnlessStopped,
    throwIfModelStopped,
    ModelStopError,
    type LlmCallOptions,
    type LlmSuccessMetadata
} from '@/services/llm';
import { beginCloudActivity } from '@/services/vram';
import { formatElapsed } from '@/utils/elapsed';
import { problemInWords } from '@/utils/plainError';
import {
    CLI_BRIDGE_DEFAULT_URLS,
    isCliBridgeProvider,
    isLocalProvider,
    type CliBridgeProviderId,
    type PromptLogEntry,
    type PromptLogErrorRecord
} from '@/types';
import {
    buildPendingPromptLogEntry,
    patchPromptLogFinalFailure,
    patchPromptLogOnSuccess,
    patchPromptLogRetry,
    patchPromptLogStopped,
    recordResponseSuccess
} from './aiDispatchLogger';
import {
    buildDispatchRequestParameters,
    classifyDispatchError,
    dispatchToProvider,
    rebalanceThinkingCeiling,
    resolveDispatchCallConfig
} from './aiDispatchRouting';
import { PROMPT_LOG_CAP } from './aiDispatchTypes';
import type { AiDispatchCallbacks, AiDispatchRequest, AiDispatchSettings } from './aiDispatchTypes';

export type { PromptLogEntry, PromptLogErrorRecord };
export { PROMPT_LOG_CAP };
export type { AiDispatchSettings, AiDispatchCallbacks, AiDispatchRequest };

const defaultSleep = (ms: number): Promise<void> => sleepUnlessStopped(ms);

/** Dispatches a single structured or creative LLM request with telemetry logging and resilient retries. */
export async function dispatchAI(
    request: AiDispatchRequest,
    settings: AiDispatchSettings,
    callbacks: AiDispatchCallbacks = {}
): Promise<unknown> {
    const {
        prompt: rawPrompt,
        systemPrompt = '',
        isJson = true,
        logName = 'AI Task',
        modelRoleOrSize = 'dev',
        temperature: explicitTemperature,
        messages: explicitMessages
    } = request;

    // A prompt builder may mark where its repeated start ends; the mark never reaches a model.
    const { prompt, cacheSplitIndex: markedSplitIndex } = takeCachePoint(rawPrompt);

    const win =
        typeof window !== 'undefined'
            ? (window as unknown as {
                  __callAIOverride?: (
                      prompt: string,
                      systemPrompt: string,
                      isJson: boolean,
                      logName: string,
                      modelRoleOrSize: string
                  ) => Promise<unknown>;
              })
            : null;
    if (win && typeof win.__callAIOverride === 'function') {
        return await win.__callAIOverride(prompt, systemPrompt, isJson, logName, modelRoleOrSize);
    }

    const logId = Date.now();
    const startTime = performance.now();
    const activeStepId = mapLogNameToStepId(logName);
    if (activeStepId) {
        callbacks.setCurrentPipelineStep?.(activeStepId);
    }

    const callConfig = resolveDispatchCallConfig({ modelRoleOrSize, logName, systemPrompt, settings });
    const { activeRole, targetProvider, thinkingConfig, agentMaxTokens } = callConfig;
    let { currentModelToUse, finalSystemPrompt } = callConfig;

    const initialEstimatedPromptTokens = Math.round(
        ((finalSystemPrompt || '') + ' ' + (prompt || '')).trim().split(/\s+/).length * 1.33
    );

    const logLower = String(logName || '').toLowerCase();
    const isWritingAgent =
        (logName.includes('Writing Agent') &&
            !logName.includes('Review') &&
            !logName.includes('Surgical')) ||
        logName.includes('Prose Generator') ||
        logName.includes('Prose Writer');

    const isCreativeArchitecture =
        !isWritingAgent &&
        Boolean(
            logLower.includes('conceptual') ||
                logLower.includes('character') ||
                logLower.includes('story arc') ||
                logLower.includes('act agent') ||
                logLower.includes('act planner') ||
                logLower.includes('scene agent') ||
                logLower.includes('scene planner') ||
                logLower.includes('scene expander') ||
                logLower.includes('scene roster') ||
                logLower.includes('scene weaver') ||
                logLower.includes('sequence agent') ||
                logLower.includes('beat agent') ||
                logLower.includes('directive') ||
                logLower.includes('lore')
        );

    const activeStoryForCall = settings.activeStory || null;
    const isAudioDramaMode = Boolean(
        activeStoryForCall?.writing_mode === 'audio_drama' ||
            (typeof finalSystemPrompt === 'string' &&
                finalSystemPrompt.includes('MANDATORY OVERRIDE: AUDIO DRAMA SCRIPT')) ||
            (typeof prompt === 'string' && prompt.includes('ACOUSTIC SCRIPT CADENCE RULE:'))
    );

    const apiTimeoutSec = settings.apiTimeout ?? DEFAULT_API_TIMEOUT_SEC;
    const timeoutMs =
        isLocalProvider(targetProvider)
            ? 15 * 60 * 1000
            : apiTimeoutSec * 1000;

    const cliBridgeUrl = (provider: CliBridgeProviderId): string =>
        (provider === 'claude' ? settings.claudeUrl : settings.codexUrl) ||
        CLI_BRIDGE_DEFAULT_URLS[provider];

    const isStructuredExtraction =
        logLower.startsWith('archivist') || logLower.includes('canon gate');
    const isSurgicalEditor = !isWritingAgent && logLower.includes('surgical');
    const isSurgicalOrExtraction =
        isStructuredExtraction ||
        isSurgicalEditor ||
        logLower.includes('continuity auditor') ||
        isJson;
    const resolvedTemperature =
        explicitTemperature !== undefined
            ? explicitTemperature
            : isStructuredExtraction
              ? 0.15
              : isSurgicalEditor
                ? 0.25
                : undefined;

    const koboldSamplerSettings = buildKoboldSamplerSettings({
        isWritingAgent,
        isCreativeArchitecture,
        isAudioDramaMode,
        isSurgicalOrExtraction,
        ...(resolvedTemperature !== undefined ? { temperature: resolvedTemperature } : {})
    });

    const requestParameters = buildDispatchRequestParameters({
        targetProvider,
        currentModelToUse,
        activeRole,
        modelRoleOrSize,
        isJson,
        agentMaxTokens,
        koboldSamplerSettings,
        isWritingAgent,
        isCreativeArchitecture,
        isSurgicalOrExtraction,
        apiTimeoutSec,
        timeoutMs,
        thinkingConfig,
        cliBridgeUrl,
        koboldUrl: settings.koboldUrl,
        basaltUrl: settings.basaltUrl,
        ...(resolvedTemperature !== undefined ? { temperature: resolvedTemperature } : {})
    });

    const logEntry = buildPendingPromptLogEntry({
        logId,
        logName,
        prompt,
        systemPrompt,
        finalSystemPrompt,
        requestParameters,
        currentModelToUse,
        activeRole,
        modelRoleOrSize,
        targetProvider,
        activeStepId,
        initialEstimatedPromptTokens
    });
    callbacks.setPromptLog?.((prev) => capLog([logEntry, ...prev], PROMPT_LOG_CAP));

    const maxRetries = RETRY_LIMITS.apiMaxRetries;
    let attempt = 0;
    let timeoutRetries = 0;

    const storyKeyForCache = String(activeStoryForCall?.id || 'global')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 40);
    const modelKeyForCache = String(currentModelToUse || 'default')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 48);
    const openRouterSessionId = `ep:${storyKeyForCache}:${activeRole}:${modelKeyForCache}`;

    // Mark the start this step's last prompt also had, so the provider reads it back.
    const cacheSharedPoints = sharedPrefixPoints(
        `${storyKeyForCache}:${modelKeyForCache}:${stepNameOf(logName)}`,
        prompt,
        markedSplitIndex
    );

    console.log(
        `[AI Call - "${logName}"] Starting request... Model: ${currentModelToUse} | Role: ${activeRole} | Provider: ${targetProvider} | JSON: ${isJson} | MaxTok: ${agentMaxTokens}`
    );

    const options: LlmCallOptions = {
        thinking: { ...thinkingConfig },
        max_tokens: agentMaxTokens,
        isWritingAgent,
        isCreativeArchitecture,
        isAudioDrama: isAudioDramaMode,
        writing_mode: isAudioDramaMode ? 'audio_drama' : activeStoryForCall?.writing_mode,
        logName,
        modelRole: activeRole,
        timeout: timeoutMs,
        ...(targetProvider === 'openrouter' ? { sessionId: openRouterSessionId } : {}),
        ...(isCliBridgeProvider(targetProvider) || targetProvider === 'basalt'
            ? { provider: targetProvider }
            : {}),
        ...(markedSplitIndex !== null ? { cacheSplitIndex: markedSplitIndex } : {}),
        ...(cacheSharedPoints.length > 0 ? { cacheSharedPoints } : {}),
        ...(resolvedTemperature !== undefined ? { temperature: resolvedTemperature } : {}),
        ...(Array.isArray(explicitMessages) && explicitMessages.length > 0
            ? { messages: explicitMessages }
            : {}),
        onSuccess: (metadata: LlmSuccessMetadata) => {
            noteModelUsageFrom(metadata, { provider: targetProvider, model: currentModelToUse });
            patchPromptLogOnSuccess({
                metadata,
                startTime,
                prompt,
                finalSystemPrompt,
                initialEstimatedPromptTokens,
                logName,
                logId,
                currentModelToUse,
                targetProvider,
                options,
                callbacks
            });
        }
    };

    const sleepFn = callbacks.sleepFn ?? defaultSleep;
    const endCloudActivity =
        targetProvider !== 'koboldcpp' && targetProvider !== 'basalt' ? beginCloudActivity() : null;

    try {
        while (attempt < maxRetries) {
            const stopSignal = modelStopSignal();
        try {
            throwIfModelStopped();

            const response = await dispatchToProvider({
                targetProvider,
                settings,
                currentModelToUse,
                prompt,
                finalSystemPrompt,
                isJson,
                options,
                cliBridgeUrl
            });

            recordResponseSuccess({
                response,
                finalSystemPrompt,
                prompt,
                options,
                logId,
                startTime,
                callbacks
            });

            return response;
        } catch (error) {
            attempt++;
            // A Stop press is not a failure to retry or to report as one.
            if (isModelStop(error) || stopSignal.aborted || modelCallsStopped()) {
                const stopError = isModelStop(error) ? (error as Error) : new ModelStopError();
                patchPromptLogStopped({ attempt, logId, startTime, callbacks });
                throw stopError;
            }
            const errObj = error as { name?: string; message?: string; stack?: string } | null;
            const errMsg = String(errObj?.message || error || '');
            console.error(
                `[AI Call - "${logName}"] Error (Attempt ${attempt}/${maxRetries}):`,
                errMsg,
                error
            );

            const {
                isClientTimeout,
                isThinkingOrLengthCeiling,
                isTransient,
                isAuthError,
                isCreditsError,
                isNotFoundError
            } = classifyDispatchError({ errMsg, errObj, error, timeoutRetries });

            if (isTransient && attempt < maxRetries) {
                if (isClientTimeout) {
                    timeoutRetries++;
                    if (targetProvider === 'openrouter' && options.sessionId) {
                        invalidateOpenRouterStickyProvider(options.sessionId);
                    }
                    const prevTimeoutMs = options.timeout || timeoutMs;
                    const escalatedTimeoutMs = Math.min(
                        API_TIMEOUT_BOUNDS.max * 1000,
                        Math.max(Math.round(prevTimeoutMs * 1.5), prevTimeoutMs + 60000)
                    );
                    options.timeout = escalatedTimeoutMs;
                    console.warn(
                        `[AI Call - "${logName}"] Client timeout at ${Math.round(prevTimeoutMs / 1000)}s on attempt ${attempt}. Clearing pinned host and retrying with extended ${Math.round(escalatedTimeoutMs / 1000)}s timeout...`
                    );
                }

                if (isThinkingOrLengthCeiling) {
                    const adjustment = rebalanceThinkingCeiling({
                        attempt,
                        targetProvider,
                        currentModelToUse,
                        options,
                        logName
                    });
                    finalSystemPrompt += adjustment.systemPromptAppend;
                    currentModelToUse = adjustment.modelToUse;
                }

                patchPromptLogRetry({
                    attempt,
                    errMsg,
                    finalSystemPrompt,
                    options,
                    logId,
                    callbacks
                });

                const isRateLimit =
                    errMsg.includes('429') ||
                    errMsg.includes('rate limit') ||
                    errMsg.includes('Too Many Requests');
                const baseMultiplier = isRateLimit ? 7500 : 2500;
                const delayMs = Math.pow(2, attempt) * baseMultiplier + Math.random() * 1500;
                const delaySecs = Math.round(delayMs / 1000);
                console.warn(
                    `[AI Call - "${logName}"] Transient API Issue (${errMsg}). Retrying in ${delaySecs}s... (Attempt ${attempt}/${maxRetries})`
                );
                callbacks.showToast?.(
                    `${isRateLimit ? 'The service is busy' : 'The model did not answer'}. Trying again in ${delaySecs} s`,
                    'warning'
                );
                callbacks.logPipelineDelay?.(
                    logName,
                    delayMs,
                    `try ${attempt} of ${maxRetries} failed`
                );
                await sleepFn(delayMs);
            } else {
                const durationSec = ((performance.now() - startTime) / 1000).toFixed(2);
                const durationMs = Math.round(performance.now() - startTime);
                const resolvedTimeoutMs = options.timeout || 0;
                const tries = attempt === 1 ? '' : ` in ${attempt} tries`;
                const problem = problemInWords(error);
                const finalMsg = isClientTimeout
                    ? resolvedTimeoutMs > 0
                        ? `The model did not answer within ${formatElapsed(resolvedTimeoutMs)}${tries}. A longer “${MODEL_TIMEOUT_LABEL}” in Settings may help.`
                        : `The call was cut off: ${problem}`
                    : `No answer${tries}: ${problem}`;
                console.error(`[AI Call - "${logName}"] Final Failure: ${finalMsg}`);
                if (isAuthError || isCreditsError || isNotFoundError) {
                    // Also when the caller goes on without this answer. A step that ends here says what it
                    // did not do in the same place: one notice waits for each screen.
                    const what = `${problem[0].toUpperCase()}${problem.slice(1)}`;
                    callbacks.showToast?.(what, 'warning', { goTo: 'settings' });
                }
                patchPromptLogFinalFailure({
                    finalMsg,
                    durationSec,
                    durationMs,
                    errMsg,
                    errObj,
                    error,
                    attempt,
                    isCreditsError,
                    isAuthError,
                    isNotFoundError,
                    finalSystemPrompt,
                    options,
                    logId,
                    callbacks
                });
                if (isClientTimeout) {
                    throw new Error(finalMsg, { cause: error });
                }
                throw error;
            }
        }
    }

    throw new Error(`[AI Call - "${logName}"] Exceeded retry loop unexpectedly.`);
    } finally {
        endCloudActivity?.();
    }
}
