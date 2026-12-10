/**
 * @module pipeline/escalationRsi
 * RSI (Retrieval of Story Information) auto-context: when review deviations reference
 * missing story context, inject it and re-attempt instead of escalating.
 */

import { RETRY_LIMITS } from '@/config';
import { checkAndExecuteRSI } from './continuityPipeline';
import type { PipelineRuntimeContext, PipelineStory } from './context';

export async function tryRsiAutoContext(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix: string;
    reasons: string[];
    currentStory: PipelineStory;
    rsiAttemptsCount: number;
}): Promise<{ executed: boolean; attemptCount: number; escalate: boolean }> {
    const { ctx, tierName, attempt, chunkPrefix, reasons, currentStory, rsiAttemptsCount } = args;
    let rsiExecuted = false;
    for (const reason of reasons) {
        const rsiResult = await checkAndExecuteRSI(ctx, reason, currentStory);
        if (rsiResult) {
            rsiExecuted = true;
            break;
        }
    }

    if (rsiExecuted) {
        const attemptCount = rsiAttemptsCount + 1;
        console.log(`[RSI Executed] Count: ${attemptCount}`);
        ctx.showToast(
            `RSI auto-injected missing story context. Retrying ${tierName}...`,
            'info'
        );
        const nextAction =
            attemptCount > 2
                ? `Exceeded RSI patch limit. Escalating to Attempt ${attempt + 1}/3`
                : `Auto-injected missing story context into world/character state. Re-attempting ${tierName} (Attempt ${attempt}/3)`;
        ctx.logPipelineValidation(
            `${tierName} RSI Auto-Context (Attempt ${attempt}/3)${chunkPrefix}`,
            true,
            'RSI automatically resolved missing world or character context from review feedback.',
            null,
            {
                attempt,
                maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                tierName,
                type: 'rsi_patch',
                actionTaken: nextAction
            }
        );
        if (attemptCount > 2) {
            console.warn(`${tierName} review failed repeatedly with RSI. Escalating.`);
            return { executed: true, attemptCount, escalate: true };
        }
        return { executed: true, attemptCount, escalate: false };
    }
    return { executed: false, attemptCount: rsiAttemptsCount, escalate: false };
}
