/**
 * @module pipeline/escalationRsi
 * RSI (Retrieval of Story Information) auto-context: when review deviations reference
 * missing story context, inject it and re-attempt instead of escalating.
 */

import { checkAndExecuteRSI } from './continuityPipeline';
import type { PipelineRuntimeContext, PipelineStory } from './context';
import { tryLog } from './escalationLog';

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
        tryLog({ ctx, tierName, attempt, chunkPrefix }).passed(
            'Missing Facts',
            'The review missed something the story had not set up. It was added to the story.'
        );
        if (attemptCount > 2) {
            console.warn(`${tierName} review failed repeatedly with RSI. Escalating.`);
            return { executed: true, attemptCount, escalate: true };
        }
        return { executed: true, attemptCount, escalate: false };
    }
    return { executed: false, attemptCount: rsiAttemptsCount, escalate: false };
}
