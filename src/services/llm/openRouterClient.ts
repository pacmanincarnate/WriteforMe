/**
 * @module services/llm/openRouterClient
 * The `callOpenRouter` transport: payload assembly, 400/404 fallback retries
 * (reasoning-mandatory, cache_control, smart-routing constraints), and SSE/JSON response intake.
 */

import { APP_HTTP_HEADERS, CLOUD_API_URLS, DEFAULT_LLM_MODELS } from '@/config';
import { fetchWithIdleTimeout, type FetchIdleTimeoutHandle } from '@/services/http';
import { formatOpenAITools, type LlmCallOptions, type LlmChatMessage } from './llmTypes';
import { modelStopSignal } from './stop';
import { getOpenRouterModelLimits } from './openRouterLimits';
import {
    evictOpenRouterRoutingConstraints,
    getWindowHref,
    getOpenRouterSmartRouting,
    hasExplicitOpenRouterRoutingSuffix,
    resolveStickyProvider,
    OPENROUTER_PREFERRED_MIN_THROUGHPUT,
    type StickyProviderPin
} from './openRouterSmartRouting';
import { parseOpenRouterSseStream, type OpenRouterResponsePayload } from './openRouterSseStream';
import {
    applyOpenRouterCacheControl,
    buildOpenRouterReasoningPayload,
    detectOpenRouterCallRoles
} from './openRouterRequestBuilder';
import { interpretOpenRouterResponse } from './openRouterResultParser';
export async function callOpenRouter(
    apiKey: string,
    model: string,
    prompt: string,
    systemPrompt: string,
    isJson = true,
    options: LlmCallOptions = {}
): Promise<unknown> {
    try {
        const key = apiKey ? apiKey.trim() : '';
        if (!key) throw new Error('OpenRouter API Key is missing. Please add it in Settings.');

        const modelId = model || DEFAULT_LLM_MODELS.openrouter;
        const limits = getOpenRouterModelLimits(modelId);

        const requestedTokens =
            options.max_tokens !== undefined ? options.max_tokens : limits.maxOutputTokens;
        let targetMaxTokens = Math.min(limits.maxOutputTokens, Math.max(8192, requestedTokens));

        const hasTools = Boolean(options.tools && Array.isArray(options.tools) && options.tools.length > 0);
        const baseMessages: LlmChatMessage[] = (
            options.messages || [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: prompt }
            ]
        ).map((m) => ({ ...m }));

        const cacheControl = applyOpenRouterCacheControl(modelId, baseMessages, options);
        const messages = cacheControl.messages;
        let appliedExplicitCacheControl = cacheControl.appliedExplicitCacheControl;
        const { isWriting, isCreativeArchitecture, defaultTemp } = detectOpenRouterCallRoles(options);
        const hasExplicitSuffix = hasExplicitOpenRouterRoutingSuffix(modelId);
        const smartRouting =
            !hasExplicitSuffix && !options.disableSmartRouting
                ? await getOpenRouterSmartRouting(modelId)
                : null;
        const normalizedSessionId =
            options.sessionId && String(options.sessionId).trim()
                ? String(options.sessionId).trim().slice(0, 256)
                : '';

        const pinned: StickyProviderPin | null = resolveStickyProvider(normalizedSessionId, smartRouting);
        const providerObj: Record<string, unknown> = {
            allow_fallbacks: true,
            data_collection: 'allow'
        };
        let appliedSmartRouting = false;
        if (!hasExplicitSuffix && smartRouting) {
            if (smartRouting.maxPrice) {
                providerObj.max_price = smartRouting.maxPrice;
                appliedSmartRouting = true;
            }
            if (smartRouting.preferredMinThroughput) {
                providerObj.preferred_min_throughput = smartRouting.preferredMinThroughput;
                appliedSmartRouting = true;
            }
            if (pinned?.slug) {
                providerObj.order = [pinned.slug];
                appliedSmartRouting = true;
            }
        } else if (!hasExplicitSuffix) {
            providerObj.preferred_min_throughput = OPENROUTER_PREFERRED_MIN_THROUGHPUT;
            appliedSmartRouting = true;
        }

        const payload: Record<string, unknown> = {
            model: modelId,
            messages,
            stream: true,
            temperature: options.temperature !== undefined ? options.temperature : defaultTemp,
            transforms: ['middle-out'],
            provider: providerObj,
            ...(normalizedSessionId ? { session_id: normalizedSessionId } : {}),
            ...(hasTools
                ? {
                      tools: formatOpenAITools(options.tools),
                      ...(options.tool_choice ? { tool_choice: options.tool_choice } : {})
                  }
                : {})
        };

        if (options.min_p !== undefined) {
            payload.min_p = options.min_p;
        } else if (isWriting) {
            payload.min_p = 0.05;
        } else if (isCreativeArchitecture) {
            payload.min_p = 0.06;
        }

        if (options.top_p !== undefined) {
            payload.top_p = options.top_p;
        } else if (isWriting) {
            payload.top_p = 0.98;
        } else if (isCreativeArchitecture) {
            payload.top_p = 0.98;
        }
        const reasoning = buildOpenRouterReasoningPayload(options, limits, targetMaxTokens);
        targetMaxTokens = reasoning.targetMaxTokens;
        if (reasoning.reasoningPayload) {
            payload.reasoning = reasoning.reasoningPayload;
        }

        targetMaxTokens = Math.min(limits.maxOutputTokens, Math.max(1024, targetMaxTokens));
        payload.max_tokens = targetMaxTokens;
        payload.max_completion_tokens = targetMaxTokens;

        const sendChatCompletion = (): Promise<FetchIdleTimeoutHandle> =>
            fetchWithIdleTimeout(
                CLOUD_API_URLS.openRouterChat,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${key}`,
                        'Content-Type': 'application/json',
                        'HTTP-Referer': getWindowHref(),
                        'X-Title': APP_HTTP_HEADERS.title
                    },
                    body: JSON.stringify(payload),
                    signal: modelStopSignal()
                },
                options.timeout
            );

        let reqHandle = await sendChatCompletion();
        let data: OpenRouterResponsePayload;
        try {
            let response = reqHandle.response;

            if (!response.ok) {
                const parseErrBody = async (): Promise<{
                    errText: string;
                    errObj: NonNullable<OpenRouterResponsePayload['error']>;
                    errMsg: string;
                }> => {
                    let errText: string;
                    try {
                        errText = await response.text();
                    } catch (err) {
                        throw reqHandle.mapError(err);
                    }
                    let errJson: OpenRouterResponsePayload | null;
                    try {
                        errJson = JSON.parse(errText) as OpenRouterResponsePayload;
                    } catch {
                        errJson = null;
                    }
                    const errObj = errJson?.error || {};
                    const errMsg = errObj.message || errText || `HTTP ${response.status}`;
                    return { errText, errObj, errMsg };
                };

                let { errObj, errMsg } = await parseErrBody();

                if (
                    response.status === 400 &&
                    (payload.reasoning as Record<string, unknown> | undefined)?.effort === 'none' &&
                    (errMsg.toLowerCase().includes('reasoning is mandatory') ||
                        errMsg.toLowerCase().includes('cannot be disabled'))
                ) {
                    console.warn(
                        `[OpenRouter] Model '${modelId}' requires reasoning; retrying with minimal excluded reasoning...`
                    );
                    payload.reasoning = { effort: 'low', exclude: true };
                    reqHandle.clear();
                    reqHandle = await sendChatCompletion();
                    response = reqHandle.response;
                    if (!response.ok) {
                        ({ errObj, errMsg } = await parseErrBody());
                    }
                }

                if (
                    !response.ok &&
                    response.status === 400 &&
                    appliedExplicitCacheControl &&
                    errMsg.toLowerCase().includes('cache_control')
                ) {
                    console.warn(
                        `[OpenRouter] Model '${modelId}' rejected cache_control; retrying with plain string messages...`
                    );
                    appliedExplicitCacheControl = false;
                    payload.messages = baseMessages;
                    reqHandle.clear();
                    reqHandle = await sendChatCompletion();
                    response = reqHandle.response;
                    if (!response.ok) {
                        ({ errObj, errMsg } = await parseErrBody());
                    }
                }

                if (
                    !response.ok &&
                    (response.status === 404 || response.status === 400) &&
                    appliedSmartRouting &&
                    /no allowed providers|no endpoints|max_price|preferred_min_throughput|provider/i.test(
                        errMsg
                    )
                ) {
                    console.warn(
                        `[OpenRouter] Smart routing constraints rejected for '${modelId}' (${errMsg}); retrying with standard fallback routing...`
                    );
                    appliedSmartRouting = false;
                    evictOpenRouterRoutingConstraints(modelId, normalizedSessionId);
                    payload.provider = { allow_fallbacks: true, data_collection: 'allow' };
                    reqHandle.clear();
                    reqHandle = await sendChatCompletion();
                    response = reqHandle.response;
                    if (!response.ok) {
                        ({ errObj, errMsg } = await parseErrBody());
                    }
                }

                if (!response.ok) {
                    const errCode = errObj.code || response.status;
                    const upstreamRaw = errObj.metadata?.raw;
                    const upstreamMsg = upstreamRaw
                        ? ` [Upstream: ${
                              typeof upstreamRaw === 'string'
                                  ? upstreamRaw
                                  : upstreamRaw.message || JSON.stringify(upstreamRaw)
                          }]`
                        : '';

                    if (response.status === 401) {
                        throw new Error(
                            `OpenRouter Authorization Failed (401): Please verify your API Key in Settings. Details: ${errMsg}`
                        );
                    } else if (
                        response.status === 402 ||
                        errCode === 402 ||
                        errMsg.toLowerCase().includes('insufficient credits') ||
                        errMsg.toLowerCase().includes('credit')
                    ) {
                        throw new Error(
                            `OpenRouter Insufficient Credits (402): Your OpenRouter account is out of credits. Please refill at ${CLOUD_API_URLS.openRouterCreditsPage}. Details: ${errMsg}`
                        );
                    } else if (response.status === 403) {
                        throw new Error(
                            `OpenRouter Access Forbidden (403): Request was blocked by moderation or permissions. Details: ${errMsg}`
                        );
                    } else if (
                        response.status === 404 ||
                        errMsg.toLowerCase().includes('not found') ||
                        errMsg.toLowerCase().includes('no such model')
                    ) {
                        throw new Error(
                            `OpenRouter Model Not Found (404): Model '${modelId}' is not available or has been deprecated. Please select a valid model in Settings.`
                        );
                    } else if (response.status === 429) {
                        throw new Error(
                            `OpenRouter Rate Limit Exceeded (429): ${errMsg}${upstreamMsg}`
                        );
                    } else if (response.status === 400) {
                        throw new Error(`OpenRouter Bad Request (400): ${errMsg}${upstreamMsg}`);
                    }
                    throw new Error(`OpenRouter Error (${response.status}): ${errMsg}${upstreamMsg}`);
                }
            }

            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            const isSse = Boolean(response.body && contentType.includes('text/event-stream'));

            if (isSse) {
                try {
                    data = await parseOpenRouterSseStream(response, reqHandle.resetIdle);
                } catch (err) {
                    throw reqHandle.mapError(err);
                }
            } else {
                let responseText: string;
                try {
                    responseText = await response.text();
                } catch (err) {
                    throw reqHandle.mapError(err);
                }
                if (!responseText || !responseText.trim()) {
                    throw new Error('OpenRouter returned an empty response body.');
                }

                try {
                    data = JSON.parse(responseText) as OpenRouterResponsePayload;
                } catch (e) {
                    throw new Error(
                        `OpenRouter returned invalid JSON: ${responseText.substring(0, 200)}`,
                        {
                            cause: e
                        }
                    );
                }
            }
        } finally {
            reqHandle.clear();
        }
        if (data.error) {
            const errObj = data.error;
            const errMsg = errObj.message || JSON.stringify(errObj);
            const errCode = errObj.code || 500;
            if (
                errCode === 402 ||
                errMsg.toLowerCase().includes('insufficient credits') ||
                errMsg.toLowerCase().includes('credit')
            ) {
                throw new Error(`OpenRouter Insufficient Credits (402): ${errMsg}`);
            }
            throw new Error(`OpenRouter API returned error: ${errMsg}`);
        }
        return interpretOpenRouterResponse(data, {
            modelId,
            isJson,
            prompt,
            systemPrompt,
            options,
            smartRouting,
            normalizedSessionId,
            pinned
        });
    } catch (error) {
        console.error('OpenRouter Error:', error);
        throw error;
    }
}
