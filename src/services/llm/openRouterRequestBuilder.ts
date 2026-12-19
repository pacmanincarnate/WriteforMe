/**
 * @module services/llm/openRouterRequestBuilder
 * Pre-flight pieces of an OpenRouter chat call: Anthropic cache_control breakpoint marking,
 * writing/review/architecture role detection, and reasoning budget payload construction.
 */

import { cacheMarkedBlocks, cacheSegments } from '@/domain/prompt/cacheLayout';
import type { OpenRouterModelLimits } from './openRouterLimits';
import { supportsExplicitOpenRouterCacheControl } from './openRouterLimits';
import type { LlmCallOptions, LlmChatMessage } from './llmTypes';

/**
 * Marks cache breakpoints on the opening system/user messages for Anthropic models that
 * support explicit `cache_control`. Returns the (possibly unchanged) messages plus whether
 * any breakpoint was applied, so the caller can retry without them on rejection.
 */
export function applyOpenRouterCacheControl(
    modelId: string,
    baseMessages: LlmChatMessage[],
    options: LlmCallOptions
): { messages: LlmChatMessage[]; appliedExplicitCacheControl: boolean } {
    let appliedExplicitCacheControl = false;
    let messages = baseMessages;
    if (supportsExplicitOpenRouterCacheControl(modelId)) {
        let markedSystem = false;
        // The opening user message: the whole prompt of a single call, or the first message
        // of a conversation, which is re-read on every turn.
        const openingIndex = baseMessages.findIndex((m) => m.role === 'user');
        messages = baseMessages.map((m, idx) => {
            if (
                !markedSystem &&
                m.role === 'system' &&
                typeof m.content === 'string' &&
                m.content.length >= 512
            ) {
                markedSystem = true;
                appliedExplicitCacheControl = true;
                return {
                    ...m,
                    content: [
                        { type: 'text', text: m.content, cache_control: { type: 'ephemeral' } }
                    ]
                };
            }
            const parts =
                idx === openingIndex && typeof m.content === 'string'
                    ? cacheSegments(m.content, [...(options.cacheSharedPoints || []), options.cacheSplitIndex])
                    : null;
            if (parts) {
                appliedExplicitCacheControl = true;
                return {
                    ...m,
                    content: cacheMarkedBlocks(parts)
                };
            }
            return m;
        });
    }
    return { messages, appliedExplicitCacheControl };
}

/** Classifies the call as writing / review / creative-architecture and picks the default temperature. */
export function detectOpenRouterCallRoles(options: LlmCallOptions): {
    isWriting: boolean;
    isReviewRoleCall: boolean;
    isCreativeArchitecture: boolean;
    defaultTemp: number;
} {
    const logLower = String(options.logName || '').toLowerCase();
    const isReviewRoleCall = options.modelRole === 'review';
    const isWriting = Boolean(
        options.isWritingAgent ||
            options.agentType === 'writing' ||
            (options.logName &&
                ((options.logName.includes('Writing Agent') &&
                    !options.logName.includes('Review') &&
                    !options.logName.includes('Surgical')) ||
                    options.logName.includes('Prose Generator') ||
                    options.logName.includes('Prose Writer')))
    );

    const isCreativeArchitecture =
        !isWriting &&
        !isReviewRoleCall &&
        Boolean(
            options.isCreativeArchitecture ||
                options.agentType === 'architecture' ||
                options.agentType === 'creative_architecture' ||
                logLower.includes('conceptual') ||
                logLower.includes('character') ||
                logLower.includes('story arc') ||
                logLower.includes('act agent') ||
                logLower.includes('act planner') ||
                logLower.includes('scene agent') ||
                logLower.includes('scene expander') ||
                logLower.includes('scene roster') ||
                logLower.includes('scene weaver') ||
                logLower.includes('sequence agent') ||
                logLower.includes('beat agent') ||
                logLower.includes('directive') ||
                logLower.includes('lore')
        );

    const defaultTemp = isWriting ? 0.85 : isCreativeArchitecture ? 0.75 : 0.6;
    return { isWriting, isReviewRoleCall, isCreativeArchitecture, defaultTemp };
}

/**
 * Builds the `reasoning` payload for the model's reasoning type and adjusts the output-token
 * target so thinking budget and generation headroom both fit.
 */
export function buildOpenRouterReasoningPayload(
    options: LlmCallOptions,
    limits: OpenRouterModelLimits,
    initialTargetMaxTokens: number
): { reasoningPayload: Record<string, unknown> | undefined; targetMaxTokens: number } {
    let targetMaxTokens = initialTargetMaxTokens;
    const isThinkingEnabled = Boolean(
        options.thinking &&
            options.thinking.enabled &&
            ((options.thinking.budget || 0) > 0 ||
                (options.thinking.effort && options.thinking.effort !== 'none'))
    );

    let reasoningPayload: Record<string, unknown> | undefined;
    if (isThinkingEnabled && limits.supportsReasoning) {
        if (limits.reasoningType === 'effort') {
            const budget = options.thinking?.budget || 0;
            reasoningPayload = {
                effort:
                    options.thinking?.effort ||
                    (budget <= 2048 ? 'low' : budget <= 4096 ? 'medium' : 'high')
            };
            targetMaxTokens = Math.min(
                limits.maxOutputTokens,
                Math.max(targetMaxTokens, 32768)
            );
        } else if (limits.reasoningType === 'always_on') {
            reasoningPayload = { exclude: false };
            targetMaxTokens = limits.maxOutputTokens;
        } else {
            const minGenHeadroom =
                limits.maxOutputTokens > 32768
                    ? 24576
                    : limits.maxOutputTokens > 16384
                      ? 12288
                      : 8192;
            const maxAllowableBudget = Math.max(
                limits.minReasoningTokens || 1024,
                limits.maxOutputTokens - minGenHeadroom
            );

            let safeBudget = Math.min(options.thinking?.budget || 4096, maxAllowableBudget);
            if (limits.minReasoningTokens && safeBudget < limits.minReasoningTokens) {
                safeBudget = limits.minReasoningTokens;
            }

            reasoningPayload = {
                max_tokens: safeBudget,
                exclude: false
            };

            targetMaxTokens = Math.min(
                limits.maxOutputTokens,
                Math.max(safeBudget + minGenHeadroom, targetMaxTokens)
            );
            if (targetMaxTokens <= safeBudget) {
                targetMaxTokens = Math.min(
                    limits.maxOutputTokens,
                    safeBudget + (limits.maxOutputTokens > 16384 ? 8192 : 4096)
                );
            }
        }
    } else if (limits.supportsReasoning) {
        if (limits.reasoningType === 'always_on') {
            reasoningPayload = { exclude: false };
            targetMaxTokens = limits.maxOutputTokens;
        } else {
            reasoningPayload = { effort: 'none' };
            targetMaxTokens = Math.min(
                limits.maxOutputTokens,
                Math.max(targetMaxTokens, limits.maxOutputTokens > 16384 ? 32768 : 8192)
            );
        }
    }
    return { reasoningPayload, targetMaxTokens };
}
