import { createSeriesOpener } from '@/domain/series';
import type { OpenThread, SeriesPlan, Story } from '@/types';

function thread(over: Partial<OpenThread> = {}): OpenThread {
    return {
        id: 'S1',
        title: 'The missing ledger',
        description: 'Who took the harbour ledger?',
        promise: 'We will learn who took the ledger.',
        status: 'open',
        origin_book: 1,
        owners: ['Elena Vance'],
        touches: [],
        ...over
    };
}

function plan(over: Partial<SeriesPlan> = {}): SeriesPlan {
    return {
        series_question: 'Can the harbour govern itself?',
        series_thematic_argument: 'Trust is built by debts honestly kept.',
        long_arcs: [{ char_name: 'Elena Vance', lie: 'Nobody can be trusted.', truth: 'Trust is a choice.' }],
        endgame_note: 'The harbour stands alone.',
        books: [
            {
                book_number: 1,
                role: 'opener',
                book_question: 'Will Elena expose the customs fraud?',
                stakes_scope: 'Her post and her brother.',
                lead_name: 'Elena Vance',
                handoff_state: 'Elena runs the customs house; the ledger is still missing.',
                thread_intents: { S1: 'advance', S2: 'pay_off' },
                status: 'current'
            },
            {
                book_number: 2,
                role: 'escalation',
                book_question: 'Who owns the harbour debt?',
                stakes_scope: 'The whole town.',
                handoff_state: 'The town is in open revolt.',
                thread_intents: { S1: 'pay_off' },
                status: 'sketched'
            }
        ],
        secrets: [
            {
                id: 'ssec_1',
                title: "The Harbourmaster's Bargain",
                cover_story: 'He died in the storm.',
                known_by_characters: ['Marcus Hale'],
                concealed_from_characters: ['Elena Vance'],
                reader_status: 'blind',
                layers: [
                    { layer: 1, truth: 'The harbourmaster is alive.', reveal_book: 1, revealed_to: ['Elena Vance'], status: 'hidden' },
                    { layer: 2, truth: 'He sold the harbour to the Crown.', reveal_book: 2, revealed_to: [], status: 'hidden' }
                ],
                seeded_clues: []
            }
        ],
        revisions: [],
        ...over
    };
}

function seriesStory(over: Record<string, unknown> = {}): Partial<Story> {
    const base = {
        id: 'story_b1',
        title: 'Tide Ledger',
        concept: 'A customs clerk uncovers a fraud.',
        target_word_count: 80000,
        cast: [
            { id: 'C1', name: 'Elena Vance', role: 'Protagonist', corner_role: 'Protagonist', vocal_cadence: 'Clipped.', details: { deep_profile: 'INTERVIEW TEXT' } },
            { id: 'C2', name: 'Marcus Hale', role: 'Antagonist', corner_role: 'Antagonist', vocal_cadence: 'Slow drawl.' }
        ],
        threads: [
            { id: 'T1', name: 'A-Story', description: 'The fraud.' },
            { id: 'T2', name: 'B-Story', description: 'The brother.' }
        ],
        sequences: Array.from({ length: 8 }, (_, i) => ({ number: i + 1 })),
        open_threads: [
            thread({ intent: 'advance', planned_sequences: [3, 6] }),
            thread({ id: 'S2', title: 'The brother', promise: 'Will they reconcile?', intent: 'pay_off', planned_sequences: [2, 5, 7] })
        ],
        secret_vault: [],
        series: { ...createSeriesOpener('The Harbour Books', 'Tide Ledger', 1), plan: plan() },
        ...over
    };
    return base as unknown as Partial<Story>;
}

export { thread, plan, seriesStory };
