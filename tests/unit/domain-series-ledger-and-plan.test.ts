import { describe, expect, it } from 'vitest';
import { migrateStoryToSequences } from '@/domain/lifecycle';
import {
    acceptThreadCandidates,
    allocateThreadBeats,
    applyOpenThreadUpdates,
    carrySecretsToSequel,
    createSeriesOpener,
    getSeriesThreadDirectivesForSequence,
    HIDDEN_REVEAL_SEQUENCE,
    isHiddenThisBook,
    isRevealDueThisBook,
    isSeriesStory,
    keepSeriesVaultEntries,
    materializeSeriesSecrets,
    nextSeriesThreadId,
    normalizeOpenThreads,
    normalizeSeriesFields,
    parseSeriesPlan,
    planThreadsForBook,
    seriesBadgeLabel,
    seriesThreadLimits,
    validateThreadCoverage
} from '@/domain/series';
import type { Story } from '@/types';
import { plan, seriesStory, thread } from './helpers/seriesTestFixtures';

describe('series thread ledger', () => {
    it('scales the limits with the length of the book', () => {
        expect(seriesThreadLimits(20000)).toEqual({ maxOpen: 2, maxPayOffs: 1 });
        expect(seriesThreadLimits(40000)).toEqual({ maxOpen: 3, maxPayOffs: 1 });
        expect(seriesThreadLimits(80000)).toEqual({ maxOpen: 4, maxPayOffs: 2 });
        expect(seriesThreadLimits(200000)).toEqual({ maxOpen: 5, maxPayOffs: 2 });
        expect(seriesThreadLimits(undefined)).toEqual({ maxOpen: 4, maxPayOffs: 2 });
    });

    it('normalizes saved threads without throwing and keeps ids unique', () => {
        const out = normalizeOpenThreads([
            null,
            'junk',
            { id: 's1', name: 'Old name field', status: 'ADVANCED' },
            { id: 'S1', title: 'Duplicate id', status: 'nonsense', kind: 'weird' },
            {}
        ]);
        expect(out.map((t) => t.id)).toEqual(['S1', 'S2']);
        expect(out[0]).toMatchObject({ title: 'Old name field', status: 'advanced', kind: 'plot', origin_book: 1 });
        expect(out[1]).toMatchObject({ status: 'open', kind: 'plot' });
        expect(normalizeOpenThreads('nope')).toEqual([]);
        expect(nextSeriesThreadId(out)).toBe('S3');
    });

    it('plans intents from the roadmap, rests off-stage threads and caps pay-offs', () => {
        const threads = [
            thread({ id: 'S1' }),
            thread({ id: 'S2', owners: ['Somebody Absent'] }),
            thread({ id: 'S3' }),
            thread({ id: 'S4', status: 'resolved' })
        ];
        const planned = planThreadsForBook(
            threads,
            { thread_intents: { S1: 'pay_off', S2: 'advance', S3: 'pay_off' } },
            2,
            [{ name: 'Elena Vance' }],
            { maxOpen: 4, maxPayOffs: 1 }
        );
        expect(planned.map((t) => t.intent)).toEqual(['pay_off', 'rest', 'advance', undefined]);
    });

    it('schedules pay-offs late and leaves deferred threads off the page', () => {
        const scheduled = allocateThreadBeats(
            [thread({ intent: 'pay_off' }), thread({ id: 'S2', intent: 'defer' }), thread({ id: 'S3', intent: 'advance' })],
            8
        );
        expect(Math.max(...(scheduled[0].planned_sequences || []))).toBe(7);
        expect(scheduled[1].planned_sequences).toEqual([]);
        expect(scheduled[2].planned_sequences?.length).toBe(2);
        expect(validateThreadCoverage(scheduled, 8)).toEqual([]);
        expect(validateThreadCoverage([thread({ intent: 'pay_off', planned_sequences: [2] })], 8)).toHaveLength(1);
    });

    it('gives directives only in the planned sequences and reminds the reader of old threads', () => {
        const story = seriesStory({
            series: { ...createSeriesOpener('The Harbour Books', 'x', 1), book_number: 2 }
        });
        const inSeq3 = getSeriesThreadDirectivesForSequence(story, 3);
        expect(inSeq3.map((d) => d.thread_id)).toEqual(['S1']);
        expect(inSeq3[0].needsReminder).toBe(true);
        expect(getSeriesThreadDirectivesForSequence(story, 4)).toEqual([]);
        expect(getSeriesThreadDirectivesForSequence({ open_threads: story.open_threads }, 3)).toEqual([]);
    });

    it('records scene updates and never revives an abandoned thread', () => {
        const updated = applyOpenThreadUpdates(
            [thread(), thread({ id: 'S2', status: 'abandoned' })],
            [
                { id: 's1', change: 'advanced', note: 'Elena finds a torn page.' },
                { id: 'S2', change: 'resolved', note: 'ignored' }
            ],
            '2.3',
            1
        );
        expect(updated[0]).toMatchObject({ status: 'advanced', last_note: 'Book 1, scene 2.3: Elena finds a torn page.' });
        expect(updated[0].touches).toEqual([{ book: 1, scene: '2.3', note: 'Elena finds a torn page.' }]);
        expect(updated[1].status).toBe('abandoned');
        const same = [thread()];
        expect(applyOpenThreadUpdates(same, [], '1.1', 1)).toBe(same);
    });

    it('accepts model-opened threads up to the limit and skips repeats', () => {
        const res = acceptThreadCandidates(
            [thread()],
            [
                { title: 'the missing ledger' },
                { title: 'The second seal', promise: 'Who holds the other seal?', kind: 'mystery' },
                { title: 'One too many' }
            ],
            { maxOpen: 2, maxPayOffs: 1 },
            1,
            '4.1'
        );
        expect(res.accepted.map((t) => t.title)).toEqual(['The second seal']);
        expect(res.accepted[0]).toMatchObject({ id: 'S2', source: 'model', kind: 'mystery', origin_book: 1 });
        expect(res.threads).toHaveLength(2);
    });
});

describe('layered series secrets', () => {
    it('lets a standalone secret reveal as before and holds a later-book layer', () => {
        expect(isRevealDueThisBook({ id: 'a' } as never, 1)).toBe(true);
        expect(isRevealDueThisBook({ id: 'a', scope: 'series', reveal_book: 2 } as never, 1)).toBe(false);
        expect(isRevealDueThisBook({ id: 'a', scope: 'series', reveal_book: 2 } as never, 2)).toBe(true);
        expect(isRevealDueThisBook({ id: 'a', scope: 'series', reveal_book: 2 } as never, undefined)).toBe(true);
        expect(isHiddenThisBook({ id: 'a', scope: 'series', reveal_book: 3 } as never, seriesStory())).toBe(true);
        expect(isHiddenThisBook({ id: 'a', scope: 'series', reveal_book: 3 } as never, { id: 'standalone' })).toBe(false);
    });

    it('turns the next hidden layer into a vault entry once', () => {
        const vault = materializeSeriesSecrets([{ id: 'book_secret', title: 'Own secret' }], plan(), 1);
        expect(vault).toHaveLength(2);
        const layer = vault[1] as Record<string, unknown>;
        expect(layer).toMatchObject({ id: 'ssec_1_L1', scope: 'series', reveal_book: 1, parent_secret_id: 'ssec_1', layer: 1 });
        expect((layer.reveal_anchor as { sequence_number: number }).sequence_number).not.toBe(HIDDEN_REVEAL_SEQUENCE);
        expect(materializeSeriesSecrets(vault, plan(), 1)).toHaveLength(2);

        const held = plan();
        held.secrets[0].layers[0].reveal_book = 2;
        const heldVault = materializeSeriesSecrets([], held, 1) as Array<Record<string, unknown>>;
        expect((heldVault[0].reveal_anchor as { sequence_number: number }).sequence_number).toBe(HIDDEN_REVEAL_SEQUENCE);
        expect(isHiddenThisBook(heldVault[0] as never, seriesStory())).toBe(true);
    });

    it('puts series entries back after the story arc rewrites the vault', () => {
        const previous = [
            { id: 'ssec_1_L1', title: 'Layer', parent_secret_id: 'ssec_1' },
            { id: 'old', title: 'Carried', carried_from_book: 1 },
            { id: 'plain', title: 'Plain book secret' }
        ];
        const kept = keepSeriesVaultEntries(previous, [{ id: 'new', title: 'New arc secret' }]);
        expect(kept.map((v) => v.id)).toEqual(['new', 'ssec_1_L1', 'old']);
        expect(keepSeriesVaultEntries(undefined, undefined)).toEqual([]);
    });

    it('carries unrevealed secrets forward and turns revealed ones into facts', () => {
        const carried = carrySecretsToSequel(
            seriesStory({
                secret_vault: [
                    { id: 'v1', title: 'Unrevealed', truth: 'Hidden truth', status: 'dormant', category: 'plot_mystery', clue_schedule: [{ sequence_number: 2 }] },
                    { id: 'v2', title: 'Out', truth: 'Known truth', status: 'revealed', category: 'plot_mystery' },
                    { id: 'v3', title: 'Herring', truth: 'False lead', status: 'dormant', category: 'red_herring' }
                ]
            })
        );
        expect(carried.vault.map((v) => v.id)).toEqual(['v1']);
        expect(carried.vault[0]).toMatchObject({ status: 'dormant', clue_schedule: [], carried_from_book: 1 });
        expect(carried.revealedFacts).toEqual([{ title: 'Out', truth: 'Known truth', known_by: [] }]);
        expect(carried.seriesSecrets).toHaveLength(1);
    });
});

describe('series plan', () => {
    it('recognises a series only by its header and leaves standalone stories untouched', () => {
        expect(isSeriesStory({ id: 'x' })).toBe(false);
        expect(isSeriesStory(null)).toBe(false);
        expect(isSeriesStory(seriesStory())).toBe(true);
        const standalone = { id: 'old', title: 'Old story', cast: [], threads: [] };
        const normalized = normalizeSeriesFields({ ...standalone });
        expect(normalized).toEqual(standalone);
        expect('series' in normalized).toBe(false);
        expect('open_threads' in normalized).toBe(false);
    });

    it('does not add series fields when an old saved story is migrated', () => {
        const migrated = migrateStoryToSequences({
            id: 'legacy_1',
            title: 'Legacy',
            acts: [{ number: 1, title: 'One' }],
            sequences: [{ number: 1, title: 'Seq' }]
        } as never) as Record<string, unknown>;
        expect(migrated.series).toBeUndefined();
        expect(migrated.open_threads).toBeUndefined();
    });

    it('repairs a damaged series header on load', () => {
        const repaired = normalizeSeriesFields({
            id: 's',
            series: { id: 'series_1', title: '', book_number: 'two', previous_books: 'nope' },
            open_threads: [{ title: 'Kept' }, 7]
        } as Record<string, unknown>) as unknown as Partial<Story>;
        expect(isSeriesStory(repaired)).toBe(true);
        expect(repaired.series?.book_number).toBeGreaterThanOrEqual(1);
        expect(Array.isArray(repaired.series?.previous_books)).toBe(true);
        expect(repaired.open_threads).toHaveLength(1);
        // A header with no id cannot be trusted: the story loads as a standalone book.
        expect(isSeriesStory(normalizeSeriesFields({ id: 's', series: { title: 'No id' } } as Record<string, unknown>) as never)).toBe(false);
    });

    it('parses the Series Architect output into a plan and threads', () => {
        const xml = `<response>
  <series_question>Can the harbour govern itself?</series_question>
  <series_thematic_argument>Trust is built by debts honestly kept.</series_thematic_argument>
  <endgame_note>The harbour stands alone.</endgame_note>
  <lead_long_arc><char_name>Elena Vance</char_name><lie>Nobody can be trusted.</lie><truth>Trust is a choice.</truth></lead_long_arc>
  <books>
    <book number="1" role="opener">
      <book_question>Will Elena expose the fraud?</book_question>
      <stakes_scope>Her post.</stakes_scope>
      <lead_name>Elena Vance</lead_name>
      <handoff_state>Elena runs the customs house.</handoff_state>
      <thread_intents><thread_intent id="S1">introduce</thread_intent></thread_intents>
    </book>
    <book number="2" role="escalation">
      <book_question>Who owns the debt?</book_question>
      <stakes_scope>The town.</stakes_scope>
      <handoff_state>Revolt.</handoff_state>
      <thread_intents><thread_intent id="S1">pay_off</thread_intent></thread_intents>
    </book>
  </books>
  <series_threads>
    <series_thread id="S1" kind="mystery"><title>The missing ledger</title><promise>Who took it?</promise><owners>Elena Vance</owners></series_thread>
  </series_threads>
</response>`;
        const res = parseSeriesPlan(xml, { bookNumber: 1, existingThreads: [], leadName: 'Elena Vance', concept: 'c' });
        expect(res.parsed).toBe(true);
        expect(res.plan.series_question).toBe('Can the harbour govern itself?');
        expect(res.plan.books.map((b) => [b.book_number, b.role, b.status])).toEqual([
            [1, 'opener', 'current'],
            [2, 'escalation', 'sketched']
        ]);
        expect(res.plan.books[1].thread_intents).toEqual({ S1: 'pay_off' });
        expect(res.plan.long_arcs[0].char_name).toBe('Elena Vance');
    });

    it('falls back to a usable plan when the output cannot be parsed', () => {
        const res = parseSeriesPlan('I am sorry, I cannot do that.', {
            bookNumber: 1,
            existingThreads: [thread()],
            leadName: 'Elena Vance',
            concept: 'A customs clerk uncovers a fraud.'
        });
        expect(res.parsed).toBe(false);
        expect(res.plan.books.some((b) => b.book_number === 1)).toBe(true);
        expect(res.threads.map((t) => t.id)).toContain('S1');
    });

    it('labels a book by its place in the series', () => {
        const b1 = seriesStory();
        const b2 = seriesStory({ id: 'story_b2', series: { ...b1.series, book_number: 2 } });
        expect(seriesBadgeLabel({ id: 'standalone' }, [b1, b2])).toBe('');
        expect(seriesBadgeLabel(b1, [b1])).toBe('Book 1');
        expect(seriesBadgeLabel(b1, [b1, b2, null, { id: 'other' }])).toBe('Book 1 of 2');
        expect(seriesBadgeLabel(b2, [b1, b2])).toBe('Book 2 of 2');
    });
});
