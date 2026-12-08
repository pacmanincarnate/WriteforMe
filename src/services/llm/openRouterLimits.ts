/**
 * @module services/llm/openRouterLimits
 * Model-family token limits, context lengths, and reasoning capability detection
 * for OpenRouter models (cached catalog first, then static family mappings).
 */

import { STORAGE_KEYS } from '@/config';
export interface OpenRouterModelLimits {
    maxOutputTokens: number;
    contextLength: number;
    supportsReasoning: boolean;
    reasoningType: 'both' | 'always_on' | 'effort' | 'budget' | 'none';
    minReasoningTokens: number;
    maxReasoningRatio: number;
}
interface CachedCatalogModelEntry {
    id?: string;
    name?: string;
    maxOutputTokens?: number;
    contextLength?: number;
    top_provider?: { max_completion_tokens?: number };
    reasoning?: {
        mandatory?: boolean;
        default_enabled?: boolean;
        supported_efforts?: unknown[];
    };
}
export function getOpenRouterModelLimits(modelId = ''): OpenRouterModelLimits {
    const rawId = String(modelId || '').trim();
    const mid = rawId.toLowerCase();
    const strippedId = mid.replace(
        /^(deepseek|google|anthropic|openai|meta-llama|mistralai|qwen|cohere)\//,
        ''
    );

    // 1. First check session/cached OpenRouter models list if available
    try {
        const cachedStr =
            (typeof sessionStorage !== 'undefined' &&
                sessionStorage.getItem(STORAGE_KEYS.openRouterModelsCache)) ||
            (typeof localStorage !== 'undefined' &&
                localStorage.getItem(STORAGE_KEYS.openRouterModelsCache));
        if (cachedStr) {
            const cachedList = JSON.parse(cachedStr) as CachedCatalogModelEntry[];
            if (Array.isArray(cachedList)) {
                const found = cachedList.find((m) => {
                    if (!m || !m.id) return false;
                    const mId = String(m.id).toLowerCase();
                    const mStripped = mId.replace(
                        /^(deepseek|google|anthropic|openai|meta-llama|mistralai|qwen|cohere)\//,
                        ''
                    );
                    return mId === mid || mStripped === strippedId || m.name?.toLowerCase() === mid;
                });
                if (found) {
                    const catalogMaxOut =
                        found.maxOutputTokens || found.top_provider?.max_completion_tokens;
                    const inferredMax =
                        found.contextLength && found.contextLength >= 131072
                            ? 65536
                            : found.contextLength && found.contextLength >= 32768
                              ? 32768
                              : 16384;
                    const effectiveMaxOut = catalogMaxOut
                        ? Math.max(catalogMaxOut, 16384)
                        : inferredMax;

                    const hasReasoningMetadata = Boolean(
                        found.reasoning &&
                            (found.reasoning.mandatory ||
                                found.reasoning.default_enabled ||
                                (Array.isArray(found.reasoning.supported_efforts) &&
                                    found.reasoning.supported_efforts.length > 0))
                    );
                    const nameSupportsReasoning =
                        mid.includes('thinking') ||
                        mid.includes('reasoner') ||
                        mid.includes('-r1') ||
                        mid.includes('qwq') ||
                        mid.includes('o1') ||
                        mid.includes('o3') ||
                        mid.includes('claude-3-7') ||
                        mid.includes('claude-3.7') ||
                        mid.includes('deepseek-v4') ||
                        mid.includes('v4-flash');

                    const supportsReasoning = Boolean(hasReasoningMetadata || nameSupportsReasoning);
                    let reasoningType: OpenRouterModelLimits['reasoningType'] = 'both';
                    if (found.reasoning?.mandatory || mid.includes('deepseek-r1')) {
                        reasoningType = 'always_on';
                    } else if (
                        (Array.isArray(found.reasoning?.supported_efforts) &&
                            found.reasoning.supported_efforts.length > 0) ||
                        mid.includes('openai/o1') ||
                        mid.includes('openai/o3') ||
                        mid.includes('o1-') ||
                        mid.includes('o3-')
                    ) {
                        reasoningType = 'effort';
                    } else if (mid.includes('claude-3-7') || mid.includes('claude-3.7')) {
                        reasoningType = 'budget';
                    }

                    return {
                        maxOutputTokens: Math.min(Math.max(effectiveMaxOut, 16384), 131072),
                        contextLength: found.contextLength || 128000,
                        supportsReasoning,
                        reasoningType,
                        minReasoningTokens: supportsReasoning ? 1024 : 0,
                        maxReasoningRatio: 0.65
                    };
                }
            }
        }
    } catch {
        // Ignore storage read or parse failure
    }

    // 2. Static mappings with generous, modern token limits for known model families
    if (mid.includes('claude-3-7') || mid.includes('claude-3.7')) {
        return {
            maxOutputTokens: 64000,
            contextLength: 200000,
            supportsReasoning: true,
            reasoningType: 'budget',
            minReasoningTokens: 1024,
            maxReasoningRatio: 0.65
        };
    }
    if (mid.includes('claude-3-5') || mid.includes('claude-3.5') || mid.includes('claude-3-haiku')) {
        return {
            maxOutputTokens: 8192,
            contextLength: 200000,
            supportsReasoning: false,
            reasoningType: 'none',
            minReasoningTokens: 0,
            maxReasoningRatio: 0
        };
    }
    if (mid.includes('claude-3-opus')) {
        return {
            maxOutputTokens: 4096,
            contextLength: 200000,
            supportsReasoning: false,
            reasoningType: 'none',
            minReasoningTokens: 0,
            maxReasoningRatio: 0
        };
    }
    if (
        mid.includes('openai/o1') ||
        mid.includes('openai/o3') ||
        mid.includes('o1-') ||
        mid.includes('o3-')
    ) {
        return {
            maxOutputTokens: 100000,
            contextLength: 200000,
            supportsReasoning: true,
            reasoningType: 'effort',
            minReasoningTokens: 0,
            maxReasoningRatio: 0.7
        };
    }
    if (mid.includes('gpt-4o')) {
        return {
            maxOutputTokens: 16384,
            contextLength: 128000,
            supportsReasoning: false,
            reasoningType: 'none',
            minReasoningTokens: 0,
            maxReasoningRatio: 0
        };
    }
    if (
        mid.includes('gemini-2') ||
        mid.includes('gemini-3') ||
        mid.includes('gemini-4') ||
        mid.includes('gemini-flash') ||
        mid.includes('gemini-pro')
    ) {
        return {
            maxOutputTokens: 65536,
            contextLength: 1048576,
            supportsReasoning: true,
            reasoningType: 'both',
            minReasoningTokens: 512,
            maxReasoningRatio: 0.65
        };
    }
    if (
        mid.includes('deepseek-v4') ||
        mid.includes('v4-flash') ||
        mid.includes('deepseek/deepseek-v4')
    ) {
        return {
            maxOutputTokens: 65536,
            contextLength: 1048576,
            supportsReasoning: true,
            reasoningType: 'both',
            minReasoningTokens: 1024,
            maxReasoningRatio: 0.65
        };
    }
    if (mid.includes('deepseek-r1') || mid.includes('deepseek/deepseek-r1')) {
        return {
            maxOutputTokens: 32768,
            contextLength: 65536,
            supportsReasoning: true,
            reasoningType: 'always_on',
            minReasoningTokens: 0,
            maxReasoningRatio: 0.65
        };
    }
    if (mid.includes('deepseek-v3') || mid.includes('deepseek-chat')) {
        return {
            maxOutputTokens: 32768,
            contextLength: 65536,
            supportsReasoning: false,
            reasoningType: 'none',
            minReasoningTokens: 0,
            maxReasoningRatio: 0
        };
    }
    if (mid.includes('qwq') || mid.includes('qvq')) {
        return {
            maxOutputTokens: 32768,
            contextLength: 32768,
            supportsReasoning: true,
            reasoningType: 'both',
            minReasoningTokens: 1024,
            maxReasoningRatio: 0.65
        };
    }
    if (mid.includes('qwen')) {
        return {
            maxOutputTokens: 16384,
            contextLength: 32768,
            supportsReasoning: false,
            reasoningType: 'none',
            minReasoningTokens: 0,
            maxReasoningRatio: 0
        };
    }
    if (mid.includes('llama')) {
        return {
            maxOutputTokens: 16384,
            contextLength: 131072,
            supportsReasoning: false,
            reasoningType: 'none',
            minReasoningTokens: 0,
            maxReasoningRatio: 0
        };
    }
    if (mid.includes('mistral') || mid.includes('codestral') || mid.includes('mixtral')) {
        return {
            maxOutputTokens: 16384,
            contextLength: 128000,
            supportsReasoning: false,
            reasoningType: 'none',
            minReasoningTokens: 0,
            maxReasoningRatio: 0
        };
    }

    const isGenericReasoning =
        mid.includes('deepseek') ||
        mid.includes('thinking') ||
        mid.includes('reasoner') ||
        mid.includes('-r1') ||
        mid.includes('flash') ||
        mid.includes('qwq');
    return {
        maxOutputTokens: 32768,
        contextLength: 128000,
        supportsReasoning: isGenericReasoning,
        reasoningType: isGenericReasoning ? 'both' : 'none',
        minReasoningTokens: isGenericReasoning ? 1024 : 0,
        maxReasoningRatio: 0.65
    };
}

export function supportsExplicitOpenRouterCacheControl(modelId = ''): boolean {
    const mid = String(modelId || '').trim().toLowerCase();
    return mid.startsWith('anthropic/') || mid.includes('/claude-');
}
