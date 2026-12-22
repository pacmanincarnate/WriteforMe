/**
 * @module services/llm/agenticLoopGeminiRunner
 * Gemini turn loop for the Writing Agent: native function calls plus XML tool-call
 * fallback, Author's-Desk lookups, and Two-Stage XML self-revision.
 */

import { callGemini } from './gemini';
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
                    ...(state.currentTurn >= maxTurns ? { tool_choice: 'none' as const } : {}),
                    contents,
                    returnFullData: true,
                    onSuccess: turnOnSuccess,
                    max_tokens: enrichedOptions.max_tokens || 16384
                }) as Promise<GeminiFullResult>
        )) as GeminiFullResult;

        const functionCalls = response.functionCalls || [];
        const text = response.text || '';

        const inlineDraft = extractDraftIfPresent(text);

        if (functionCalls.length > 0) {
            const isFinalTurnNext = state.currentTurn >= maxTurns - 1;
            const inlineCheck = recordInlineDraftWithTools(inlineDraft, session, isFinalTurnNext);
            if (inlineCheck.shouldFinalize) {
                break;
            }
            const functionResponseParts: Array<{
                functionResponse: { name: string; response: { output: Record<string, unknown> } };
            }> = [];

            for (const fc of functionCalls) {
                const name = fc.name;
                const args = parseToolArgs(fc.args);
                const toolLabel = getToolProgressLabel(name, args);

                if (onProgress) {
                    onProgress(
                        `Agentic Loop (Gemini) [Turn ${state.currentTurn}/${maxTurns}]: Executing ${toolLabel}...`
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

                functionResponseParts.push({
                    functionResponse: {
                        name,
                        response: { output: toolPayload }
                    }
                });
            }

            contents.push({
                role: 'model',
                parts:
                    response.candidateParts && response.candidateParts.length > 0
                        ? response.candidateParts
                        : functionCalls.map((fc) => ({ functionCall: fc }))
            });
            contents.push({
                role: 'function',
                parts: functionResponseParts
            });
        } else {
            const xmlToolMatches = Array.from(
                text.matchAll(/<tool_call\s+name=["']?([^"'>]+)["']?\s*>([\s\S]*?)<\/tool_call>/gi)
            );
            if (xmlToolMatches.length > 0) {
                const isFinalTurnNext = state.currentTurn >= maxTurns - 1;
                const inlineCheck = recordInlineDraftWithTools(inlineDraft, session, isFinalTurnNext);
                if (inlineCheck.shouldFinalize) {
                    break;
                }
                const resultBlocks: string[] = [];
                for (const tcMatch of xmlToolMatches) {
                    const toolName = tcMatch[1].trim();
                    const parsedArgs = parseToolArgs(tcMatch[2]);
                    const toolLabel = getToolProgressLabel(toolName, parsedArgs);

                    if (onProgress) {
                        onProgress(
                            `Agentic Loop (Gemini) [Turn ${state.currentTurn}/${maxTurns}]: Executing ${toolLabel}...`
                        );
                    }
                    await waitForToolStep();

                    const res = await executeLocalTool(toolName, parsedArgs, context);
                    resultBlocks.push(
                        `Tool result for ${toolName}:\n${JSON.stringify(res, null, 2)}`
                    );
                }

                const turnNotice = isFinalTurnNext
                    ? `\n(Turn ${state.currentTurn} of ${maxTurns}. Finalize the scene now using <publish_draft/>, <edits>, or <prose_text>...</prose_text>.)`
                    : '';
                const diagBlock = inlineCheck.diagnostics ? `\n\n${inlineCheck.diagnostics}` : '';

                contents.push({ role: 'model', parts: [{ text }] });
                contents.push({
                    role: 'user',
                    parts: [
                        {
                            text: `${resultBlocks.join('\n\n')}${diagBlock}${turnNotice}\nPlease continue.`
                        }
                    ]
                });
            } else {
                const outcome = handleDraftOrFinalText(text, session);
                if (outcome.done || !outcome.followUpMessage) {
                    break;
                }
                contents.push({ role: 'model', parts: [{ text }] });
                contents.push({ role: 'user', parts: [{ text: outcome.followUpMessage }] });
            }
        }
        state.currentTurn++;
    }
}
