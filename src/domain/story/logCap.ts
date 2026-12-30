/**
 * @module domain/story/logCap
 * Keeps the log to its newest entries without losing what the older ones used. Calls that no
 * longer fit are added up, one row per step and model, in a single entry at the end of the log,
 * so the totals still cover the whole story. Emptying the log empties that entry with it.
 */

import { LOG_AND_PROMPT_LIMITS } from '@/config/appLimits';
import { isUsageCall, stepOf, type UsageEntry } from './usageSummary';

export const OLDER_CALLS_ID = 'older-calls';

interface OlderCalls {
    id: typeof OLDER_CALLS_ID;
    function: string;
    timestamp: string;
    olderUsage: UsageEntry[];
}

const olderUsageOf = (entry: unknown): UsageEntry[] | null => {
    const older = (entry as Partial<OlderCalls> | null)?.olderUsage;
    return (entry as { id?: unknown } | null)?.id === OLDER_CALLS_ID && Array.isArray(older) ? older : null;
};

const plus = (a: unknown, b: unknown): number => (Number(a) || 0) + (Number(b) || 0);

function addUp(rows: UsageEntry[], entry: UsageEntry): UsageEntry[] {
    const step = stepOf(entry);
    const at = rows.findIndex(
        (row) =>
            row.function === step &&
            row.provider === entry.provider &&
            row.modelUsed === entry.modelUsed &&
            row.status === entry.status &&
            Boolean(row.isAudio) === Boolean(entry.isAudio) &&
            // A null cost means nobody knows the price; a missing one is priced when it is shown.
            (row.costUsd === null) === (entry.costUsd === null) &&
            (row.costUsd === undefined) === (entry.costUsd === undefined)
    );
    const row: UsageEntry = at >= 0 ? rows[at] : {};
    const sum: UsageEntry = {
        function: step,
        provider: entry.provider,
        modelUsed: entry.modelUsed,
        status: entry.status,
        isImage: entry.isImage,
        isAudio: entry.isAudio,
        stageKey: entry.stageKey,
        // Only the engine's name is read from here; the rest would keep whole requests alive.
        ...(entry.isAudio
            ? { parameters: { backend: (entry.parameters as { backend?: unknown } | undefined)?.backend } }
            : {}),
        calls: plus(row.calls, entry.calls ?? 1),
        promptTokens: plus(row.promptTokens, entry.promptTokens),
        cachedTokens: plus(row.cachedTokens, entry.cachedTokens),
        cacheWriteTokens: plus(row.cacheWriteTokens, entry.cacheWriteTokens),
        responseTokens: plus(row.responseTokens, entry.responseTokens),
        thinkingTokens: plus(row.thinkingTokens, entry.thinkingTokens ?? entry.reasoningTokensUsed),
        costUsd: entry.costUsd == null ? entry.costUsd : plus(row.costUsd, entry.costUsd),
        costExact: Boolean(entry.costExact) && (at < 0 || Boolean(row.costExact))
    };
    return at >= 0 ? rows.map((r, i) => (i === at ? sum : r)) : [...rows, sum];
}

/** The newest entries, with everything older added up in the last one. */
export function capLog<T>(entries: ReadonlyArray<T>, cap: number = LOG_AND_PROMPT_LIMITS.promptLogCap): T[] {
    const older = entries.map(olderUsageOf).find(Boolean) || [];
    const own = entries.filter((entry) => !olderUsageOf(entry));
    const rows = own
        .slice(cap)
        .filter((entry) => entry && isUsageCall(entry as UsageEntry))
        .reduce<UsageEntry[]>((sum, entry) => addUp(sum, entry as UsageEntry), older);
    if (rows.length === 0) return own.slice(0, cap);
    const last: OlderCalls = { id: OLDER_CALLS_ID, function: 'Older calls', timestamp: '', olderUsage: rows };
    return [...own.slice(0, cap), last as unknown as T];
}

/** The log as a list to show, and as usage to add up: the older calls count but are not listed. */
export function splitOlderCalls<T>(log: ReadonlyArray<T>): { listed: T[]; older: UsageEntry[] } {
    return {
        listed: log.filter((entry) => !olderUsageOf(entry)),
        older: log.flatMap((entry) => olderUsageOf(entry) || [])
    };
}
