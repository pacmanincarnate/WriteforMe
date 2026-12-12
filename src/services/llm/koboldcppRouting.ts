/**
 * @module services/llm/koboldcppRouting
 * KoboldCPP endpoint classification (local vs cloud model names) and normalization of the
 * dual `callKoboldCPP` signatures (with/without explicit baseUrl) into a resolved call.
 */

import { DEFAULT_SERVICE_URLS } from '@/config';
import { isCliBridgeProvider } from '@/types';
import { getKoboldLoadedModelName } from './koboldRuntime';
import type { LlmCallOptions } from './llmTypes';
const getGlobalKoboldLoadedModel = (): string => getKoboldLoadedModelName();
export function isLocalKoboldUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        const host = parsed.hostname.toLowerCase();
        const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
        return (host === '127.0.0.1' || host === 'localhost') && port === '5001';
    } catch {
        return false;
    }
}
export function isCloudModelName(m: unknown): boolean {
    if (!m || typeof m !== 'string') return false;
    const lower = m.toLowerCase().trim();
    return (
        lower.startsWith('gemini') ||
        lower.startsWith('gpt-') ||
        lower.startsWith('o1') ||
        lower.startsWith('o3') ||
        lower.startsWith('claude') ||
        lower.includes('anthropic/') ||
        lower.includes('google/') ||
        lower.includes('meta-llama/') ||
        lower.includes('deepseek/') ||
        lower.includes('mistralai/') ||
        lower.includes('qwen/') ||
        (lower.includes('/') && !lower.includes('\\'))
    );
}

/** The normalized arguments of a `callKoboldCPP` invocation. */
export interface ResolvedKoboldCall {
    prompt: string;
    systemPrompt: string;
    isJson: boolean;
    opts: LlmCallOptions;
    cleanBaseUrl: string;
    modelId: string | undefined;
    globalLoaded: string;
}

export function resolveKoboldCallArgs(
    baseUrlOrModel: string,
    modelOrPrompt: string,
    promptOrSys: string,
    systemPromptOrIsJson: string | boolean = true,
    isJsonOrOptions: boolean | LlmCallOptions = true,
    optionsOrUndefined: LlmCallOptions = {}
): ResolvedKoboldCall {
    let baseUrl: string = DEFAULT_SERVICE_URLS.koboldcpp;
    let model: string;
    let prompt: string;
    let systemPrompt: string;
    let isJson: boolean;
    let options: LlmCallOptions;

    let firstArg = baseUrlOrModel;
    if (
        typeof firstArg === 'string' &&
        !firstArg.startsWith('http://') &&
        !firstArg.startsWith('https://') &&
        !isCloudModelName(firstArg)
    ) {
        if (
            firstArg.includes(':') ||
            firstArg.includes('.') ||
            firstArg.startsWith('localhost')
        ) {
            firstArg = 'http://' + firstArg;
        }
    }

    if (
        typeof firstArg === 'string' &&
        (firstArg.startsWith('http://') || firstArg.startsWith('https://'))
    ) {
        baseUrl = firstArg;
        model = modelOrPrompt;
        prompt = promptOrSys;
        systemPrompt = typeof systemPromptOrIsJson === 'string' ? systemPromptOrIsJson : '';
        isJson = typeof isJsonOrOptions === 'boolean' ? isJsonOrOptions : true;
        options = optionsOrUndefined || {};
    } else {
        model = baseUrlOrModel;
        prompt = modelOrPrompt;
        systemPrompt = promptOrSys;
        isJson = typeof systemPromptOrIsJson === 'boolean' ? systemPromptOrIsJson : true;
        options =
            typeof isJsonOrOptions === 'object' && isJsonOrOptions !== null
                ? isJsonOrOptions
                : {};
    }

    const opts: LlmCallOptions = typeof options === 'object' && options !== null ? options : {};

    const cleanBaseUrl =
        baseUrl && String(baseUrl).trim()
            ? String(baseUrl)
                  .trim()
                  .replace(/\/+$/, '')
                  .replace(opts.provider === 'basalt' ? /\/v1\/?$/i : /(?!)/, '')
            : opts.provider === 'basalt'
              ? DEFAULT_SERVICE_URLS.basalt
              : DEFAULT_SERVICE_URLS.koboldcpp;

    const isPassthroughModel = isCliBridgeProvider(opts.provider) || opts.provider === 'basalt';
    let sanitizedKoboldModel = model;
    const globalLoaded = getGlobalKoboldLoadedModel();
    if (!isPassthroughModel) {
        if (
            !sanitizedKoboldModel ||
            sanitizedKoboldModel === 'koboldcpp' ||
            isCloudModelName(sanitizedKoboldModel)
        ) {
            sanitizedKoboldModel = globalLoaded || 'koboldcpp';
        }
    }
    const modelId = isPassthroughModel ? model || undefined : sanitizedKoboldModel;
    return { prompt, systemPrompt, isJson, opts, cleanBaseUrl, modelId, globalLoaded };
}
