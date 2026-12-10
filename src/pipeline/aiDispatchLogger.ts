/**
 * @module pipeline/aiDispatchLogger
 * Prompt-log telemetry for dispatchAI: pending-entry construction and the
 * success / response / stop / retry / final-failure entry patches.
 */

import {
    CLOUD_API_URLS,
    LOG_AND_PROMPT_LIMITS,
    RETRY_LIMITS,
    type ResolvedPipelineStepInfo
} from '@/config';
import {
    costLogFields,
    type LlmCallOptions,
    type LlmSuccessMetadata,
    type LlmThinkingConfig
} from '@/services/llm';
import type { PromptLogEntry } from '@/types';
import type { AiDispatchCallbacks } from './aiDispatchTypes';

export interface PendingPromptLogInput {
    logId: number;
    logName: string;
    prompt: string;
    systemPrompt: string;
    finalSystemPrompt: string;
    requestParameters: Record<string, unknown>;
    currentModelToUse: string;
    activeRole: string;
    modelRoleOrSize: string;
    targetProvider: string;
    stepInfo: ResolvedPipelineStepInfo | null;
    activeStepId: number | null;
    initialEstimatedPromptTokens: number;
}

export function buildPendingPromptLogEntry(input: PendingPromptLogInput): PromptLogEntry {
    const {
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
        stepInfo,
        activeStepId,
        initialEstimatedPromptTokens
    } = input;

    const pipelineAttemptMatch = logName ? logName.match(/Attempt\s+(\d+)/i) : null;
    const pipelineMaxAttemptMatch = logName ? logName.match(/Attempt\s+\d+\/(\d+)/i) : null;

    const logEntry: PromptLogEntry = {
        id: logId,
        timestamp: new Date().toLocaleTimeString(),
        isoTimestamp: new Date().toISOString(),
        function: logName,
        stepId: stepInfo?.stepId || activeStepId || null,
        stepTier: stepInfo?.stepTier || null,
        stepTitle: stepInfo?.stepTitle || null,
        prompt,
        systemPrompt,
        finalSystemPrompt,
        parameters: requestParameters,
        modelUsed: currentModelToUse,
        modelRole: activeRole,
        modelSize: modelRoleOrSize,
        provider: targetProvider,
        status: 'pending',
        attempts: 1,
        maxRetries: RETRY_LIMITS.apiMaxRetries,
        pipelineAttempt: pipelineAttemptMatch ? parseInt(pipelineAttemptMatch[1], 10) : null,
        pipelineMaxAttempts: pipelineMaxAttemptMatch
            ? parseInt(pipelineMaxAttemptMatch[1], 10)
            : RETRY_LIMITS.apiMaxRetries,
        errors: [],
        durationSec: null,
        durationMs: null,
        tokensUsed: null,
        promptTokens: initialEstimatedPromptTokens,
        cachedTokens: null,
        cacheWriteTokens: null,
        costUsd: null,
        costExact: false,
        routedProvider: null,
        responseTokens: null,
        thinkingTokens: null,
        reasoningTokensUsed: null,
        reasoningText: '',
        response: '',
        responseSnippet: '',
        validationSummary: `Dispatched to ${currentModelToUse} [${targetProvider} / ${activeRole}]. Waiting for response...`
    };
    return logEntry;
}

export interface SuccessLogPatchInput {
    metadata: LlmSuccessMetadata;
    startTime: number;
    prompt: string;
    finalSystemPrompt: string;
    initialEstimatedPromptTokens: number;
    logName: string;
    logId: number;
    currentModelToUse: string;
    targetProvider: string;
    options: LlmCallOptions;
    callbacks: AiDispatchCallbacks;
}

export function patchPromptLogOnSuccess(input: SuccessLogPatchInput): void {
    const {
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
    } = input;

    const durationSec = ((performance.now() - startTime) / 1000).toFixed(2);
    const durationMs = Math.round(performance.now() - startTime);
    const thinkingToks = metadata.thinkingTokens ?? metadata.reasoningTokensUsed ?? 0;
    const respToks =
        metadata.responseTokens ??
        (metadata.tokensUsed ? Math.max(0, metadata.tokensUsed - thinkingToks) : null);
    const promptToks =
        metadata.promptTokens ??
        (prompt
            ? Math.round(
                  ((finalSystemPrompt || '') + ' ' + (prompt || '')).trim().split(/\s+/)
                      .length * 1.33
              )
            : initialEstimatedPromptTokens);
    const cachedToks = metadata.cachedTokens ?? null;
    const cacheWriteToks = metadata.cacheWriteTokens ?? null;
    const routedProvider = metadata.routedProvider || null;
    const cacheLogSuffix =
        cachedToks && cachedToks > 0
            ? ` | Cached: ${cachedToks}${promptToks > 0 ? ` (${Math.min(100, Math.round((cachedToks / promptToks) * 100))}%)` : ''}${routedProvider ? ` | Host: ${routedProvider}` : ''}`
            : routedProvider
              ? ` | Host: ${routedProvider}`
              : '';
    console.log(
        `[AI Call - "${logName}"] SUCCESS in ${durationSec}s | Model: ${metadata.modelUsed} | Sent Tokens: ${promptToks ?? 'unknown'}${cacheLogSuffix} | Thinking Tokens: ${thinkingToks} | Response Tokens: ${respToks || 'unknown'}`
    );
    callbacks.setPromptLog?.((prev) =>
        prev.map((entry) => {
            if (entry.id !== logId) return entry;
            return {
                ...entry,
                status: 'success',
                durationSec,
                durationMs,
                modelUsed: metadata.modelUsed || currentModelToUse,
                tokensUsed:
                    metadata.tokensUsed ??
                    (promptToks || 0) + (thinkingToks || 0) + (respToks || 0),
                promptTokens: promptToks,
                cachedTokens: cachedToks,
                cacheWriteTokens: cacheWriteToks,
                ...costLogFields({
                    provider: targetProvider,
                    model: metadata.modelUsed || currentModelToUse,
                    promptTokens: promptToks,
                    cachedTokens: cachedToks,
                    cacheWriteTokens: cacheWriteToks,
                    responseTokens: respToks,
                    thinkingTokens: thinkingToks,
                    reportedCost: metadata.reportedCost
                }),
                routedProvider,
                responseTokens: respToks,
                thinkingTokens: thinkingToks,
                reasoningTokensUsed: thinkingToks,
                reasoningText: metadata.reasoningText || entry.reasoningText || '',
                response: metadata.fullResponse || entry.response || '',
                finalSystemPrompt,
                parameters: {
                    ...(entry.parameters || {}),
                    maxTokens: options.max_tokens,
                    thinking: {
                        ...(options.thinking ||
                            (entry.parameters?.thinking as LlmThinkingConfig) ||
                            {})
                    }
                },
                validationSummary: `Valid response received in ${durationSec}s (${durationMs}ms)`
            };
        })
    );
}

export interface ResponseLogInput {
    response: unknown;
    finalSystemPrompt: string;
    prompt: string;
    options: LlmCallOptions;
    logId: number;
    startTime: number;
    callbacks: AiDispatchCallbacks;
}

export function recordResponseSuccess(input: ResponseLogInput): void {
    const { response, finalSystemPrompt, prompt, options, logId, startTime, callbacks } = input;

    const durationSec = ((performance.now() - startTime) / 1000).toFixed(2);
    const durationMs = Math.round(performance.now() - startTime);
    const respStr =
        typeof response === 'string' ? response : JSON.stringify(response, null, 2);
    const snippet =
        respStr.length > LOG_AND_PROMPT_LIMITS.responseSnippetChars
            ? `${respStr.slice(0, LOG_AND_PROMPT_LIMITS.responseSnippetChars)}...`
            : respStr;
    const estimatedRespTokens = Math.round(respStr.trim().split(/\s+/).length * 1.33);
    const estimatedPromptTokens = Math.round(
        ((finalSystemPrompt || '') + ' ' + (prompt || '')).trim().split(/\s+/).length *
            1.33
    );

    callbacks.setPromptLog?.((prev) =>
        prev.map((entry) => {
            if (entry.id !== logId) return entry;
            const finalPromptTokens =
                entry.promptTokens !== null && entry.promptTokens !== undefined
                    ? entry.promptTokens
                    : estimatedPromptTokens;
            const finalRespTokens =
                entry.responseTokens !== null && entry.responseTokens !== undefined
                    ? entry.responseTokens
                    : estimatedRespTokens;
            const finalThinkingTokens = entry.thinkingTokens || 0;
            return {
                ...entry,
                status: 'success',
                durationSec: entry.durationSec || durationSec,
                durationMs: entry.durationMs || durationMs,
                response: respStr,
                responseSnippet: snippet,
                finalSystemPrompt,
                promptTokens: finalPromptTokens,
                responseTokens: finalRespTokens,
                tokensUsed:
                    entry.tokensUsed ??
                    (finalPromptTokens || 0) +
                        (finalThinkingTokens || 0) +
                        (finalRespTokens || 0),
                parameters: {
                    ...(entry.parameters || {}),
                    maxTokens: options.max_tokens,
                    thinking: {
                        ...(options.thinking ||
                            (entry.parameters?.thinking as LlmThinkingConfig) ||
                            {})
                    }
                },
                validationSummary:
                    entry.validationSummary ||
                    `Valid response received (${respStr.length} chars) in ${durationSec}s`
            };
        })
    );
}

export interface StoppedLogPatchInput {
    attempt: number;
    logId: number;
    startTime: number;
    callbacks: AiDispatchCallbacks;
}

export function patchPromptLogStopped(input: StoppedLogPatchInput): void {
    const { attempt, logId, startTime, callbacks } = input;
    const durationMs = Math.round(performance.now() - startTime);

    callbacks.setPromptLog?.((prev) =>
        prev.map((entry) =>
            entry.id === logId
                ? {
                      ...entry,
                      status: 'error',
                      durationSec: (durationMs / 1000).toFixed(2),
                      durationMs,
                      attempts: attempt,
                      validationSummary: 'Stopped by you before the model finished.',
                      actionTaken: 'Call cancelled. Nothing from it was kept.'
                  }
                : entry
        )
    );
}

export interface RetryLogPatchInput {
    attempt: number;
    errMsg: string;
    finalSystemPrompt: string;
    options: LlmCallOptions;
    logId: number;
    callbacks: AiDispatchCallbacks;
}

export function patchPromptLogRetry(input: RetryLogPatchInput): void {
    const { attempt, errMsg, finalSystemPrompt, options, logId, callbacks } = input;

    callbacks.setPromptLog?.((prev) =>
        prev.map((entry) => {
            if (entry.id !== logId) return entry;
            return {
                ...entry,
                attempts: attempt,
                finalSystemPrompt,
                parameters: {
                    ...(entry.parameters || {}),
                    maxTokens: options.max_tokens,
                    timeoutMs: options.timeout,
                    timeoutSeconds: Math.round((options.timeout || 0) / 1000),
                    thinking: {
                        ...(options.thinking ||
                            (entry.parameters?.thinking as LlmThinkingConfig) ||
                            {})
                    }
                },
                errors: [
                    ...(entry.errors || []),
                    {
                        attempt,
                        error: errMsg,
                        timestamp: new Date().toLocaleTimeString()
                    }
                ]
            };
        })
    );
}

export interface FinalFailureLogPatchInput {
    finalMsg: string;
    durationSec: string;
    durationMs: number;
    errMsg: string;
    errObj: { name?: string; message?: string; stack?: string } | null;
    error: unknown;
    attempt: number;
    isCreditsError: boolean;
    isAuthError: boolean;
    isNotFoundError: boolean;
    finalSystemPrompt: string;
    options: LlmCallOptions;
    logId: number;
    callbacks: AiDispatchCallbacks;
}

export function patchPromptLogFinalFailure(input: FinalFailureLogPatchInput): void {
    const {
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
    } = input;

    callbacks.setPromptLog?.((prev) =>
        prev.map((entry) => {
            if (entry.id !== logId) return entry;
            return {
                ...entry,
                status: 'error',
                isError: true,
                durationSec,
                durationMs,
                validationSummary: finalMsg,
                error: finalMsg,
                lastError: errMsg,
                errorDetails: String(errObj?.stack || errObj?.message || error || finalMsg),
                attempts: attempt,
                actionTaken: isCreditsError
                    ? `OpenRouter credits depleted. Refill credits at ${CLOUD_API_URLS.openRouterCreditsPage} to continue.`
                    : isAuthError
                      ? 'API key invalid or missing. Update API key in Settings.'
                      : isNotFoundError
                        ? 'Model ID invalid or deprecated on provider. Select another model in Settings.'
                        : 'API request failed after retries. Check API provider settings, credits/quota, and network connection.',
                finalSystemPrompt,
                parameters: {
                    ...(entry.parameters || {}),
                    maxTokens: options.max_tokens,
                    timeoutMs: options.timeout,
                    timeoutSeconds: Math.round((options.timeout || 0) / 1000),
                    thinking: {
                        ...(options.thinking ||
                            (entry.parameters?.thinking as LlmThinkingConfig) ||
                            {})
                    }
                },
                errors: [
                    ...(entry.errors || []),
                    {
                        attempt,
                        error: errMsg,
                        timestamp: new Date().toLocaleTimeString(),
                        final: true
                    }
                ]
            };
        })
    );
}
