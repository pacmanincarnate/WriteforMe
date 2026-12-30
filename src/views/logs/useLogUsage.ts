/**
 * @module views/logs/useLogUsage
 * What the log view needs from the usage summary: the entries to list, with a cost filled in
 * where an older entry has none, the usage to add up (which also covers the calls that no longer
 * fit in the list), and the filter the reader picked in the summary.
 */

import { useMemo, useState } from 'react';
import {
    matchesUsageFilter,
    NO_USAGE_FILTER,
    splitOlderCalls,
    type UsageEntry,
    type UsageFilter
} from '@/domain/story';
import { withLogCost } from '@/services/llm';

export function useLogUsage<T extends UsageEntry & { status?: string; costUsd?: number | null }>(log: T[]) {
    const { entries, usage, older } = useMemo(() => {
        const split = splitOlderCalls(log);
        const listed = split.listed.map((entry) => withLogCost(entry));
        const older = split.older.map((row) => withLogCost(row));
        return { entries: listed, usage: [...listed, ...older], older };
    }, [log]);
    const [usageFilter, setUsageFilter] = useState<UsageFilter>(NO_USAGE_FILTER);
    const inUsageFilter = (entry: UsageEntry): boolean => matchesUsageFilter(entry, usageFilter);
    const callsIn = (rows: UsageEntry[]): number => rows.reduce((sum, row) => sum + (row.calls ?? 1), 0);
    return {
        entries,
        usage,
        /** Calls in the totals that the list no longer holds: all of them, and those in the filter. */
        olderCalls: callsIn(older),
        olderCallsInFilter: callsIn(older.filter(inUsageFilter)),
        usageFilter,
        setUsageFilter,
        inUsageFilter
    };
}
