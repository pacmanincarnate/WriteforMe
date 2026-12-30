/**
 * @module services/llm/usageMeter
 * Counts what the model calls of one Autopilot run have used: tokens, and dollars where a price
 * is known. The run opens it (`resetUsageMeter`), reads it between steps for its caps and closes
 * it at the end; calls outside a run are not counted. It never refuses a call.
 */

import { isUnpricedCall } from '@/domain/story/usageSummary';
import type { LlmSuccessMetadata } from './llmTypes';
import { costLogFields } from './llmCallCost';

export interface UsageMeter {
    /** Tokens reported by providers (prompt plus response) since the reset. */
    tokens: number;
    calls: number;
    /** What the priced calls cost: the provider's own charge, or tokens times the list price. */
    usd: number;
    /** Calls to a paid service whose price is not known, so `usd` leaves them out. */
    unpricedCalls: number;
    /** True while a run is going. Closed, the figures are those of the last run. */
    isOpen: boolean;
    startedAt: number;
    /** The provider's own "spent so far" figure when the run began, where one can be read. */
    spendBaseline: number | null;
}

const empty = (now: number, isOpen: boolean): UsageMeter => ({
    tokens: 0,
    calls: 0,
    usd: 0,
    unpricedCalls: 0,
    isOpen,
    startedAt: now,
    spendBaseline: null
});

let meter: UsageMeter = empty(Date.now(), false);
const listeners = new Set<() => void>();

const announce = (): void => {
    for (const listener of [...listeners]) listener();
};

export function resetUsageMeter(now: number = Date.now()): void {
    meter = empty(now, true);
    announce();
}

/** The run is over: its figures stay to be read, and later calls are not added to them. */
export function closeUsageMeter(): void {
    meter = { ...meter, isOpen: false };
    announce();
}

const count = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Adds one finished call. Calls that report no token count still count as a call. */
export function noteModelUsage(
    tokens: number | null | undefined,
    usd: number | null = null,
    isUnpriced = false
): void {
    if (!meter.isOpen) return;
    meter = {
        ...meter,
        calls: meter.calls + 1,
        tokens: meter.tokens + Math.round(count(tokens)),
        usd: meter.usd + count(usd),
        unpricedCalls: meter.unpricedCalls + (isUnpriced ? 1 : 0)
    };
    announce();
}

/** Adds a finished call from what its provider reported. `asked` prices it. */
export function noteModelUsageFrom(
    metadata: Partial<LlmSuccessMetadata> = {},
    asked?: { provider: string; model: string }
): void {
    const total = Number(metadata.tokensUsed) || 0;
    const parts = (Number(metadata.promptTokens) || 0) + (Number(metadata.responseTokens) || 0);
    if (!asked) return noteModelUsage(Math.max(total, parts));
    const modelUsed = metadata.modelUsed || asked.model;
    const { costUsd } = costLogFields({
        ...metadata,
        provider: asked.provider,
        model: modelUsed,
        thinkingTokens: metadata.thinkingTokens ?? metadata.reasoningTokensUsed
    });
    noteModelUsage(
        Math.max(total, parts),
        costUsd,
        isUnpricedCall({ status: 'success', provider: asked.provider, modelUsed, costUsd })
    );
}

export function setSpendBaseline(amount: number | null): void {
    meter = { ...meter, spendBaseline: amount };
}

export function getUsageMeter(): UsageMeter {
    return meter;
}

export function subscribeUsageMeter(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
