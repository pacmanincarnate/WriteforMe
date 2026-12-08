/**
 * @module services/llm/openRouterResultParser
 * Interprets a completed OpenRouter payload: usage/cost accounting, sticky provider pin
 * refresh, finish-reason guards, success callbacks, and JSON-vs-text extraction.
 */

import { cleanJson, extractReasoningAndContent } from '@/utils';
import type {
    LlmCallOptions,
    LlmChatMessage,
    OpenAICompatibleFullResult,
    OpenAIToolCall
} from './llmTypes';
import type { OpenRouterResponsePayload } from './openRouterSseStream';
import {
    recordRoutedProviderPin,
    type OpenRouterSmartRoutingProfile,
    type StickyProviderPin
} from './openRouterSmartRouting';

export function interpretOpenRouterResponse(
    data: OpenRouterResponsePayload,
    context: {
        modelId: string;
        isJson: boolean;
        prompt: string;
        systemPrompt: string;
        options: LlmCallOptions;
        smartRouting: OpenRouterSmartRoutingProfile | null;
        normalizedSessionId: string;
        pinned: StickyProviderPin | null;
    }
): unknown {
    const {
        modelId,
        isJson,
        prompt,
        systemPrompt,
        options,
        smartRouting,
        normalizedSessionId,
        pinned
    } = context;
    const choice = data.choices?.[0] || {};
    const finishReason = choice.finish_reason;
    const msg: LlmChatMessage = choice.message || { role: 'assistant' };
    const rawText = typeof msg.content === 'string' ? msg.content : '';
    const initialReasoning = msg.reasoning || msg.reasoning_content || '';
    const toolCalls: OpenAIToolCall[] = msg.tool_calls || [];

    const usage = data.usage || {};
    const cachedToks =
        Number(
            usage.prompt_tokens_details?.cached_tokens ?? usage.cache_read_input_tokens ?? 0
        ) || 0;
    const cacheWriteToks =
        Number(
            usage.prompt_tokens_details?.cache_write_tokens ??
                usage.cache_creation_input_tokens ??
                0
        ) || 0;
    // With the user's own provider key, OpenRouter bills its fee and the provider bills the rest.
    const reportedCost =
        typeof usage.cost === 'number'
            ? usage.cost + (usage.is_byok ? Number(usage.cost_details?.upstream_inference_cost) || 0 : 0)
            : null;
    const routedProvider = data.provider || null;
    recordRoutedProviderPin(normalizedSessionId, routedProvider, smartRouting, pinned);

    if (toolCalls.length > 0 || options.returnFullData) {
        if (options.onSuccess) {
            const rToks =
                usage.completion_tokens_details?.reasoning_tokens || usage.reasoning_tokens || 0;
            options.onSuccess({
                modelUsed: data.model || modelId,
                tokensUsed: usage.total_tokens || null,
                promptTokens: usage.prompt_tokens ?? null,
                responseTokens: usage.completion_tokens ?? null,
                thinkingTokens: rToks,
                reasoningTokensUsed: rToks,
                cachedTokens: cachedToks,
                cacheWriteTokens: cacheWriteToks,
                reportedCost,
                routedProvider,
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
              : 0;

    if (finishReason === 'length') {
        if (!text || !text.trim()) {
            throw new Error(
                `OpenRouter model (${data.model || modelId}) exceeded thinking budget (${thinkingToks} tokens used, finish_reason: "length") without generating response output.`
            );
        } else if (isJson) {
            throw new Error(
                `OpenRouter model (${data.model || modelId}) output was cut off at token limit (finish_reason: "length", ${respToks} completion tokens). Incomplete structured JSON received.`
            );
        } else {
            console.warn(
                `[OpenRouter] Generation completed with finish_reason: "length". Output may be partially truncated (${respToks} tokens).`
            );
        }
    }

    if (!text || !text.trim()) {
        if (reasoningText) {
            throw new Error(
                `OpenRouter model (${data.model || modelId}) exhausted token budget during thinking phase without generating final content.`
            );
        }
        throw new Error(
            `OpenRouter returned no content. Response payload: ${JSON.stringify(data)}`
        );
    }

    if (options.onSuccess) {
        const promptToks =
            usage.prompt_tokens !== undefined && usage.prompt_tokens !== null
                ? usage.prompt_tokens
                : prompt
                  ? Math.round(
                        ((systemPrompt || '') + ' ' + (prompt || '')).trim().split(/\s+/)
                            .length * 1.33
                    )
                  : null;
        options.onSuccess({
            modelUsed: data.model || modelId,
            tokensUsed:
                usage.total_tokens ||
                (promptToks !== null && respToks !== null
                    ? promptToks + respToks + thinkingToks
                    : null),
            promptTokens: promptToks,
            responseTokens: respToks,
            thinkingTokens: thinkingToks,
            reasoningTokensUsed: thinkingToks,
            cachedTokens: cachedToks,
            cacheWriteTokens: cacheWriteToks,
            reportedCost,
            routedProvider,
            reasoningText,
            fullResponse: text
        });
    }

    if (isJson) {
        try {
            return JSON.parse(cleanJson(text));
        } catch (e) {
            console.error('OpenRouter JSON Parse Error. Raw Text:', text);
            throw new Error(
                `Failed to parse OpenRouter response as JSON. Check console for details. Raw snippet: ${String(
                    text
                ).substring(0, 150)}`,
                { cause: e }
            );
        }
    }
    return text;
}
