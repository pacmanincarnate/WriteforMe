/**
 * @module services/llm/agenticLoopGeminiRunner
 * Gemini turn loop for the Writing Agent: native function calls plus XML tool-call
 * fallback, terminal commit handling, and draft capture.
 */

import { isMetaCommentaryText } from '@/domain/audio';
import { callGemini } from './gemini';
import {
    getToolProgressLabel,
    parseToolArgs,
    type AgenticLoopSession
} from './agenticLoopTypes';
import type { GeminiContentItem, GeminiFullResult } from './llmTypes';
import { WRITING_AGENT_TOOLS, executeLocalTool } from './tools';

export async function runGeminiAgenticLoop(session: AgenticLoopSession): Promise<void> {
    const {
        prompt,
        systemPrompt,
        apiKey,
        model,
        maxTurns,
        onProgress,
        enrichedOptions,
        context,
        state,
        waitForToolStep,
        runLoggedAgenticTurn
    } = session;
    const contents: GeminiContentItem[] = [{ parts: [{ text: prompt }] }];
    while (state.currentTurn <= maxTurns) {
        if (onProgress) onProgress(`Agentic Loop (Gemini): Turn ${state.currentTurn}/${maxTurns}...`);
        const turnPromptDisplay =
            state.currentTurn === 1
                ? prompt
                : contents
                      .map(
                          (c) =>
                              `[${c.role || 'user'}]: ${(c.parts || [])
                                  .map((p) => p.text || JSON.stringify(p))
                                  .join('\n')}`
                      )
                      .join('\n\n');
        const response = (await runLoggedAgenticTurn(
            state.currentTurn,
            turnPromptDisplay,
            (turnOnSuccess) =>
                callGemini(apiKey, model, '', systemPrompt, false, {
                    ...enrichedOptions,
                    tools: WRITING_AGENT_TOOLS,
                    contents,
                    returnFullData: true,
                    onSuccess: turnOnSuccess,
                    max_tokens: enrichedOptions.max_tokens || 16384
                }) as Promise<GeminiFullResult>
        )) as GeminiFullResult;

        const functionCalls = response.functionCalls || [];
        const text = response.text || '';

        if (text && text.includes('<prose_text>')) {
            const pMatch = /<prose_text>([\s\S]*?)<\/prose_text>/i.exec(text);
            if (pMatch && pMatch[1].trim()) {
                state.latestDraftProse = pMatch[1].trim();
            }
        } else if (
            functionCalls.length === 0 &&
            text &&
            text.length > 200 &&
            !text.includes('<tool_call>') &&
            !isMetaCommentaryText(text)
        ) {
            state.latestDraftProse = text.trim();
        }

        if (functionCalls.length > 0) {
            let hasTerminalCommit = false;
            for (const fc of functionCalls) {
                const name = fc.name;
                const args = parseToolArgs(fc.args);
                const toolLabel = getToolProgressLabel(name, args);

                if (onProgress) {
                    onProgress(
                        `Agentic Loop (Gemini) [Turn ${state.currentTurn}/${maxTurns}]: Executing ${toolLabel}...`
                    );
                }
                console.log(
                    `[Pipeline - Writing Agent] Gemini executing tool [${name}] with args:`,
                    args
                );
                await waitForToolStep();

                const toolRes = executeLocalTool(name, args, context);
                console.log(
                    `[Pipeline - Writing Agent] Gemini tool [${name}] result:`,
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
                              _turn_notice: `Turn ${state.currentTurn} of ${maxTurns}. You must now write the final scene prose and either call commit_scene_prose or enclose in <prose_text> tags.`
                          }
                        : toolRes;

                contents.push({
                    role: 'model',
                    parts:
                        response.candidateParts && response.candidateParts.length > 0
                            ? response.candidateParts
                            : [{ functionCall: fc }]
                });
                contents.push({
                    role: 'function',
                    parts: [
                        {
                            functionResponse: {
                                name,
                                response: { output: toolPayload }
                            }
                        }
                    ]
                });
            }
            if (hasTerminalCommit) break;
        } else {
            const tcMatch = /<tool_call\s+name=["']?([^"'>]+)["']?\s*>([\s\S]*?)<\/tool_call>/i.exec(
                text
            );
            if (tcMatch) {
                const toolName = tcMatch[1].trim();
                const parsedArgs = parseToolArgs(tcMatch[2]);
                const toolLabel = getToolProgressLabel(toolName, parsedArgs);

                if (onProgress) {
                    onProgress(
                        `Agentic Loop (Gemini) [Turn ${state.currentTurn}/${maxTurns}]: Executing ${toolLabel}...`
                    );
                }
                console.log(
                    `[Pipeline - Writing Agent] Gemini executing XML tool [${toolName}] with args:`,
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
                    `[Pipeline - Writing Agent] Gemini XML tool [${toolName}] result:`,
                    res
                );

                const turnNotice =
                    state.currentTurn >= maxTurns - 1
                        ? `\n(Turn ${state.currentTurn} of ${maxTurns}. You must now write the final scene prose and either call commit_scene_prose or enclose in <prose_text> tags.)`
                        : '';

                contents.push({ role: 'model', parts: [{ text }] });
                contents.push({
                    role: 'user',
                    parts: [
                        {
                            text: `Tool result for ${toolName}:\n${JSON.stringify(
                                res,
                                null,
                                2
                            )}${turnNotice}\nPlease continue or commit final prose.`
                        }
                    ]
                });
            } else {
                if (text.includes('<prose_text>')) {
                    const m = /<prose_text>([\s\S]*?)<\/prose_text>/i.exec(text);
                    state.finalProseResult = m ? m[1].trim() : text.trim();
                } else if (!isMetaCommentaryText(text) || !state.latestDraftProse) {
                    state.finalProseResult = text.trim();
                }
                break;
            }
        }
        state.currentTurn++;
    }
}
