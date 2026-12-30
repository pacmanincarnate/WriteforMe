/**
 * @module hooks/useModelCallAIDispatcher
 * The centralized `callAI` dispatcher wrapper lifted out of `useModelCatalog`:
 * prefers a window-installed dispatcher, otherwise calls `dispatchAI` directly.
 */

import { useCallback } from 'react';
import { dispatchAI } from '@/pipeline';
import type { CallAiExtraOptions } from '@/pipeline/context';
import type { UseModelCallAIDispatcherParams } from './useModelCatalogTypes';

/** Wraps `dispatchAI` with the current model/thinking settings; the dependency array is verbatim. */
export function useModelCallAIDispatcher({
    story,
    storyRef,
    setCurrentPipelineStep,
    setPromptLog,
    logPipelineDelay,
    catalogState
}: UseModelCallAIDispatcherParams) {
    const {
        anthropicKey,
        anthropicModel,
        apiKey,
        apiProvider,
        apiTimeout,
        basaltModel,
        basaltUrl,
        claudeModel,
        claudeUrl,
        codexModel,
        codexUrl,
        devModel,
        devProvider,
        enableThinkingAct,
        enableThinkingScene,
        enableThinkingWriting,
        geminiModel,
        koboldLoadedModel,
        koboldModel,
        koboldUrl,
        nanoGptKey,
        nanoGptModel,
        openRouterKey,
        openRouterMaxTokens,
        openRouterModel,
        proseModel,
        proseProvider,
        reviewModel,
        reviewProvider,
        thinkingBudgetAct,
        thinkingBudgetScene,
        thinkingBudgetStoryArc,
        thinkingBudgetWriting,
    } = catalogState.publicState;
    const { stableShowToast } = catalogState;

    const callAI = useCallback(
        async (
            prompt: string,
            systemPrompt: string,
            isJson = true,
            logName = 'AI Task',
            modelRoleOrSize = 'dev',
            extraOptions?: CallAiExtraOptions
        ): Promise<string> => {
            const win =
                typeof window !== 'undefined'
                    ? (window as unknown as {
                          callAI?: (
                              p: string,
                              s: string,
                              j: boolean,
                              l: string,
                              r: string,
                              e?: CallAiExtraOptions
                          ) => Promise<unknown>;
                      })
                    : null;
            if (win && typeof win.callAI === 'function' && win.callAI !== callAI) {
                return String(
                    extraOptions
                        ? await win.callAI(prompt, systemPrompt, isJson, logName, modelRoleOrSize, extraOptions)
                        : await win.callAI(prompt, systemPrompt, isJson, logName, modelRoleOrSize)
                );
            }
            const activeStory = storyRef?.current ? storyRef.current : story;
            const res = await dispatchAI(
                {
                    prompt,
                    systemPrompt,
                    isJson,
                    logName,
                    modelRoleOrSize,
                    ...(extraOptions?.temperature !== undefined ? { temperature: extraOptions.temperature } : {}),
                    ...(extraOptions?.messages ? { messages: extraOptions.messages } : {})
                },
                {
                    modelSettings: {
                        apiProvider,
                        devProvider,
                        devModel,
                        reviewProvider,
                        reviewModel,
                        proseProvider,
                        proseModel,
                        geminiModel,
                        openRouterModel,
                        nanoGptModel,
                        anthropicModel,
                        codexModel,
                        claudeModel,
                        basaltModel,
                        koboldModel,
                        koboldLoadedModel
                    },
                    thinkingSettings: {
                        enableThinkingAct,
                        enableThinkingScene,
                        enableThinkingWriting,
                        thinkingBudgetAct,
                        thinkingBudgetStoryArc,
                        thinkingBudgetScene,
                        thinkingBudgetWriting
                    },
                    apiKey,
                    openRouterKey,
                    nanoGptKey,
                    anthropicKey,
                    koboldUrl,
                    basaltUrl,
                    codexUrl,
                    claudeUrl,
                    openRouterMaxTokens,
                    apiTimeout,
                    activeStory: (activeStory || null) as {
                        id?: string;
                        writing_mode?: string;
                    } | null
                },
                {
                    setCurrentPipelineStep,
                    setPromptLog,
                    showToast: stableShowToast,
                    logPipelineDelay
                }
            );
            return typeof res === 'string' ? res : JSON.stringify(res ?? '');
        },
        [
            anthropicKey,
            anthropicModel,
            apiKey,
            apiProvider,
            apiTimeout,
            basaltModel,
            basaltUrl,
            claudeModel,
            claudeUrl,
            codexModel,
            codexUrl,
            devModel,
            devProvider,
            enableThinkingAct,
            enableThinkingScene,
            enableThinkingWriting,
            geminiModel,
            koboldLoadedModel,
            koboldModel,
            koboldUrl,
            logPipelineDelay,
            nanoGptKey,
            nanoGptModel,
            openRouterKey,
            openRouterMaxTokens,
            openRouterModel,
            proseModel,
            proseProvider,
            reviewModel,
            reviewProvider,
            setCurrentPipelineStep,
            setPromptLog,
            stableShowToast,
            story,
            storyRef,
            thinkingBudgetAct,
            thinkingBudgetScene,
            thinkingBudgetStoryArc,
            thinkingBudgetWriting
        ]
    );

    return callAI;
}
