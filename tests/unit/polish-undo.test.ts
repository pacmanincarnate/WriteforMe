/**
 * Taking polish edits back: one by one, without touching what the author wrote since, also after
 * a later pass has read the same scene again. And what "Edit all" and "Never change" leave alone.
 */
import { describe, expect, it, vi } from 'vitest';
import {
    addNovelIgnoreRule,
    droppedPhrase,
    keepEarlierEdits,
    undoCommittedSpan,
    undoEdits,
    type CompiledThreeWaveEditPlan,
    type EarlierPass
} from '@/domain/editorial';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import {
    executeSingleHarnessTransaction,
    revertAllHarnessTransactions,
    revertHarnessTransaction,
    runAutonomousEditorialHarness,
    type ExtendedEditPlanTransaction
} from '@/pipeline/editorialHarness';

describe('undoing single edits', () => {
    const edit = { beforeProse: 'A one. B one.', afterProse: 'A two. B one.', beforeSpan: 'A one.', afterSpan: 'A two.' };

    it('leaves other changes to the scene alone, and gives up where the text is gone or occurs twice', () => {
        expect(undoCommittedSpan('A two. B one.', edit)).toBe('A one. B one.');
        expect(undoCommittedSpan('A two. B three.', edit)).toBe('A one. B three.');
        expect(undoCommittedSpan('A two. A two.', edit)).toBeNull();
        expect(undoCommittedSpan('Totally different.', edit)).toBeNull();
    });

    it('takes off an edit that was made on top of another first, whatever the order of the list', () => {
        const first = { beforeSpan: 'The old bell rang.', afterSpan: 'The bell rang once.' };
        const onTop = { beforeSpan: 'The bell rang once.', afterSpan: 'One stroke of the bell.' };
        const text = 'Fog. One stroke of the bell. My own new line.';
        for (const edits of [[first, onTop], [onTop, first]]) {
            expect(undoEdits(text, edits).text).toBe('Fog. The old bell rang. My own new line.');
        }
        expect(undoEdits('Fog.', [first])).toEqual({ text: 'Fog.', undone: [] });
    });
});

describe('a later pass', () => {
    const edit = (transactionId: string, sceneId: string, status: string) => ({
        transactionId,
        sceneId,
        status,
        beforeSpan: 'Old.',
        afterSpan: 'New.',
        tickets: [{ dossierId: `d_${transactionId}`, sceneId }]
    });
    const plan = (...transactions: unknown[]): CompiledThreeWaveEditPlan =>
        ({ waves: [{ waveKey: 'WAVE_3_MICRO', transactions }], allTransactions: transactions, xml: '' }) as unknown as CompiledThreeWaveEditPlan;
    const verdict = (dossierId: string, sceneId: string) => ({ dossierId, ticket: { sceneId } });

    it('keeps the edits still in the text, and all it did not read', () => {
        const earlier = {
            lastRunAt: '2026-12-24T10:00:00.000Z',
            editPlan: plan(
                edit('t1', 'read', 'COMMITTED'),
                edit('t2', 'read', 'PENDING'),
                edit('t3', 'rewritten', 'COMMITTED'),
                edit('t4', 'other', 'PENDING'),
                edit('t5', 'deleted', 'COMMITTED')
            ),
            tribunalResult: {
                tribunalCases: [verdict('d_t1', 'read'), verdict('d_t2', 'read'), verdict('d_t4', 'other'), verdict('d_small', 'other')]
            }
        } as unknown as EarlierPass;
        const texts: Record<string, string> = { read: 'New. More.', rewritten: 'By hand.', other: 'Old.' };
        const kept = keepEarlierEdits(
            plan(edit('t1', 'read', 'PENDING')),
            [verdict('d_t1', 'read')] as never,
            earlier,
            new Set(['read', 'rewritten']),
            (sceneId) => texts[sceneId] ?? null
        );
        const ids = kept.plan.waves[0].transactions.map((tx) => tx.transactionId);
        const pass = `earlier_${Date.parse('2026-12-24T10:00:00.000Z')}`;
        expect(ids).toEqual([`${pass}_t1`, `${pass}_t4`, 't1']);
        expect(kept.plan.allTransactions).toHaveLength(3);
        // The reasons still belong to their own edit.
        expect(kept.cases).toHaveLength(4);
        expect(kept.cases.map((item) => item.dossierId)).toContain(kept.plan.waves[0].transactions[0].tickets[0].dossierId);
        expect(kept.cases[3].dossierId).toBe('d_t1');
    });
});

const CLICHE_1 = "The bell tolled, a testament to the town's patience.";
const CLICHE_2 = 'The tide was a testament to old promises.';
const PLAIN = 'Elena crossed the damp cobblestones toward the harbor lantern.';
const FILL = 'Marcus kept his hands in his coat and watched the water.';

function start(more: (story: PipelineStory) => PipelineStory = (story) => story) {
    let story = more({
        id: 'polish_undo',
        writing_mode: 'novel',
        cast: [{ id: 'c_elena', name: 'Elena Vance' }],
        acts: [{ number: 1, title: 'Low Tide' }],
        sequences: [{ number: 1, parent_act: 1, title: 'Pier' }],
        scenes: { '0': [{ number: '1.1', title: 'Lantern' }, { number: '1.2', title: 'Ledger' }] },
        prose: {
            '0-0': { final: [PLAIN, CLICHE_1, FILL].join('\n\n') },
            '0-1': { final: [PLAIN, CLICHE_2, FILL].join('\n\n') }
        }
    } as PipelineStory);
    const showToast = vi.fn();
    const ctx = {
        getStory: () => story,
        setStory: (update: PipelineStory | ((prev: PipelineStory) => PipelineStory)) => {
            story = typeof update === 'function' ? update(story) : update;
            return story;
        },
        showToast,
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        getEditorialUseDeepLLM: () => false,
        getBannedPhrases: () => [],
        getSlopConfig: () => DEFAULT_SLOP_CONFIG,
        callAI: vi.fn()
    } as unknown as PipelineRuntimeContext;
    const text = (key: string): string => String((story.prose as Record<string, { final: string }>)[key].final);
    const write = (key: string, final: string): void => {
        ctx.setStory((prev) => ({ ...prev, prose: { ...(prev.prose as object), [key]: { final } } }));
    };
    const edits = (): ExtendedEditPlanTransaction[] =>
        ((story.editorial_harness as { editPlan: CompiledThreeWaveEditPlan }).editPlan.waves || []).flatMap(
            (wave) => wave.transactions as ExtendedEditPlanTransaction[]
        );
    const run = (mode: 'full_pipeline' | 'review_only' | 'execute_plan', scopeSceneId = 'ALL') =>
        runAutonomousEditorialHarness(ctx, { mode, scopeSceneId, useLLM: false });
    return { ctx, showToast, text, write, edits, run };
}

describe('the Polish page on a story', () => {
    it("undoes all edits and keeps the author's later changes, also after another pass", async () => {
        const { ctx, text, write, run } = start();
        await run('full_pipeline');
        expect(text('0-0') + text('0-1')).not.toContain('a testament to');
        write('0-0', `${text('0-0')}\n\nA line of my own.`);
        await run('review_only', 'sc_0_0');
        await revertAllHarnessTransactions(ctx);
        expect(text('0-0')).toBe([PLAIN, CLICHE_1, FILL, 'A line of my own.'].join('\n\n'));
        expect(text('0-1')).toBe([PLAIN, CLICHE_2, FILL].join('\n\n'));
    });

    it('says how many edits it could not undo', async () => {
        const { ctx, showToast, text, write, run } = start();
        await run('full_pipeline');
        write('0-0', 'Rewritten by hand.');
        await revertAllHarnessTransactions(ctx);
        expect(text('0-0')).toBe('Rewritten by hand.');
        expect(showToast).toHaveBeenLastCalledWith('1 edit undone. 1 stayed, because the text there has changed since.', 'warning');
    });

    it('"Edit all" makes the waiting edits and none that the author undid', async () => {
        const { ctx, text, edits, run } = start();
        await run('review_only');
        const [first, second] = edits();
        await executeSingleHarnessTransaction(ctx, first.transactionId);
        await revertHarnessTransaction(ctx, first.transactionId);
        await run('execute_plan');
        expect(edits().find((tx) => tx.transactionId === first.transactionId)?.status).toBe('REVERTED');
        expect(edits().find((tx) => tx.transactionId === second.transactionId)?.status).toBe('COMMITTED');
        expect(text(first.sceneId === 'sc_0_0' ? '0-0' : '0-1')).toContain('a testament to');
    });

    it('a rule added after the review holds when the edit is made, and says so', async () => {
        const { ctx, showToast, text, edits, run } = start();
        await run('review_only');
        ctx.setStory((prev) => addNovelIgnoreRule(prev as never, { rule_type: 'EXEMPT_SCENE', pattern: 'sc_0_0' }) as PipelineStory);
        const covered = edits().find((tx) => tx.sceneId === 'sc_0_0');
        await executeSingleHarnessTransaction(ctx, covered?.transactionId || '');
        await run('execute_plan');
        expect(showToast).toHaveBeenCalledWith('Not edited. You asked to leave this as it is.', 'warning');
        expect(text('0-0')).toContain(CLICHE_1);
        expect(text('0-1')).not.toContain('a testament to');
    });

    it('turns down an edit that drops a phrase the author keeps', async () => {
        const { ctx, showToast, text, edits, run } = start();
        await run('review_only');
        ctx.setStory((prev) => addNovelIgnoreRule(prev as never, { pattern: 'the town’s patience' }) as PipelineStory);
        ctx.setStory((prev) => addNovelIgnoreRule(prev as never, { pattern: 'a testament to' }) as PipelineStory);
        await executeSingleHarnessTransaction(ctx, edits().find((tx) => tx.sceneId === 'sc_0_0')?.transactionId || '');
        expect(text('0-0')).toContain(CLICHE_1);
        expect(showToast).toHaveBeenLastCalledWith('Not edited. The edits dropped wording you asked to keep.', 'warning');
        const keep = [{ rule_type: 'ALLOW_PHRASE', pattern: 'salt glass' }];
        expect(droppedPhrase('Salt glass and salt glass.', 'Salt glass.', keep)).toBe('salt glass');
        expect(droppedPhrase('Salt glass.', 'More salt glass.', keep)).toBe('');
    });
});
