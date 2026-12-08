/**
 * @module services/llm/agenticLoopOpenAiRunner
 * OpenAI-compatible turn loop (OpenRouter / nano-GPT / Anthropic / KoboldCPP / CLI bridges)
 * for the Writing Agent: native tool calls with XML fallback, terminal commit handling,
 * and draft capture.
 */

import { DEFAULT_SERVICE_URLS } from '@/config';
import { isMetaCommentaryText } from '@/domain/audio';
import { CLI_BRIDGE_DEFAULT_URLS, isCliBridgeProvider, isLocalProvider } from '@/types';
import { callAnthropic } from './anthropic';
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
        console.log(
            `[Pipeline - Writing Agent] ${providerLabel} Turn ${state.currentTurn}/${maxTurns}...`
        );
        if (onProgress) {
            onProgress(`Agentic Loop (${providerLabel}): Turn ${state.currentTurn}/${maxTurns}...`);
        }

        let response: OpenAICompatibleFullResult | null = null;
        let turnResponseText = '';
        let toolCalls: OpenAICompatibleFullResult['tool_calls'] = [];

        if (useNativeTools) {
            const turnPromptDisplay =
                state.currentTurn === 1
                    ? prompt
                    : messages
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
                            tools: WRITING_AGENT_TOOLS,
                            messages,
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

        if (turnResponseText && turnResponseText.includes('<prose_text>')) {
            const pMatch = /<prose_text>([\s\S]*?)<\/prose_text>/i.exec(turnResponseText);
            if (pMatch && pMatch[1].trim()) {
                state.latestDraftProse = pMatch[1].trim();
            }
        } else if (
            toolCalls.length === 0 &&
            turnResponseText &&
            turnResponseText.length > 200 &&
            !turnResponseText.includes('<tool_call>') &&
            !isMetaCommentaryText(turnResponseText)
        ) {
            state.latestDraftProse = turnResponseText.trim();
        }

        if (toolCalls.length > 0) {
            let hasTerminalCommit = false;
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
                console.log(
                    `[Pipeline - Writing Agent] ${providerLabel} executing tool [${name}] with args:`,
                    args
                );
                await waitForToolStep();

                const toolRes = executeLocalTool(name, args, context);
                console.log(
                    `[Pipeline - Writing Agent] ${providerLabel} tool [${name}] result:`,
                    toolRes
                );

                if (name === 'commit_scene_prose') {
                    state.finalProseResult = String(args.final_prose || '').trim();
                    state.characterStateUpdates = Array.isArray(args.character_state_updates)
                        ? args.character_state_updates
                        : [];
                    state.sceneExitHook = String(args.scene_exit_hook || '');
                    hasTerminalCommit = true;
                    break;
                }

                if (name === 'evaluate_draft' && args.draft_text) {
                    state.latestDraftProse = String(args.draft_text).trim();
                }

                const toolPayload =
                    state.currentTurn >= maxTurns - 1
                        ? {
                              ...toolRes,
                              _turn_notice: `Turn ${state.currentTurn} of ${maxTurns}. You must now write the final scene prose and either call commit_scene_prose or output inside <prose_text> tags.`
                          }
                        : toolRes;

                messages.push({
                    role: 'tool',
                    tool_call_id: tc.id,
                    name,
                    content: JSON.stringify(toolPayload)
                });
            }
            if (hasTerminalCommit) break;
        } else {
            const tcMatch = /<tool_call\s+name=["']?([^"'>]+)["']?\s*>([\s\S]*?)<\/tool_call>/i.exec(
                turnResponseText
            );
            if (tcMatch) {
                const toolName = tcMatch[1].trim();
                const parsedArgs = parseToolArgs(tcMatch[2]);
                const toolLabel = getToolProgressLabel(toolName, parsedArgs);

                if (onProgress) {
                    onProgress(
                        `Agentic Loop (${providerLabel}) [Turn ${state.currentTurn}/${maxTurns}]: Executing ${toolLabel}...`
                    );
                }
                console.log(
                    `[Pipeline - Writing Agent] ${providerLabel} executing XML tool [${toolName}] with args:`,
                    parsedArgs
                );
                await waitForToolStep();

                if (toolName === 'commit_scene_prose') {
                    state.finalProseResult = String(parsedArgs.final_prose || '').trim();
                    state.characterStateUpdates = Array.isArray(parsedArgs.character_state_updates)
                        ? parsedArgs.character_state_updates
                        : [];
                    state.sceneExitHook = String(parsedArgs.scene_exit_hook || '');
                    break;
                }

                if (toolName === 'evaluate_draft' && parsedArgs.draft_text) {
                    state.latestDraftProse = String(parsedArgs.draft_text).trim();
                }

                const res = executeLocalTool(toolName, parsedArgs, context);
                console.log(
                    `[Pipeline - Writing Agent] ${providerLabel} XML tool [${toolName}] result:`,
                    res
                );

                const turnNotice =
                    state.currentTurn >= maxTurns - 1
                        ? `\n(Turn ${state.currentTurn} of ${maxTurns}. You must now write the final scene prose and either call commit_scene_prose or enclose in <prose_text> tags.)`
                        : '';

                if (useNativeTools) {
                    messages.push({ role: 'assistant', content: turnResponseText });
                    messages.push({
                        role: 'user',
                        content: `Tool result for ${toolName}:\n${JSON.stringify(
                            res,
                            null,
                            2
                        )}${turnNotice}\nPlease proceed or call commit_scene_prose.`
                    });
                } else {
                    fallbackXmlPrompt += `\n\n${turnResponseText}\n\n<tool_response name="${toolName}">\n${JSON.stringify(
                        res,
                        null,
                        2
                    )}${turnNotice}\n</tool_response>\n\nProceed to refine or commit final scene prose.`;
                }
            } else {
                if (turnResponseText.includes('<prose_text>')) {
                    const m = /<prose_text>([\s\S]*?)<\/prose_text>/i.exec(turnResponseText);
                    state.finalProseResult = m ? m[1].trim() : turnResponseText.trim();
                } else if (!isMetaCommentaryText(turnResponseText) || !state.latestDraftProse) {
                    state.finalProseResult = turnResponseText.trim();
                }
                break;
            }
        }
        state.currentTurn++;
    }
}
