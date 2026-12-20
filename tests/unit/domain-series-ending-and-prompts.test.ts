import { describe, expect, it } from 'vitest';
import {
    applyOpenThreadUpdates,
    applySeriesSceneReport,
    buildEndingContract,
    buildSequelSeed,
    checkEndingContract,
    formatEndingContract,
    formatReturningInterviewBlock,
    formatSeriesConceptRules,
    formatSeriesContext,
    formatSeriesContinuityAddendum,
    formatSeriesPlanningBlock,
    formatSeriesSceneDirectives,
    formatSeriesSequenceHints,
    formatSeriesThreadStatus,
    mergeContractViolations,
    mergeReturningCast,
    normalizeSeriesFields,
    parseContractAudit,
    parseSeriesPlan,
    validateSequelLead
} from '@/domain/series';
import type { OpenThread, SeriesPlan, Story } from '@/types';
import { isListValue, listLines, listText, promptList } from '@/utils';
import { seriesStory } from './helpers/seriesTestFixtures';

describe('hard ending contract', () => {
    it('lists what must close, pay off, stay open and stay hidden', () => {
        const story = seriesStory({
            secret_vault: [{ id: 'ssec_1_L2', title: 'Bargain', truth: 'He sold the harbour.', scope: 'series', reveal_book: 2, status: 'dormant' }]
        });
        const contract = buildEndingContract(story);
        expect(contract?.must_pay_off.map((t) => t.id)).toEqual(['S2']);
        expect(contract?.must_stay_open.map((t) => t.id)).toEqual(['S1']);
        expect(contract?.must_stay_hidden.map((s) => s.secret_id)).toEqual(['ssec_1_L2']);
        const text = formatEndingContract(contract, 'planner');
        expect(text).toContain('S1');
        expect(text).toContain('He sold the harbour.');
        expect(buildEndingContract({ id: 'standalone' })).toBeNull();
        expect(formatEndingContract(null)).toBe('');
    });

    it('flags a thread that was resolved although it had to stay open', () => {
        const story = seriesStory();
        story.open_threads = applyOpenThreadUpdates(story.open_threads, [{ id: 'S1', change: 'resolved', note: 'The thief confesses.' }], '8.2', 1);
        const violations = checkEndingContract(story);
        expect(violations).toHaveLength(1);
        expect(violations[0]).toMatchObject({ rule: 'must_stay_open', subject: 'S1' });
        expect(checkEndingContract({ id: 'standalone' })).toEqual([]);
    });

    it('reads the auditor verdict and treats an unreadable one as a pass', () => {
        expect(parseContractAudit('<audit><verdict>PASS</verdict></audit>')).toEqual([]);
        expect(parseContractAudit('garbage')).toEqual([]);
        const found = parseContractAudit(
            '<audit><verdict>FAIL</verdict><violation><rule>must_stay_open</rule><subject>S1</subject><evidence>The thief confesses on the last page.</evidence></violation></audit>'
        );
        expect(found).toEqual([{ rule: 'must_stay_open', subject: 'S1', evidence: 'The thief confesses on the last page.' }]);
    });

    it('applies a scene report: movement, a new thread, a leak and a broken contract', () => {
        const story = seriesStory({
            secret_vault: [{ id: 'ssec_1_L2', title: 'Bargain', truth: 'He sold the harbour.', scope: 'series', reveal_book: 2, parent_secret_id: 'ssec_1', status: 'dormant' }]
        });
        const res = applySeriesSceneReport(
            story,
            {
                open_thread_updates: [{ id: 'S1', change: 'resolved', note: 'The thief confesses.' }],
                new_thread_candidates: [{ title: 'The second seal', promise: 'Who holds it?' }],
                secret_events: [
                    { secret_id: 'ssec_1_L2', event: 'leaked', evidence: 'Marcus says it aloud.' },
                    { secret_id: 'unknown', event: 'leaked' }
                ]
            },
            '8.2'
        );
        expect(res.openedThreads.map((t) => t.title)).toEqual(['The second seal']);
        expect(res.patch.open_threads).toHaveLength(3);
        expect(res.newViolations.map((v) => v.rule).sort()).toEqual(['must_stay_hidden', 'must_stay_open']);
        expect(res.patch.series?.contract_violations).toHaveLength(2);

        const again = applySeriesSceneReport({ ...story, ...res.patch }, { secret_events: [{ secret_id: 'ssec_1_L2', event: 'leaked', evidence: 'Marcus says it aloud.' }] }, '8.2');
        expect(again.newViolations).toEqual([]);
        expect(again.patch.series?.contract_violations).toHaveLength(2);
    });

    it('leaves a standalone story alone when a report arrives', () => {
        const res = applySeriesSceneReport({ id: 'standalone' }, { open_thread_updates: [{ id: 'S1', change: 'advanced', note: 'x' }] }, '1.1');
        expect(res).toEqual({ patch: {}, openedThreads: [], newViolations: [] });
        expect(mergeContractViolations(undefined, [])).toEqual([]);
    });

    it('derives thread limits strictly from target_word_count and ignores stray target_words', () => {
        const cappedStory = seriesStory({ target_word_count: 20000, target_words: 150000 });
        const capped = applySeriesSceneReport(
            cappedStory,
            { new_thread_candidates: [{ title: 'Capped thread', promise: 'Who sent it?' }] },
            '2.1'
        );
        expect(capped.openedThreads).toEqual([]);

        const defaultedStory = seriesStory({ target_word_count: undefined, target_words: 20000 });
        const defaulted = applySeriesSceneReport(
            defaultedStory,
            { new_thread_candidates: [{ title: 'Third thread', promise: 'Who sent it?' }] },
            '2.1'
        );
        expect(defaulted.openedThreads.map((t) => t.title)).toEqual(['Third thread']);
    });
});

describe('sequel seed', () => {
    const template = { id: 'tpl', title: 'Untitled Story', cast: [], threads: [], prose: {}, style: { genre: '' } };

    it('builds Book 2 from a finished Book 1', () => {
        const source = seriesStory({
            prose: { '0-0': { final: 'Some prose.' } },
            character_states: { 'Elena Vance': { name: 'Elena Vance', emotional_state: 'Wary', location: 'Customs house' } },
            story_so_far: 'Elena exposed the fraud.',
            world_primer: 'A storm-battered harbour town.'
        });
        const seed = buildSequelSeed(source, { newStoryId: 'story_b2', title: 'Salt Debt', concept: 'The debt comes due.', recap: 'Elena exposed the fraud and took the customs house.' }, template) as Record<string, unknown>;
        const series = seed.series as NonNullable<Story['series']>;
        expect(seed).toMatchObject({ id: 'story_b2', title: 'Salt Debt', concept: 'The debt comes due.', world_primer: 'A storm-battered harbour town.' });
        expect(series.book_number).toBe(2);
        expect(series.id).toBe(source.series?.id);
        expect(series.previous_books).toEqual([
            { book_number: 1, story_id: 'story_b1', title: 'Tide Ledger', recap: 'Elena exposed the fraud and took the customs house.' }
        ]);
        expect(series.returning_cast?.map((c) => c.name)).toEqual(['Elena Vance', 'Marcus Hale']);
        expect(series.plan?.books.map((b) => b.status)).toEqual(['written', 'current']);
        expect(seed.prose).toEqual({});
        expect(seed.cast).toEqual([]);
        const threads = seed.open_threads as OpenThread[];
        expect(threads.map((t) => [t.id, t.intent])).toEqual([
            ['S1', 'pay_off'],
            ['S2', undefined]
        ]);
        expect(threads.every((t) => (t.planned_sequences || []).length === 0)).toBe(true);
    });

    it('starts a series from a standalone story', () => {
        const seed = buildSequelSeed({ id: 'solo', title: 'Solo', concept: 'Ada sails alone.', cast: [{ name: 'Ada' }] } as never, { newStoryId: 'n', title: '', concept: 'More.' }, template) as Record<string, unknown>;
        const series = seed.series as NonNullable<Story['series']>;
        expect(series).toMatchObject({ id: 'series_solo', title: 'Solo', book_number: 2 });
        expect(seed.title).toBe('Solo: Book 2');
        expect(series.previous_books[0].recap.length).toBeGreaterThan(0);
    });

    it('locks the voice of a returning character and lets the web change', () => {
        const returning = [
            { name: 'Elena Vance', vocal_cadence: 'Clipped.', voice_sample: 'sample.wav', corner_role_prior: 'Protagonist', details: { deep_profile: 'OLD INTERVIEW' }, book_last_seen: 1 }
        ];
        const merged = mergeReturningCast(
            [
                { name: 'elena vance', role: 'Mentor', corner_role: 'ALLY', vocal_cadence: 'Flowery and long.' },
                { name: 'New Face', role: 'Protagonist', corner_role: 'MAIN_CHARACTER', vocal_cadence: 'Blunt.' }
            ] as never,
            returning as never
        ) as Array<Record<string, unknown>>;
        expect(merged[0]).toMatchObject({ corner_role: 'ALLY', vocal_cadence: 'Clipped.' });
        expect(merged[0].returning_from_book).toBeTruthy();
        expect(merged[0].prior_deep_profile).toBe('OLD INTERVIEW');
        expect(merged[1].vocal_cadence).toBe('Blunt.');
        expect(merged[1].returning_from_book).toBeUndefined();
        expect(validateSequelLead(merged as never, returning)).toBe(false);
        expect(validateSequelLead([{ name: 'Elena Vance', corner_role: 'MAIN_CHARACTER' }] as never, returning)).toBe(true);
        expect(formatReturningInterviewBlock(merged[0], 2)).toContain('OLD INTERVIEW');
        expect(formatReturningInterviewBlock(merged[1], 2)).toBe('');
    });
});

describe('series prompt blocks', () => {
    it('are empty for a standalone story, so its prompts do not change', () => {
        const standalone = { id: 'solo', title: 'Solo', threads: [{ id: 'T1', name: 'A', description: 'a' }], secret_vault: [{ id: 'v', title: 't', truth: 'x' }] } as never;
        expect(formatSeriesContext(standalone)).toBe('');
        expect(formatSeriesConceptRules(standalone)).toBe('');
        expect(formatSeriesPlanningBlock(standalone)).toBe('');
        expect(formatSeriesSequenceHints(standalone)).toBe('');
        expect(formatSeriesSceneDirectives(standalone, 8, 'prose')).toBe('');
        expect(formatSeriesSceneDirectives(standalone, 8, 'planner')).toBe('');
        expect(formatSeriesContinuityAddendum(standalone)).toBe('');
        expect(formatSeriesThreadStatus(standalone)).toBe('');
        expect(formatSeriesContext(null)).toBe('');
    });

    it('carry the plan, the threads and the ending contract for a series', () => {
        const story = seriesStory();
        expect(formatSeriesContext(story)).toContain('The Harbour Books');
        expect(formatSeriesConceptRules(story).length).toBeGreaterThan(0);
        const planning = formatSeriesPlanningBlock(story);
        expect(planning).toContain('Will Elena expose the customs fraud?');
        expect(planning).toContain('The missing ledger');
        expect(formatSeriesSequenceHints(story)).toContain('S1');
        expect(formatSeriesSceneDirectives(story, 3, 'prose')).toContain('The missing ledger');
        expect(formatSeriesSceneDirectives(story, 4, 'prose')).toBe('');
        const ending = formatSeriesSceneDirectives(story, 8, 'prose');
        expect(ending).toContain('S1');
        expect(formatSeriesContinuityAddendum(story)).toContain('open_thread_updates');
        expect(formatSeriesThreadStatus(story)).toContain('S2 "The brother"');
    });
});

describe('list markup in plan values', () => {
    const ITEMS = `<item>The friendship and home.</item>
        <item>Jess's trust in Cass.</item>`;

    it('reads <item> lists in the architect output as one entry per line', () => {
        const { plan } = parseSeriesPlan(
            `<response><series_question>Q?</series_question><books><book number="1" role="opener">
            <book_question>Can they?</book_question><stakes_scope>${ITEMS}</stakes_scope>
            <handoff_state>- Late December.\n- Tyler remains untold.</handoff_state></book></books></response>`,
            { bookNumber: 1 }
        );
        expect(plan.books[0].stakes_scope).toBe("The friendship and home.\nJess's trust in Cass.");
        expect(plan.books[0].handoff_state).toBe('Late December.\nTyler remains untold.');
        expect(plan.books[0].book_question).toBe('Can they?');
    });

    it('repairs stored <item> strings on load', () => {
        const story = normalizeSeriesFields({
            series: {
                id: 's1',
                title: 'S',
                book_number: 1,
                plan: { series_question: 'Q?', books: [{ book_number: 1, role: 'opener', stakes_scope: ITEMS }] }
            }
        } as Record<string, unknown>) as { series: { plan: SeriesPlan } };
        expect(story.series.plan.books[0].stakes_scope).toBe("The friendship and home.\nJess's trust in Cass.");
    });

    it('leaves plain prose alone', () => {
        expect(listText('  One paragraph - with a dash.\n\nAnother.  ')).toBe('One paragraph - with a dash.\n\nAnother.');
        expect(listLines('<ul><li>A</li><li>B</li></ul>')).toEqual(['A', 'B']);
    });

    it('sends several entries to the model as a dash list and prose as it is', () => {
        expect(promptList('A\nB')).toBe('\n- A\n- B\n');
        expect(promptList('* A\n* B')).toBe('\n- A\n- B\n');
        expect(promptList('One sentence.')).toBe('One sentence.');
        expect(promptList('Para one.\n\nPara two.')).toBe('Para one.\n\nPara two.');
        expect(isListValue('Para one.\n\nPara two.')).toBe(false);
    });
});
