/**
 * @module pipeline/stepNotices
 * What the author hears when a step they started ends: one notice. A failure stays until it is
 * dismissed, and opens Settings when only a change there helps. A result links to its page when the author has moved to another one meanwhile.
 * Autopilot steps say nothing here: the header shows them, and the run says why it ended.
 */

import { isModelStop } from '@/services/llm';
import { problemInWords } from '@/utils';
import type { PipelineRuntimeContext } from './context';
import { isAccessProblem } from './modelAccess';

export function reportStepDone(ctx: PipelineRuntimeContext, message: string, goTo: string): void {
    ctx.showToast(message, 'success', { goTo });
}

/** For a page that shows the result by itself: a notice only when the author is somewhere else. */
export function reportStepDoneElsewhere(ctx: PipelineRuntimeContext, message: string, goTo: string): void {
    if (ctx.getView?.() !== goTo) reportStepDone(ctx, message, goTo);
}

/** A Stop press is not a failure and is left to the Stop button to answer. */
export function reportStepFailure(ctx: PipelineRuntimeContext, what: string, error: unknown): void {
    if (isModelStop(error)) return;
    console.error(`${what}:`, error);
    const goTo = isAccessProblem(error) ? { goTo: 'settings' } : {};
    ctx.showToast(`${what}: ${problemInWords(error)}`, 'error', { durationMs: 0, ...goTo });
}
