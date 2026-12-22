/**
 * @module services/llm/agenticLoopOpenAiRunner
 * OpenAI-compatible turn loop (OpenRouter / nano-GPT / Anthropic / KoboldCPP / CLI bridges)
 * for the Writing Agent: native tool calls with XML fallback and Two-Stage XML self-revision.
 */

import { DEFAULT_SERVICE_URLS } from '@/config';
import { CLI_BRIDGE_DEFAULT_URLS, isCliBridgeProvider, isLocalProvider } from '@/types';
import { callAnthropic } from './anthropic';
import {
    extractDraftIfPresent,
    handleDraftOrFinalText,
    recordInlineDraftWithTools
} from './agenticLoopDraftHandler';
import {
    getToolProgressLabel,
    parseToolArgs,
    type AgenticLoopSession
} from './agenticLoopTypes';
import { callKoboldCPP } from './koboldcpp';
import type { LlmCallOptions, LlmChatMessage, OpenAICompatibleFullResult } from './llmTypes';
import { callNanoGPT } from './nanogpt';
import { callOpenRouter } from './openrouter';
import { WRITING_AGENT_TOOLS, executeLocalTool } from './tools';

/**
 * Flattens native `tool_calls` and `role: 'tool'` messages into plain `assistant`/`user`
 * messages so local OpenAI-compatible servers (Basalt/llama.cpp/KoboldCPP/Ollama) can omit
 * `tools` on the final turn without template rejection.
 */
export function flattenToolMessagesForFinalTurn(messages: LlmChatMessage[]): LlmChatMessage[] {
    return messages.map((m) => {
        if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
            const names = m.tool_calls
                .map((tc) => tc.function?.name || 'tool')
                .filter(Boolean)
                .join(', ');
            const textPart = typeof m.content === 'string' && m.content.trim() ? `${m.content.trim()}\n` : '';
            return {
                role: 'assistant',
                content: `${textPart}[Called tools: ${names}]`
            };
        }
        if (m.role === 'tool') {
            const rawContent =
                typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '');
            return {
                role: 'user',
                content: `[Tool result (${m.name || 'tool'})]: ${rawContent}`
            };
        }
        return m;
    });
}

export async function runOpenAiCompatAgenticLoop(session: AgenticLoopSession): Promise<void> {
    const {
        effectiveProvider,
        prompt,
        systemPrompt,
        apiKey,
        model,
        baseUrl,
        maxTurns,
        onProgress,
        enrichedOptions,
        context,
        toolXmlDocumentation,
        state,
        waitForToolStep,
        runLoggedAgenticTurn
    } = session;
    const providerLabel =
        effectiveProvider === 'koboldcpp'
            ? 'KoboldCPP'
            : effectiveProvider === 'basalt'
              ? 'Basalt'
              : effectiveProvider === 'codex'
                ? 'Codex'
                : effectiveProvider === 'claude'
                  ? 'Claude Code'
                  : effectiveProvider === 'nanogpt'
                    ? 'nano-GPT'
                    : effectiveProvider === 'anthropic'
                      ? 'Anthropic'
                      : 'OpenRouter';

    const messages: LlmChatMessage[] = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
    ];
    let useNativeTools = true;
    let fallbackXmlPrompt = `${prompt}\n${toolXmlDocumentation}`;

    while (state.currentTurn <= maxTurns) {
        if (onProgress) {
            onProgress(`Agentic Loop (${providerLabel}): Turn ${state.currentTurn}/${maxTurns}...`);
        }

        let response: OpenAICompatibleFullResult | null = null;
        let turnResponseText = '';
        let toolCalls: OpenAICompatibleFullResult['tool_calls'] = [];

        if (useNativeTools) {
            const isFinalTurn = state.currentTurn >= maxTurns;
            const isLocalOpenAi =
                isLocalProvider(effectiveProvider) || isCliBridgeProvider(effectiveProvider);
            const turnMessages: LlmChatMessage[] =
                isFinalTurn && isLocalOpenAi
                    ? [
                          ...flattenToolMessagesForFinalTurn(messages),
                          {
                              role: 'user',
                              content:
                                  '[FINAL TURN: Tool calls are disabled. Output your final scene now inside <prose_text>...</prose_text>, or finalize your draft with <publish_draft/> or <edits>...</edits>.]'
                          }
                      ]
                    : messages;
            const turnPromptDisplay =
                state.currentTurn === 1
                    ? prompt
                    : turnMessages
                          .filter((m) => m.role !== 'system')
                          .map(
                              (m) =>
                                  `[${m.role}]: ${
                                      typeof m.content === 'string' && m.content
                                          ? m.content
                                          : JSON.stringify(m.tool_calls || '')
                                  }`
                          )
                          .join('\n\n');
            try {
                response = await runLoggedAgenticTurn(
                    state.currentTurn,
                    turnPromptDisplay,
                    (turnOnSuccess) => {
                        const turnOpts: LlmCallOptions = {
                            ...enrichedOptions,
                            ...(isFinalTurn && isLocalOpenAi
                                ? {}
                                : {
                                      tools: WRITING_AGENT_TOOLS,
                                      ...(isFinalTurn ? { tool_choice: 'none' as const } : {})
                                  }),
                            messages: turnMessages,
                            returnFullData: true,
                            onSuccess: turnOnSuccess
                        };
                        if (effectiveProvider === 'openrouter') {
                            const storyKeyForCache = String(context?.story?.id || 'global')
                                .replace(/[^a-zA-Z0-9._-]/g, '_')
                                .slice(0, 40);
                            const modelKeyForCache = String(model || 'default')
                                .replace(/[^a-zA-Z0-9._-]/g, '_')
                                .slice(0, 48);
                            const agenticRole = enrichedOptions.modelRole || 'prose';
                            const openRouterSessionId = `ep:${storyKeyForCache}:${agenticRole}:${modelKeyForCache}`;
                            return callOpenRouter(apiKey, model, '', systemPrompt, false, {
                                ...turnOpts,
                                modelRole: agenticRole,
                                sessionId: openRouterSessionId,
                                max_tokens: enrichedOptions.max_tokens || 65536
                            }) as Promise<OpenAICompatibleFullResult>;
                        } else if (effectiveProvider === 'nanogpt') {
                            return callNanoGPT(apiKey, model, '', systemPrompt, false, {
                                ...turnOpts,
                                max_tokens: enrichedOptions.max_tokens || 16384
                            }) as Promise<OpenAICompatibleFullResult>;
                        } else if (effectiveProvider === 'anthropic') {
                            return callAnthropic(apiKey, model, '', systemPrompt, false, {
                                ...turnOpts,
                                max_tokens: enrichedOptions.max_tokens || 32768
                            }) as Promise<OpenAICompatibleFullResult>;
                        }
                        const targetUrl =
                            isCliBridgeProvider(effectiveProvider)
                                ? baseUrl || CLI_BRIDGE_DEFAULT_URLS[effectiveProvider]
                                : effectiveProvider === 'basalt'
                                  ? baseUrl || DEFAULT_SERVICE_URLS.basalt
                                  : baseUrl || DEFAULT_SERVICE_URLS.koboldcpp;
                        return callKoboldCPP(targetUrl, model, '', systemPrompt, false, {
                            ...turnOpts,
                            provider: effectiveProvider,
                            max_tokens: enrichedOptions.max_tokens || 32768
                        }) as Promise<OpenAICompatibleFullResult>;
                    }
                );
                toolCalls = response?.tool_calls || [];
                turnResponseText = response?.text || '';
            } catch (turnErr) {
                const errStr = String(
                    turnErr instanceof Error ? turnErr.message : turnErr || ''
                ).toLowerCase();
                if (
                    isLocalProvider(effectiveProvider) &&
                    (errStr.includes('tool') ||
                        errStr.includes('schema') ||
                        errStr.includes('unrecognized') ||
                        errStr.includes('400'))
                ) {
                    console.warn(
                        `[callAgenticLoop] Native tools rejected by ${effectiveProvider} (${
                            turnErr instanceof Error ? turnErr.message : String(turnErr)
                        }). Switching to XML tool fallback.`
                    );
                    useNativeTools = false;
                } else {
                    throw turnErr;
                }
            }
        }

        if (!useNativeTools) {
            const fallbackResponse = await runLoggedAgenticTurn(
                state.currentTurn,
                fallbackXmlPrompt,
                (turnOnSuccess) => {
                    const fbOpts: LlmCallOptions = {
                        ...enrichedOptions,
                        onSuccess: turnOnSuccess
                    };
                    if (effectiveProvider === 'nanogpt') {
                        return callNanoGPT(
                            apiKey,
                            model,
                            fallbackXmlPrompt,
                            systemPrompt,
                            false,
                            fbOpts
                        );
                    }
                    const targetUrl =
                        isCliBridgeProvider(effectiveProvider)
                            ? baseUrl || CLI_BRIDGE_DEFAULT_URLS[effectiveProvider]
                            : baseUrl || DEFAULT_SERVICE_URLS.koboldcpp;
                    return callKoboldCPP(
                        targetUrl,
                        model,
                        fallbackXmlPrompt,
                        systemPrompt,
                        false,
                        {
                            ...fbOpts,
                            provider: effectiveProvider,
                            max_tokens: enrichedOptions.max_tokens || 32768
                        }
                    );
                }
            );
            turnResponseText =
                typeof fallbackResponse === 'string'
                    ? fallbackResponse
                    : (fallbackResponse as { text?: string } | null)?.text ||
                      JSON.stringify(fallbackResponse);
        }

        const inlineDraft = extractDraftIfPresent(turnResponseText);

        if (toolCalls.length > 0) {
            const isFinalTurnNext = state.currentTurn >= maxTurns - 1;
            const inlineCheck = recordInlineDraftWithTools(inlineDraft, session, isFinalTurnNext);
            if (inlineCheck.shouldFinalize) {
                break;
            }
            messages.push(
                response?.message || {
                    role: 'assistant',
                    tool_calls: toolCalls,
                    content: turnResponseText || null
                }
            );

            for (const tc of toolCalls) {
                const name = tc.function?.name || '';
                const args = parseToolArgs(tc.function?.arguments);
                const toolLabel = getToolProgressLabel(name, args);

                if (onProgress) {
                    onProgress(
                        `Agentic Loop (${providerLabel}) [Turn ${state.currentTurn}/${maxTurns}]: Executing ${toolLabel}...`
                    );
                }
                await waitForToolStep();

                const toolRes = await executeLocalTool(name, args, context);
                const turnNotice = isFinalTurnNext
                    ? `Turn ${state.currentTurn} of ${maxTurns}. FINAL TURN NEXT: Tools are disabled on your next turn. Finalize your scene now with <publish_draft/>, <edits>, or <prose_text>...</prose_text>.`
                    : state.currentTurn === maxTurns - 2 && state.draftCount === 0
                      ? `Turn ${state.currentTurn} of ${maxTurns}. You have not drafted prose yet — begin drafting soon inside <draft_prose>...</draft_prose> or <prose_text>...</prose_text>.`
                      : undefined;
                const toolPayload: Record<string, unknown> = {
                    ...toolRes,
                    ...(turnNotice ? { _turn_notice: turnNotice } : {}),
                    ...(inlineCheck.diagnostics
                        ? { _draft_self_check: inlineCheck.diagnostics }
                        : {})
                };

                messages.push({
                    role: 'tool',
                    tool_call_id: tc.id,
                    name,
                    content: JSON.stringify(toolPayload)
                });
            }
        } else {
            const xmlToolMatches = Array.from(
                turnResponseText.matchAll(
                    /<tool_call\s+name=["']?([^"'>]+)["']?\s*>([\s\S]*?)<\/tool_call>/gi
                )
            );
            if (xmlToolMatches.length > 0) {
                const isFinalTurnNext = state.currentTurn >= maxTurns - 1;
                const inlineCheck = recordInlineDraftWithTools(inlineDraft, session, isFinalTurnNext);
                if (inlineCheck.shouldFinalize) {
                    break;
                }
                const resultBlocks: string[] = [];
                const toolNamesCalled: string[] = [];
                for (const tcMatch of xmlToolMatches) {
                    const toolName = tcMatch[1].trim();
                    const parsedArgs = parseToolArgs(tcMatch[2]);
                    const toolLabel = getToolProgressLabel(toolName, parsedArgs);

                    if (onProgress) {
                        onProgress(
                            `Agentic Loop (${providerLabel}) [Turn ${state.currentTurn}/${maxTurns}]: Executing ${toolLabel}...`
                        );
                    }
                    await waitForToolStep();

                    const res = await executeLocalTool(toolName, parsedArgs, context);
                    toolNamesCalled.push(toolName);
                    resultBlocks.push(
                        `Tool result for ${toolName}:\n${JSON.stringify(res, null, 2)}`
                    );
                }

                const turnNotice = isFinalTurnNext
                    ? `\n(Turn ${state.currentTurn} of ${maxTurns}. FINAL TURN NEXT: Tools are disabled on your next turn. Finalize the scene now using <publish_draft/>, <edits>, or <prose_text>...</prose_text>.)`
                    : '';
                const diagBlock = inlineCheck.diagnostics
                    ? `\n\n${inlineCheck.diagnostics}`
                    : '';

                if (useNativeTools) {
                    messages.push({ role: 'assistant', content: turnResponseText });
                    messages.push({
                        role: 'user',
                        content: `${resultBlocks.join('\n\n')}${diagBlock}${turnNotice}\nPlease continue.`
                    });
                } else {
                    fallbackXmlPrompt += `\n\n${turnResponseText}\n\n<tool_response name="${toolNamesCalled.join(',')}">\n${resultBlocks.join('\n\n')}${diagBlock}${turnNotice}\n</tool_response>\n\nPlease continue.`;
                }
            } else {
                const outcome = handleDraftOrFinalText(turnResponseText, session);
                if (outcome.done || !outcome.followUpMessage) {
                    break;
                }
                if (useNativeTools) {
                    messages.push({ role: 'assistant', content: turnResponseText });
                    messages.push({ role: 'user', content: outcome.followUpMessage });
                } else {
                    fallbackXmlPrompt += `\n\n${turnResponseText}\n\n${outcome.followUpMessage}`;
                }
            }
        }
        state.currentTurn++;
    }
}
