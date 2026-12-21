/**
 * @module pipeline/escalationAcceptance
 * Shared acceptance side effects: clearing the tier's feedback ledger.
 */

import type { PipelineRuntimeContext } from './context';

export function clearFeedbackForTier(ctx: PipelineRuntimeContext, tierName: string): void {
    ctx.setFeedbackLedger((prev) => {
        const next = { ...prev };
        delete next[tierName];
        return next;
    });
}
