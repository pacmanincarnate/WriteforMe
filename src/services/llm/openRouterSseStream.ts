/**
 * @module services/llm/openRouterSseStream
 * OpenRouter SSE (text/event-stream) parsing into a standard completion payload,
 * with idle-activity callbacks and upstream error translation.
 */

import type { LlmChatMessage, OpenAIToolCall } from './llmTypes';
export interface OpenRouterResponsePayload {
    error?: {
        message?: string;
        code?: number;
        metadata?: {
            raw?: string | { message?: string };
        };
    };
    model?: string;
    provider?: string;
    choices?: Array<{
        finish_reason?: string;
        message?: LlmChatMessage;
    }>;
    usage?: {
        total_tokens?: number;
        prompt_tokens?: number;
        completion_tokens?: number;
        reasoning_tokens?: number;
        completion_tokens_details?: {
            reasoning_tokens?: number;
        };
        prompt_tokens_details?: {
            cached_tokens?: number;
            cache_write_tokens?: number;
        };
        cache_read_input_tokens?: number;
        cache_creation_input_tokens?: number;
        /** Credits charged for the call; one credit is one US dollar. */
        cost?: number;
        is_byok?: boolean;
        cost_details?: { upstream_inference_cost?: number | null };
    };
}
interface OpenRouterStreamReasoningDetail {
    text?: unknown;
    summary?: unknown;
}

interface OpenRouterStreamToolCallDelta {
    index?: number;
    id?: string;
    type?: string;
    function?: {
        name?: string;
        arguments?: string;
    };
}

interface OpenRouterStreamDelta {
    content?: unknown;
    reasoning?: unknown;
    reasoning_content?: unknown;
    reasoning_details?: OpenRouterStreamReasoningDetail[];
    tool_calls?: OpenRouterStreamToolCallDelta[];
}

interface OpenRouterStreamChunk {
    model?: string;
    provider?: string;
    error?: OpenRouterResponsePayload['error'];
    usage?: OpenRouterResponsePayload['usage'];
    choices?: Array<{
        finish_reason?: string | null;
        error?: OpenRouterResponsePayload['error'];
        delta?: OpenRouterStreamDelta;
        message?: LlmChatMessage;
    }>;
}

function throwOpenRouterStreamError(errObj: NonNullable<OpenRouterResponsePayload['error']>): never {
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

/**
 * Parses an OpenRouter SSE (`text/event-stream`) response into a standard completion payload.
 * Calls `onActivity()` only on real content, reasoning, or tool-call deltas (ignoring SSE `:`
 * keepalive comments so queued/hung providers still respect the configured idle timeout).
 */
export async function parseOpenRouterSseStream(
    response: Response,
    onActivity: () => void
): Promise<OpenRouterResponsePayload> {
    if (!response.body) {
        throw new Error('OpenRouter returned an empty response body.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let streamModel: string | undefined;
    let streamProvider: string | undefined;
    let finishReason: string | undefined;
    let streamUsage: OpenRouterResponsePayload['usage'] | undefined;
    let accumulatedText = '';
    let accumulatedReasoning = '';
    const toolCallMap = new Map<number, OpenAIToolCall>();
    let sawDone = false;

    const processLine = (rawLine: string): void => {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) {
            return;
        }
        if (!trimmed.startsWith('data:')) {
            return;
        }
        const dataPayload = trimmed.slice(5).trim();
        if (!dataPayload) {
            return;
        }
        if (dataPayload === '[DONE]') {
            sawDone = true;
            return;
        }

        let chunk: OpenRouterStreamChunk;
        try {
            chunk = JSON.parse(dataPayload) as OpenRouterStreamChunk;
        } catch {
            return;
        }

        if (chunk.error) {
            throwOpenRouterStreamError(chunk.error);
        }

        if (chunk.model) streamModel = chunk.model;
        if (chunk.provider) streamProvider = chunk.provider;
        if (chunk.usage) streamUsage = chunk.usage;

        const choice = chunk.choices?.[0];
        if (!choice) return;
        if (choice.error) {
            throwOpenRouterStreamError(choice.error);
        }
        if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
            finishReason = choice.finish_reason;
        }

        const delta = choice.delta;
        const msgFallback = choice.message;
        let hadDeltaActivity = false;

        const contentPiece =
            typeof delta?.content === 'string'
                ? delta.content
                : typeof msgFallback?.content === 'string'
                  ? msgFallback.content
                  : '';
        if (contentPiece.length > 0) {
            accumulatedText += contentPiece;
            hadDeltaActivity = true;
        }

        const directReasoning =
            typeof delta?.reasoning === 'string' && delta.reasoning.length > 0
                ? delta.reasoning
                : typeof delta?.reasoning_content === 'string' && delta.reasoning_content.length > 0
                  ? delta.reasoning_content
                  : typeof msgFallback?.reasoning === 'string' && msgFallback.reasoning.length > 0
                    ? msgFallback.reasoning
                    : typeof msgFallback?.reasoning_content === 'string' &&
                        msgFallback.reasoning_content.length > 0
                      ? msgFallback.reasoning_content
                      : '';

        if (directReasoning.length > 0) {
            accumulatedReasoning += directReasoning;
            hadDeltaActivity = true;
        } else if (Array.isArray(delta?.reasoning_details)) {
            let detailsText = '';
            for (const detail of delta.reasoning_details) {
                if (!detail || typeof detail !== 'object') continue;
                if (typeof detail.text === 'string' && detail.text.length > 0) {
                    detailsText += detail.text;
                } else if (typeof detail.summary === 'string' && detail.summary.length > 0) {
                    detailsText += detail.summary;
                }
            }
            if (detailsText.length > 0) {
                accumulatedReasoning += detailsText;
                hadDeltaActivity = true;
            }
        }

        const deltaToolCalls = delta?.tool_calls || msgFallback?.tool_calls;
        if (Array.isArray(deltaToolCalls) && deltaToolCalls.length > 0) {
            for (const tc of deltaToolCalls) {
                if (!tc) continue;
                const idx = typeof (tc as OpenRouterStreamToolCallDelta).index === 'number'
                    ? (tc as OpenRouterStreamToolCallDelta).index!
                    : 0;
                const existing = toolCallMap.get(idx) || {
                    type: 'function',
                    function: { name: '', arguments: '' }
                };
                if (tc.id) existing.id = tc.id;
                if (tc.type) existing.type = tc.type;
                if (tc.function) {
                    existing.function = existing.function || { name: '', arguments: '' };
                    if (typeof tc.function.name === 'string' && tc.function.name.length > 0) {
                        existing.function.name = (existing.function.name || '') + tc.function.name;
                    }
                    if (typeof tc.function.arguments === 'string' && tc.function.arguments.length > 0) {
                        existing.function.arguments =
                            (typeof existing.function.arguments === 'string'
                                ? existing.function.arguments
                                : '') + tc.function.arguments;
                    }
                }
                toolCallMap.set(idx, existing);
            }
            hadDeltaActivity = true;
        }

        if (hadDeltaActivity) {
            onActivity();
        }
    };

    try {
        while (!sawDone) {
            const { value, done } = await reader.read();
            if (done) {
                buffer += decoder.decode();
                break;
            }
            buffer += decoder.decode(value, { stream: true });
            let newlineIdx = buffer.indexOf('\n');
            while (newlineIdx !== -1) {
                const line = buffer.slice(0, newlineIdx);
                buffer = buffer.slice(newlineIdx + 1);
                processLine(line);
                if (sawDone) break;
                newlineIdx = buffer.indexOf('\n');
            }
        }
        if (!sawDone && buffer.trim().length > 0) {
            processLine(buffer);
        }
    } finally {
        reader.releaseLock();
    }

    const toolCalls = Array.from(toolCallMap.entries())
        .sort(([a], [b]) => a - b)
        .map(([, tc]) => tc);

    const message: LlmChatMessage = {
        role: 'assistant',
        content: accumulatedText,
        ...(accumulatedReasoning ? { reasoning: accumulatedReasoning } : {}),
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {})
    };

    return {
        model: streamModel,
        provider: streamProvider,
        choices: [
            {
                finish_reason: finishReason,
                message
            }
        ],
        usage: streamUsage
    };
}
