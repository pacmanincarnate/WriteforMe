import { describe, expect, it } from 'vitest';
import {
    capLog,
    isUnpricedCall,
    OLDER_CALLS_ID,
    splitOlderCalls,
    summarizeUsage,
    type UsageEntry
} from '@/domain/story';
import { withLogCost } from '@/services/llm';

type Entry = UsageEntry & { id: string; prompt?: string };

const call = (n: number, extra: Partial<Entry> = {}): Entry => ({
    id: `c${n}`,
    function: `Writing Agent (Turn ${n}/8)`,
    provider: 'anthropic',
    modelUsed: 'claude-sonnet-5-6',
    status: 'success',
    promptTokens: 1000,
    cachedTokens: 400,
    responseTokens: 100,
    costUsd: 0.01,
    costExact: false,
    prompt: 'x'.repeat(1000),
    ...extra
});

/** What the views add up. */
const usageOf = (log: Entry[]) => {
    const { listed, older } = splitOlderCalls(log);
    return summarizeUsage([...listed, ...older]);
};

describe('capLog', () => {
    it('keeps the totals of calls that no longer fit', () => {
        let log: Entry[] = [];
        for (let n = 0; n < 30; n++) log = capLog([call(n), ...log], 10);
        const { listed } = splitOlderCalls(log);
        expect(listed).toHaveLength(10);
        expect(listed[0].id).toBe('c29');
        const usage = usageOf(log);
        expect(usage.calls).toBe(30);
        expect(usage.tokens).toBe(33_000);
        expect(usage.parts.cacheRead).toBe(12_000);
        expect(usage.cost).toMatchObject({ calls: 30, exact: false });
        expect(usage.cost!.usd).toBeCloseTo(0.3, 6);
        // The older calls are one small entry: their prompts are gone.
        expect(JSON.stringify(log.at(-1)).length).toBeLessThan(600);
    });

    it('keeps steps and models apart, and drops what was not a call', () => {
        const log = capLog(
            [
                call(1),
                call(2, { function: 'Archivist' }),
                call(3, { modelUsed: 'claude-opus-5-6', costUsd: 0.02 }),
                { id: 'v', function: 'Gate', status: 'success' } as Entry
            ],
            0
        );
        expect(log).toHaveLength(1);
        const usage = usageOf(log);
        expect(usage.calls).toBe(3);
        expect(usage.models.map((m) => m.name).sort()).toEqual(['claude-opus-5-6', 'claude-sonnet-5-6']);
        expect(usage.steps.map((s) => s.name).sort()).toEqual(['Archivist', 'Writing Agent']);
    });

    it('does not turn a failed call into one without a price', () => {
        const usage = usageOf(capLog([call(1), call(2, { status: 'error', costUsd: null })], 0));
        expect(usage.unpricedCalls).toBe(0);
        expect(usage.cost).toMatchObject({ usd: 0.01, calls: 1 });
    });

    it('lets calls logged before costs were kept be priced when they are shown', () => {
        const log = capLog([1, 2, 3].map((n) => call(n, { costUsd: undefined, cachedTokens: 0 })), 0);
        const { older } = splitOlderCalls(log);
        // $2 per million in, $10 per million out, for three calls of 1,000 in and 100 out.
        expect(withLogCost(older[0]).costUsd).toBeCloseTo(0.009, 6);
    });

    it('leaves a short log as it is, and an emptied one empty', () => {
        const log = [call(1), call(2)];
        expect(capLog(log, 10)).toEqual(log);
        expect(capLog([], 10)).toEqual([]);
        expect(capLog([call(1), call(2)], 1).at(-1)!.id).toBe(OLDER_CALLS_ID);
    });
});

describe('calls without a price', () => {
    it('counts paid calls nobody can price, and not free, local or plan ones', () => {
        expect(isUnpricedCall(call(1, { costUsd: null }))).toBe(true);
        expect(isUnpricedCall(call(1))).toBe(false);
        expect(isUnpricedCall(call(1, { costUsd: null, status: 'pending' }))).toBe(false);
        expect(isUnpricedCall(call(1, { costUsd: null, status: 'error' }))).toBe(false);
        expect(isUnpricedCall(call(1, { costUsd: 0 }))).toBe(false);
        expect(isUnpricedCall(call(1, { costUsd: null, provider: 'koboldcpp' }))).toBe(false);
        expect(isUnpricedCall(call(1, { costUsd: null, provider: 'claude' }))).toBe(false);
        expect(isUnpricedCall(call(1, { costUsd: null, provider: 'openrouter', modelUsed: 'a/b:free' }))).toBe(false);
        expect(usageOf([call(1), call(2, { costUsd: null })]).unpricedCalls).toBe(1);
    });
});
