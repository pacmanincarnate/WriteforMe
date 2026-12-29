/**
 * @module services/llm/koboldcppClient
 * KoboldCPP transport client: GPU-lease/cloud-activity wrapped fetch with stop-signal
 * abort, response parsing into tool calls or prose, usage callbacks, and status probe.
 */

import { DEFAULT_LLM_MODELS, DEFAULT_SERVICE_URLS } from '@/config';
import { fetchWithTimeout, resolveBasaltRequestUrl } from '@/services/http';
import { withCloudActivity, withLocalGpuLease } from '@/services/vram';
import { isCliBridgeProvider } from '@/types';
import { cleanJson, extractReasoningAndContent } from '@/utils';
import {
    buildKoboldRequestPayload,
    stripBasaltUnsupportedSamplers
} from './koboldcppRequestBuilder';
import {
    isCloudModelName,
    isLocalKoboldUrl,
    resolveKoboldCallArgs
} from './koboldcppRouting';
import type {
    LlmCallOptions,
    LlmChatMessage,
    OpenAICompatibleFullResult,
    OpenAIToolCall
} from './llmTypes';
import { isModelStop, modelStopSignal, onModelStop } from './stop';
export interface KoboldStatusResult {
    online: boolean;
    model: string | null;
    error: string | null;
}
interface KoboldApiResponse {
    error?: { message?: string };
    model?: string;
    choices?: Array<{
        message?: LlmChatMessage;
        delta?: LlmChatMessage;
    }>;
    usage?: {
        total_tokens?: number;
        prompt_tokens?: number;
        completion_tokens?: number;
        reasoning_tokens?: number;
        cached_tokens?: number;
        prompt_cache_hit_tokens?: number;
        cache_read_input_tokens?: number;
        cache_creation_input_tokens?: number;
        prompt_tokens_details?: {
            cached_tokens?: number;
            cache_write_tokens?: number;
        };
        completion_tokens_details?: { reasoning_tokens?: number };
    };
    timings?: {
        cache_n?: number;
        prompt_n?: number;
    };
    prompt_progress?: {
        cache?: number;
        total?: number;
    };
}

const positiveInt = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/**
 * Extracts prompt cache-hit and cache-write counts from local OpenAI-compatible responses
 * (Basalt, llama.cpp `llama-server`, LM Studio, vLLM, SGLang, KoboldCPP-compatible servers,
 * and the local Claude Code CLI bridge).
 */
export function extractLocalCacheUsage(data: KoboldApiResponse): {
    cachedTokens: number;
    cacheWriteTokens: number;
} {
    const usage = data.usage || {};
    const cachedTokens =
        positiveInt(usage.prompt_tokens_details?.cached_tokens) ||
        positiveInt(usage.cache_read_input_tokens) ||
        positiveInt(usage.cached_tokens) ||
        positiveInt(usage.prompt_cache_hit_tokens) ||
        positiveInt(data.timings?.cache_n) ||
        positiveInt(data.prompt_progress?.cache) ||
        0;
    const cacheWriteTokens =
        positiveInt(usage.prompt_tokens_details?.cache_write_tokens) ||
        positiveInt(usage.cache_creation_input_tokens) ||
        0;
    return { cachedTokens, cacheWriteTokens };
}

/** Queries a Basalt server's `/v1/models` endpoint and returns all non-empty loaded model IDs. */
async function resolveBasaltLoadedModels(cleanBaseUrl: string): Promise<string[]> {
    try {
        const modelsUrl = await resolveBasaltRequestUrl(cleanBaseUrl, '/v1/models');
        const res = await fetchWithTimeout(
            modelsUrl,
            { method: 'GET', headers: { Accept: 'application/json' } },
            3000
        );
        if (!res.ok) return [];
        const data = (await res.json()) as { data?: Array<{ id?: string }> };
        if (!Array.isArray(data?.data)) return [];
        return data.data
            .map((m) => (typeof m?.id === 'string' ? m.id.trim() : ''))
            .filter(Boolean);
    } catch {
        return [];
    }
}

export async function callKoboldCPP(
    baseUrl: string,
    model: string,
    prompt: string,
    systemPrompt: string,
    isJson?: boolean,
    options?: LlmCallOptions
): Promise<unknown>;
export async function callKoboldCPP(
    model: string,
    prompt: string,
    systemPrompt: string,
    isJson?: boolean,
    options?: LlmCallOptions
): Promise<unknown>;
export async function callKoboldCPP(
    baseUrlOrModel: string,
    modelOrPrompt: string,
    promptOrSys: string,
    systemPromptOrIsJson: string | boolean = true,
    isJsonOrOptions: boolean | LlmCallOptions = true,
    optionsOrUndefined: LlmCallOptions = {}
): Promise<unknown> {
    try {
        const { prompt, systemPrompt, isJson, opts, cleanBaseUrl, modelId: rawModelId, globalLoaded } =
            resolveKoboldCallArgs(
                baseUrlOrModel,
                modelOrPrompt,
                promptOrSys,
                systemPromptOrIsJson,
                isJsonOrOptions,
                optionsOrUndefined
            );
        let modelId =
            opts.provider === 'basalt' && (!rawModelId || rawModelId === DEFAULT_LLM_MODELS.basalt)
                ? (await resolveBasaltLoadedModels(cleanBaseUrl))[0] || rawModelId
                : rawModelId;
        let payload = buildKoboldRequestPayload({ opts, systemPrompt, prompt, isJson, modelId });
        let response: Response;
        const isDirectOpenAiLocal = isCliBridgeProvider(opts.provider) || opts.provider === 'basalt';
        const providerLabel = opts.provider === 'basalt' ? 'Basalt' : 'KoboldCPP';
        const koboldTimeout =
            typeof opts.timeout === 'number' && opts.timeout > 0 ? opts.timeout : 15 * 60 * 1000;
        const useLocalGpuLease = !isDirectOpenAiLocal && isLocalKoboldUrl(cleanBaseUrl);
        const executeKoboldFetch = async (): Promise<Response> => {
            if (
                useLocalGpuLease &&
                typeof window !== 'undefined' &&
                !window.ellipsisDesktopBackends?.acquireGpuLease &&
                window.ellipsisDesktopBackends?.ensureKoboldRunning
            ) {
                await window.ellipsisDesktopBackends.ensureKoboldRunning().catch(() => {});
            }
            const completionsUrl =
                opts.provider === 'basalt'
                    ? await resolveBasaltRequestUrl(cleanBaseUrl, '/v1/chat/completions')
                    : `${cleanBaseUrl}/v1/chat/completions`;
            return fetchWithTimeout(
                completionsUrl,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(payload),
                    signal: modelStopSignal()
                },
                koboldTimeout
            );
        };
        // Dropping the request ends a bridge's process, but a real KoboldCPP keeps generating
        // until it is told to stop.
        const forgetStop = onModelStop(() => {
            if (isDirectOpenAiLocal) return;
            void fetch(`${cleanBaseUrl}/api/extra/abort`, { method: 'POST' }).catch(() => {});
        });
        const runFetch = async (): Promise<Response> => {
            try {
                return useLocalGpuLease
                    ? await withLocalGpuLease('llm', { koboldUrl: cleanBaseUrl }, executeKoboldFetch)
                    : isCliBridgeProvider(opts.provider)
                      ? await withCloudActivity(executeKoboldFetch)
                      : await executeKoboldFetch();
            } catch (fetchErr) {
                forgetStop();
                if (isModelStop(fetchErr)) throw fetchErr;
                const errName = fetchErr instanceof Error ? fetchErr.name : '';
                const errMessage = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
                if (errName === 'AbortError') {
                    throw new Error(
                        `${providerLabel} request timed out after ${koboldTimeout / 1000} seconds.`,
                        { cause: fetchErr }
                    );
                }
                if (
                    errMessage.includes('Failed to fetch') ||
                    errMessage.includes('NetworkError') ||
                    errMessage.includes('ECONNREFUSED') ||
                    errName === 'TypeError'
                ) {
                    throw new Error(
                        `Could not connect to ${providerLabel} at ${cleanBaseUrl}. Please ensure ${providerLabel} is running locally.`,
                        { cause: fetchErr }
                    );
                }
                throw fetchErr;
            }
        };
        response = await runFetch();

        let basaltAvailableModels: string[] = [];
        if (!response.ok && opts.provider === 'basalt' && response.status === 404) {
            basaltAvailableModels = await resolveBasaltLoadedModels(cleanBaseUrl);
            if (
                basaltAvailableModels.length === 1 &&
                basaltAvailableModels[0] !== modelId
            ) {
                const loadedModel = basaltAvailableModels[0];
                console.warn(
                    `[Basalt] Configured model '${modelId || ''}' returned 404; retrying with currently loaded model '${loadedModel}'.`
                );
                modelId = loadedModel;
                payload = buildKoboldRequestPayload({ opts, systemPrompt, prompt, isJson, modelId });
                response = await runFetch();
                basaltAvailableModels = [];
            }
        }
        let cachedErrText: string | null = null;
        if (!response.ok && opts.provider === 'basalt' && response.status === 400) {
            // Basalt gates extended samplers (e.g. XTC, DRY, adaptive-p) behind --more-samplers.
            // Strip rejected sampler groups and retry so requests succeed even when the flag is off.
            for (let attempt = 0; attempt < 3; attempt++) {
                const errText = await response.text();
                const { nextPayload, strippedKeys } = stripBasaltUnsupportedSamplers(
                    payload,
                    errText
                );
                if (strippedKeys.length === 0) {
                    cachedErrText = errText;
                    break;
                }
                console.warn(
                    `[Basalt] Server rejected ${strippedKeys.join(', ')} (--more-samplers is off); retrying without them. Start Basalt with --more-samplers to enable extended samplers.`
                );
                payload = nextPayload;
                response = await runFetch();
                if (response.ok || response.status !== 400) {
                    break;
                }
            }
        }
        forgetStop();

        if (!response.ok) {
            const errText = cachedErrText ?? (await response.text());
            const availableSuffix =
                opts.provider === 'basalt' &&
                response.status === 404 &&
                basaltAvailableModels.length > 0 &&
                (!modelId || !basaltAvailableModels.includes(modelId))
                    ? ` Available models on Basalt: ${basaltAvailableModels.join(', ')}. Pick one in Settings, Models.`
                    : '';
            const appendAvailable = (detail: string): string => {
                if (!availableSuffix) return detail;
                const trimmed = detail.trimEnd();
                const sep = /[.!?]$/.test(trimmed) ? '' : '.';
                return `${trimmed}${sep}${availableSuffix}`;
            };
            try {
                const errJson = JSON.parse(errText) as { error?: { message?: string } };
                throw new Error(
                    `${providerLabel} Error (${response.status}): ${appendAvailable(errJson.error?.message || errText)}`
                );
            } catch (e) {
                if (e instanceof Error && e.message.startsWith(`${providerLabel} Error`)) throw e;
                throw new Error(
                    `${providerLabel} Error (${response.status}): ${appendAvailable(errText)}`,
                    { cause: e }
                );
            }
        }

        const responseText = await response.text();
        if (!responseText || !responseText.trim()) {
            throw new Error('KoboldCPP returned an empty response body.');
        }

        let data: KoboldApiResponse;
        try {
            data = JSON.parse(responseText) as KoboldApiResponse;
        } catch (e) {
            throw new Error(
                `KoboldCPP returned invalid JSON from API: ${responseText.substring(0, 200)}`,
                { cause: e }
            );
        }

        if (data.error) {
            throw new Error(
                `KoboldCPP API returned error: ${data.error.message || JSON.stringify(data.error)}`
            );
        }

        const msg: LlmChatMessage = data.choices?.[0]?.message || { role: 'assistant' };
        const delta: Partial<LlmChatMessage> = data.choices?.[0]?.delta || {};
        const toolCalls: OpenAIToolCall[] = msg.tool_calls || delta.tool_calls || [];
        const rawText =
            (typeof msg.content === 'string' ? msg.content : '') ||
            (typeof delta.content === 'string' ? delta.content : '');
        const initialReasoning =
            msg.reasoning ||
            delta.reasoning ||
            msg.reasoning_content ||
            delta.reasoning_content ||
            msg.thought ||
            delta.thought ||
            '';

        const actualKoboldReportedModel =
            !isDirectOpenAiLocal
                ? globalLoaded ||
                  (data.model && !isCloudModelName(data.model) && data.model !== 'koboldcpp'
                      ? data.model
                      : modelId && !isCloudModelName(modelId)
                        ? modelId
                        : 'koboldcpp')
                : data.model || modelId || opts.provider || 'codex';

        const { cachedTokens, cacheWriteTokens } = extractLocalCacheUsage(data);

        if (toolCalls.length > 0 || opts.returnFullData) {
            if (opts.onSuccess) {
                const usage = data.usage || {};
                opts.onSuccess({
                    modelUsed: actualKoboldReportedModel,
                    tokensUsed: usage.total_tokens || null,
                    promptTokens: usage.prompt_tokens || null,
                    cachedTokens,
                    cacheWriteTokens,
                    responseTokens: usage.completion_tokens || null,
                    thinkingTokens: usage.completion_tokens_details?.reasoning_tokens || 0,
                    reasoningTokensUsed: usage.completion_tokens_details?.reasoning_tokens || 0,
                    reasoningText: initialReasoning,
                    fullResponse: rawText
                });
            }
            const fullResult: OpenAICompatibleFullResult = {
                tool_calls: toolCalls,
                text: rawText,
                reasoningText: initialReasoning,
                message: msg,
                data: data as unknown as Record<string, unknown>
            };
            return fullResult;
        }

        const extracted = extractReasoningAndContent(rawText, initialReasoning);
        const text = extracted.text;
        const reasoningText = extracted.reasoningText;

        if (!text || !text.trim()) {
            if (reasoningText) {
                throw new Error(
                    'KoboldCPP model exhausted token budget during thinking phase without generating final content. Please increase max tokens or try again.'
                );
            }
            throw new Error(
                `KoboldCPP returned no content. Response payload: ${JSON.stringify(data)}`
            );
        }

        if (opts.onSuccess) {
            const usage = data.usage || {};
            const reportedReasoningToks =
                usage.completion_tokens_details?.reasoning_tokens || usage.reasoning_tokens || 0;
            const thinkingToks =
                reportedReasoningToks > 0
                    ? reportedReasoningToks
                    : reasoningText
                      ? Math.round(reasoningText.trim().split(/\s+/).length * 1.33)
                      : 0;
            const respToks =
                usage.completion_tokens !== undefined
                    ? usage.completion_tokens
                    : text
                      ? Math.round(text.trim().split(/\s+/).length * 1.33)
                      : null;
            const promptToks =
                usage.prompt_tokens !== undefined && usage.prompt_tokens !== null
                    ? usage.prompt_tokens
                    : prompt
                      ? Math.round(
                            ((systemPrompt || '') + ' ' + (prompt || '')).trim().split(/\s+/)
                                .length * 1.33
                        )
                      : null;
            opts.onSuccess({
                modelUsed: actualKoboldReportedModel,
                tokensUsed:
                    usage.total_tokens ||
                    (promptToks !== null && respToks !== null
                        ? promptToks + respToks + thinkingToks
                        : null),
                promptTokens: promptToks,
                cachedTokens,
                cacheWriteTokens,
                responseTokens: respToks,
                thinkingTokens: thinkingToks,
                reasoningTokensUsed: thinkingToks,
                reasoningText,
                fullResponse: text
            });
        }

        if (isJson) {
            try {
                return JSON.parse(cleanJson(text));
            } catch (e) {
                console.error('KoboldCPP JSON Parse Error. Raw Text:', text);
                throw new Error(
                    `Failed to parse KoboldCPP response as JSON. Check console for details. Raw snippet: ${String(
                        text
                    ).substring(0, 150)}`,
                    { cause: e }
                );
            }
        }

        return text;
    } catch (error) {
        console.error('KoboldCPP Error:', error);
        throw error;
    }
}
export async function checkKoboldCPPStatus(
    baseUrl: string = DEFAULT_SERVICE_URLS.koboldcpp
): Promise<KoboldStatusResult> {
    const cleanUrl =
        baseUrl && String(baseUrl).trim()
            ? String(baseUrl).trim().replace(/\/+$/, '')
            : DEFAULT_SERVICE_URLS.koboldcpp;
    try {
        const response = await fetchWithTimeout(
            `${cleanUrl}/v1/models`,
            {
                method: 'GET',
                headers: { Accept: 'application/json' }
            },
            3000
        );

        if (!response.ok) {
            return { online: false, model: null, error: `HTTP ${response.status}` };
        }

        const data = (await response.json()) as { data?: Array<{ id?: string }> };
        const modelName = data?.data?.[0]?.id || 'KoboldCPP Loaded Model';
        return { online: true, model: modelName, error: null };
    } catch {
        return { online: false, model: null, error: 'KoboldCPP is not running' };
    }
}
