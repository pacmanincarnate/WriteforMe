/**
 * @module services/llm/agenticLoopSession
 * Session setup for the Writing Agent loop: cache-point extraction, tool documentation,
 * Audio Drama mode detection, endpoint resolution, and prompt-logged turn execution.
 */

import {
    CLOUD_API_URLS,
    DEFAULT_SERVICE_URLS,
    getPipelineStepInfo
} from '@/config';
import { takeCachePoint } from '@/domain/prompt/cacheLayout';
import { sharedPrefixPoints } from '@/domain/prompt/sharedPrefix';
import { CLI_BRIDGE_DEFAULT_URLS, isCliBridgeProvider, isLocalProvider } from '@/types';
import { costLogFields } from './llmCallCost';
import {
    DEFAULT_PROMPT_LOG_CAP,
    type AgenticLoopParams,
    type AgenticLoopSession
} from './agenticLoopTypes';
import type { LlmCallOptions, LlmSuccessMetadata } from './llmTypes';
import { noteModelUsageFrom } from './usageMeter';

export function createAgenticLoopSession(params: AgenticLoopParams): AgenticLoopSession {
    const {
        provider = 'gemini',
        model = '',
        apiKey = '',
        baseUrl = '',
        prompt: rawPrompt = '',
        systemPrompt = '',
        context = {},
        maxTurns = 5,
        options = {},
        onProgress = null
    } = params;
    const effectiveProvider = (provider || 'gemini').toLowerCase();
    // The mark for the repeated start of the prompt is taken out here and passed on as a number.
    const { prompt, cacheSplitIndex } = takeCachePoint(rawPrompt);
    const toolDelayMs =
        typeof options?.toolDelayMs === 'number' && options.toolDelayMs >= 0
            ? options.toolDelayMs
            : 600;
    const waitForToolStep = (): Promise<void> =>
        toolDelayMs > 0
            ? new Promise((resolve) => setTimeout(resolve, toolDelayMs))
            : Promise.resolve();

    console.log(`[Pipeline - Writing Agent] Starting session with ${effectiveProvider} (${model})...`);
    if (onProgress) onProgress(`Agentic Loop: Initializing ${effectiveProvider} session...`);

    const toolXmlDocumentation = `\n\nAVAILABLE RUNTIME TOOLS:
You have access to interactive agentic tools to ground your narrative in canon, state, and literary quality:
1. inspect_character_state(character_id: string): Retrieve real-time psychological, physical, and relational state for a character.
2. query_story_lore(topic: string): Search world lore, rules, and status quo facts.
3. inspect_previous_scene_exit(): Retrieve ending tone, lingering momentum, and exit hook from preceding scene.
4. inspect_current_scene_draft(include_full_draft?: boolean): Retrieve the current scene's prior draft and review feedback when revising.
5. evaluate_draft(draft_text: string, focus_areas?: string[]): Critique your draft against genre rules, dialogue ratio / audio drama character dialogue, and clinical tropes.
6. commit_scene_prose(final_prose: string, character_state_updates?: object[], scene_exit_hook?: string): TERMINAL ACTION: Commit finalized prose to story record.
7. query_archivist(query: string, focus_entity?: string): Query the Multi-Tiered Memory Engine (Graph & Event Log) for verified historical context.
8. roll_narrative_oracle(category?: string, dramatic_context?: string): Roll an improv-style lateral dice tool for organic micro-frictions (Yes but/No and, status shifts, subtext eruptions, sensorial intrusions, oblique strategies).

To call a tool, output:
<tool_call name="tool_name">
{ "parameter_name": "value" }
</tool_call>
When done, call commit_scene_prose, or enclose your completed narrative inside <prose_text>...</prose_text>.`;

    const isAudioDramaMode = Boolean(
        (context && context.story && context.story.writing_mode === 'audio_drama') ||
            (context && context.writing_mode === 'audio_drama') ||
            options?.isAudioDrama ||
            options?.writing_mode === 'audio_drama' ||
            (typeof systemPrompt === 'string' &&
                systemPrompt.includes('MANDATORY OVERRIDE: AUDIO DRAMA SCRIPT'))
    );
    const baseLogName = options?.logName || 'Writing Agent (Agentic Loop)';
    // Scene after scene the prompt opens with the same cast and story so far. A builder that
    // marks its prompt wants caching, so the start shared with the last scene is marked too.
    const cacheSharedPoints =
        cacheSplitIndex !== null
            ? sharedPrefixPoints(`${context?.story?.id || 'global'}:${model}:${baseLogName}`, prompt, cacheSplitIndex)
            : [];
    const defaultMaxTokens =
        effectiveProvider === 'openrouter'
            ? 65536
            : isLocalProvider(effectiveProvider)
              ? 32768
              : 16384;
    const resolvedMaxTokens = options?.max_tokens || defaultMaxTokens;
    const resolvedTemp =
        options?.temperature !== undefined
            ? options.temperature
            : effectiveProvider === 'gemini'
              ? 0.8
              : effectiveProvider === 'openrouter'
                ? 0.85
                : 0.75;
    const enrichedOptions: LlmCallOptions = {
        ...options,
        ...(cacheSplitIndex !== null ? { cacheSplitIndex } : {}),
        ...(cacheSharedPoints.length > 0 ? { cacheSharedPoints } : {}),
        isWritingAgent: options?.isWritingAgent !== undefined ? options.isWritingAgent : true,
        agentType: options?.agentType || 'writing',
        isAudioDrama: isAudioDramaMode,
        writing_mode: isAudioDramaMode
            ? 'audio_drama'
            : context?.writing_mode || context?.story?.writing_mode || options?.writing_mode || 'novel',
        logName: baseLogName,
        max_tokens: resolvedMaxTokens,
        temperature: resolvedTemp
    };

    const logPromptFn = typeof options?.onPromptLog === 'function' ? options.onPromptLog : null;
    const logCap = DEFAULT_PROMPT_LOG_CAP;
    const resolveEndpoint = (): string => {
        if (effectiveProvider === 'gemini') {
            return `${CLOUD_API_URLS.geminiModels}/${model}:generateContent`;
        }
        if (effectiveProvider === 'nanogpt') return CLOUD_API_URLS.nanoGptChat;
        if (effectiveProvider === 'anthropic') return CLOUD_API_URLS.anthropicMessages;
        if (effectiveProvider === 'openrouter') {
            return CLOUD_API_URLS.openRouterChat;
        }
        if (isCliBridgeProvider(effectiveProvider)) {
            return `${baseUrl || CLI_BRIDGE_DEFAULT_URLS[effectiveProvider]}/v1/chat/completions`;
        }
        return `${baseUrl || DEFAULT_SERVICE_URLS.koboldcpp}/v1/chat/completions`;
    };
    const runLoggedAgenticTurn = async <TResult>(
        turnNum: number,
        turnPromptText: string,
        execFn: (turnOnSuccess: (metadata?: LlmSuccessMetadata) => void) => Promise<TResult>
    ): Promise<TResult> => {
        const startTime = performance.now();
        const logId = `agentic_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const turnLogName = `${baseLogName} (Turn ${turnNum}/${maxTurns})`;
        const stepInfo = getPipelineStepInfo(baseLogName);
        const initialEstPromptToks = Math.round(
            ((systemPrompt || '') + ' ' + (turnPromptText || '')).trim().split(/\s+/).length * 1.33
        );
        const requestParams = {
            provider: effectiveProvider,
            model,
            modelRole: options?.modelRole || 'prose',
            modelSize: 'prose',
            isJson: false,
            maxTokens: resolvedMaxTokens,
            temperature: resolvedTemp,
            timeoutSeconds:
                isLocalProvider(effectiveProvider)
                    ? 15 * 60
                    : undefined,
            thinking: { enabled: false, budget: 0, effort: 'none', level: 'MINIMAL' },
            endpoint: resolveEndpoint()
        };

        if (logPromptFn) {
            const entry: Record<string, unknown> = {
                id: logId,
                timestamp: new Date().toLocaleTimeString(),
                isoTimestamp: new Date().toISOString(),
                function: turnLogName,
                stepId: stepInfo?.stepId || null,
                stepTier: stepInfo?.stepTier || 'Tier 5.1',
                stepTitle: stepInfo?.stepTitle || 'Writing Agent (Prose Generator)',
                prompt: turnPromptText,
                systemPrompt,
                finalSystemPrompt: systemPrompt,
                parameters: requestParams,
                modelUsed: model,
                modelRole: options?.modelRole || 'prose',
                modelSize: 'prose',
                provider: effectiveProvider,
                status: 'pending',
                attempts: 1,
                maxRetries: 1,
                pipelineAttempt: 1,
                pipelineMaxAttempts: 3,
                errors: [],
                durationSec: null,
                durationMs: null,
                tokensUsed: null,
                promptTokens: initialEstPromptToks,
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
                validationSummary: `Dispatched to ${model} [${effectiveProvider} / prose] (Turn ${turnNum}/${maxTurns}). Waiting for response...`
            };
            logPromptFn((prev) => [entry, ...(prev || [])].slice(0, logCap));
        }

        const turnOnSuccess = (metadata: Partial<LlmSuccessMetadata> = {}): void => {
            noteModelUsageFrom(metadata);
            if (!logPromptFn) return;
            const durationSec = ((performance.now() - startTime) / 1000).toFixed(2);
            const durationMs = Math.round(performance.now() - startTime);
            const thinkingToks = metadata.thinkingTokens ?? metadata.reasoningTokensUsed ?? 0;
            const respToks =
                metadata.responseTokens ??
                (metadata.tokensUsed ? Math.max(0, metadata.tokensUsed - thinkingToks) : null);
            const promptToks = metadata.promptTokens ?? initialEstPromptToks;
            const fullResp = metadata.fullResponse || '';
            logPromptFn((prev) =>
                (prev || []).map((e) =>
                    e.id !== logId
                        ? e
                        : {
                              ...e,
                              status: 'success',
                              durationSec,
                              durationMs,
                              modelUsed: metadata.modelUsed || model,
                              tokensUsed:
                                  metadata.tokensUsed ??
                                  (promptToks || 0) + (thinkingToks || 0) + (respToks || 0),
                              promptTokens: promptToks,
                              cachedTokens: metadata.cachedTokens ?? e.cachedTokens ?? null,
                              cacheWriteTokens:
                                  metadata.cacheWriteTokens ?? e.cacheWriteTokens ?? null,
                              ...costLogFields({
                                  provider: effectiveProvider,
                                  model: metadata.modelUsed || model,
                                  promptTokens: promptToks,
                                  cachedTokens: metadata.cachedTokens,
                                  cacheWriteTokens: metadata.cacheWriteTokens,
                                  responseTokens: respToks,
                                  thinkingTokens: thinkingToks,
                                  reportedCost: metadata.reportedCost
                              }),
                              routedProvider: metadata.routedProvider || e.routedProvider || null,
                              responseTokens: respToks,
                              thinkingTokens: thinkingToks,
                              reasoningTokensUsed: thinkingToks,
                              reasoningText: metadata.reasoningText || e.reasoningText || '',
                              response: fullResp || e.response || '',
                              responseSnippet: fullResp
                                  ? fullResp.length > 300
                                      ? fullResp.slice(0, 300) + '...'
                                      : fullResp
                                  : e.responseSnippet,
                              validationSummary: `Valid response received in ${durationSec}s (${durationMs}ms)`
                          }
                )
            );
        };

        try {
            const result = await execFn(turnOnSuccess);
            if (logPromptFn) {
                const durationSec = ((performance.now() - startTime) / 1000).toFixed(2);
                const durationMs = Math.round(performance.now() - startTime);
                let respStr = '';
                if (typeof result === 'string') {
                    respStr = result;
                } else if (result && typeof result === 'object') {
                    const resObj = result as { text?: string; tool_calls?: unknown[] };
                    respStr =
                        resObj.text ||
                        (resObj.tool_calls && resObj.tool_calls.length > 0
                            ? JSON.stringify(resObj.tool_calls, null, 2)
                            : JSON.stringify(result, null, 2));
                }
                const snippet = respStr.length > 300 ? respStr.slice(0, 300) + '...' : respStr;
                const estRespToks = respStr
                    ? Math.round(respStr.trim().split(/\s+/).length * 1.33)
                    : 0;
                logPromptFn((prev) =>
                    (prev || []).map((e) => {
                        if (e.id !== logId) return e;
                        const finalPromptToks =
                            e.promptTokens !== null && e.promptTokens !== undefined
                                ? Number(e.promptTokens)
                                : initialEstPromptToks;
                        const finalRespToks =
                            e.responseTokens !== null && e.responseTokens !== undefined
                                ? Number(e.responseTokens)
                                : estRespToks;
                        const finalThinkToks = Number(e.thinkingTokens) || 0;
                        const prevValidation = String(e.validationSummary || '');
                        return {
                            ...e,
                            status: 'success',
                            durationSec: e.durationSec || durationSec,
                            durationMs: e.durationMs || durationMs,
                            response: e.response || respStr,
                            responseSnippet: e.responseSnippet || snippet,
                            promptTokens: finalPromptToks,
                            responseTokens: finalRespToks,
                            tokensUsed:
                                e.tokensUsed ?? finalPromptToks + finalThinkToks + finalRespToks,
                            validationSummary: prevValidation.startsWith('Valid response')
                                ? prevValidation
                                : `Valid response received (${respStr.length} chars) in ${durationSec}s`
                        };
                    })
                );
            }
            return result;
        } catch (err) {
            if (logPromptFn) {
                const durationSec = ((performance.now() - startTime) / 1000).toFixed(2);
                const durationMs = Math.round(performance.now() - startTime);
                const errMsg = String((err instanceof Error ? err.message : err) || 'Unknown error');
                logPromptFn((prev) =>
                    (prev || []).map((e) =>
                        e.id !== logId
                            ? e
                            : {
                                  ...e,
                                  status: 'error',
                                  durationSec,
                                  durationMs,
                                  error: errMsg,
                                  lastError: errMsg,
                                  errors: [
                                      ...(Array.isArray(e.errors) ? e.errors : []),
                                      {
                                          attempt: 1,
                                          timestamp: new Date().toLocaleTimeString(),
                                          error: errMsg
                                      }
                                  ],
                                  validationSummary: `Turn ${turnNum}/${maxTurns} failed: ${errMsg}`
                              }
                    )
                );
            }
            throw err;
        }
    };
    return {
        effectiveProvider,
        prompt,
        systemPrompt,
        apiKey,
        model,
        baseUrl,
        context,
        maxTurns,
        onProgress,
        enrichedOptions,
        toolXmlDocumentation,
        isAudioDramaMode,
        state: {
            currentTurn: 1,
            finalProseResult: null,
            characterStateUpdates: [],
            sceneExitHook: '',
            latestDraftProse: ''
        },
        waitForToolStep,
        runLoggedAgenticTurn
    };
}
