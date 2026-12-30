import { describe, expect, it } from 'vitest';
import {
    BOARD_NO_LANE,
    buildStoryBoard,
    editableStoryForm,
    lockFormSequence,
    pinFormBeat
} from '@/domain/story';
import { bankStoryForm } from '@/config/storyFormBank';

const story = {
    threads: [
        { id: 'T1', name: 'The Night Ledger' },
        { id: 'T2', name: 'Imre and Dace' }
    ],
    acts: [{ number: 1, title: 'The Honest Clerk' }],
    sequences: [{ title: 'Counting House' }, { title: '' }],
    scenes: {
        '0': [
            {
                title: 'Ink',
                pov_character: 'Imre',
                active_thread_ids: ['T1', 'T2'],
                scene_events: 'x'
            },
            { title: 'Tide', pov_character: 'Dace', active_thread_ids: ['T2'] }
        ],
        '1': [
            { title: '', active_thread_ids: [] },
            { title: 'Stray', active_thread_ids: ['T9'] }
        ]
    },
    prose: { '0-0': { final: 'It rained.' }, '0-1': '' }
};

describe('buildStoryBoard', () => {
    it('gives a column to every sequence of the form, under its acts', () => {
        const board = buildStoryBoard(story, 'thread');
        expect(board.columns).toHaveLength(8);
        expect(board.acts.map((act) => act.span)).toEqual([2, 4, 2]);
        expect(board.acts[0].title).toBe('The Honest Clerk');
        expect(board.columns[0].title).toBe('Counting House');
        expect(board.columns[1].title).not.toBe('');
    });

    it('follows a form from the bank', () => {
        const form = bankStoryForm('kishotenketsu');
        const board = buildStoryBoard({ form }, 'thread');
        expect(board.columns).toHaveLength(4);
        expect(board.acts).toHaveLength(4);
        expect(board.cards).toEqual([]);
        expect(board.lanes).toEqual([{ id: '', name: '', tone: -1 }]);
    });

    it('lays scenes in the lane of their first thread', () => {
        const board = buildStoryBoard(story, 'thread');
        expect(board.lanes.map((lane) => lane.name)).toEqual([
            'The Night Ledger',
            'Imre and Dace',
            'T9',
            BOARD_NO_LANE.thread
        ]);
        expect(board.cards.map((card) => [card.number, card.laneId])).toEqual([
            ['1.1', 'T1'],
            ['1.2', 'T2'],
            ['2.1', ''],
            ['2.2', 'T9']
        ]);
    });

    it('lays scenes by point of view', () => {
        const board = buildStoryBoard(story, 'pov');
        expect(board.lanes.map((lane) => lane.name)).toEqual(['Imre', 'Dace', BOARD_NO_LANE.pov]);
    });

    it('tells written, outlined and title-only scenes apart', () => {
        const board = buildStoryBoard(story, 'thread');
        expect(board.cards.map((card) => card.state)).toEqual([
            'written',
            'titled',
            'titled',
            'titled'
        ]);
        expect(buildStoryBoard({ ...story, prose: {} }, 'thread').cards[0].state).toBe('outlined');
        expect(board.cards[2].title).toBe('Scene 2.1');
    });

    it('survives a story with nothing in it', () => {
        expect(buildStoryBoard(null, 'thread').columns).toHaveLength(8);
    });

    it('marks the sequences the author fixed or locked', () => {
        const form = lockFormSequence(pinFormBeat(editableStoryForm({}), 2, 'The seal sinks.'), 3, true);
        const columns = buildStoryBoard({ form }, 'thread').columns;
        expect(columns.map((col) => [col.pinned, col.locked]).slice(0, 3)).toEqual([
            [false, false],
            [true, false],
            [false, true]
        ]);
    });

    describe('placeholders', () => {
        const planned = {
            threads: [
                { id: 'T1', name: 'The Night Ledger' },
                { id: 'T2', name: 'Imre and Dace' }
            ],
            sequences: [
                {
                    title: 'Counting House',
                    dramatic_question: 'Who altered the ledger?',
                    threads_advanced: ['T1', 'T2'],
                    thread_storylines: [
                        { thread_id: 'T1', storyline_advancement: 'A page goes missing.' },
                        { thread_id: 'T2', storyline_advancement: 'They share a lamp.' },
                        { thread_id: 'T2', storyline_advancement: 'Said twice.' },
                        { thread_id: 'T1', storyline_advancement: '' }
                    ]
                },
                {
                    title: 'Low Tide',
                    tactical_question: 'Can Imre hide it?',
                    threads_advanced: ['T2']
                },
                { title: 'Held', dramatic_question: 'Unused' }
            ],
            scenes: { '2': [{ title: 'Ink', active_thread_ids: ['T1'] }] }
        };

        it('gives each thread its part of a sequence that has no scenes', () => {
            const { placeholders, lanes } = buildStoryBoard(planned, 'thread');
            expect(placeholders.filter((p) => p.seqIdx === 0)).toEqual([
                { seqIdx: 0, laneId: 'T1', text: 'A page goes missing.' },
                { seqIdx: 0, laneId: 'T2', text: 'They share a lamp.' }
            ]);
            // No storylines: the sequence's question, in the top row under its header.
            expect(placeholders.filter((p) => p.seqIdx === 1)).toEqual([
                { seqIdx: 1, laneId: 'T1', text: 'Can Imre hide it?' }
            ]);
            // The beats of the form past the plan go in the top row too: no row is made for them.
            expect(lanes.map((lane) => lane.id)).toEqual(['T1', 'T2']);
            expect(placeholders.filter((p) => p.seqIdx > 2).every((p) => p.laneId === 'T1')).toBe(
                true
            );
        });

        it('stays beside scenes started by hand, and gives way once the sequence is planned', () => {
            const { placeholders } = buildStoryBoard(planned, 'thread');
            expect(placeholders.filter((p) => p.seqIdx === 2)).toEqual([
                { seqIdx: 2, laneId: 'T1', text: 'Unused' }
            ]);
            const planOf2 = (more: object) =>
                buildStoryBoard({ ...planned, ...more }, 'thread').placeholders.some(
                    (p) => p.seqIdx === 2
                );
            const enough = { length_control: { sequences: { '2': { idealScenes: 1 } } } };
            // As many scenes as it needs, but still only a title.
            expect(planOf2(enough)).toBe(true);
            const outlined = {
                '2': [{ title: 'Ink', active_thread_ids: ['T1'], scene_events: 'Ink runs.' }]
            };
            expect(planOf2({ scenes: outlined })).toBe(true);
            expect(planOf2({ ...enough, scenes: outlined })).toBe(false);
            expect(planOf2({ prose: { '2-0': { final: 'Ink ran.' } } })).toBe(false);
        });

        it('shows the question in the unnamed lane by point of view', () => {
            const { placeholders } = buildStoryBoard(planned, 'pov');
            expect(placeholders.slice(0, 2)).toEqual([
                { seqIdx: 0, laneId: '', text: 'Who altered the ledger?' },
                { seqIdx: 1, laneId: '', text: 'Can Imre hide it?' }
            ]);
        });

        it('falls back to the beat of the form, and to what the author fixed there', () => {
            const bare = buildStoryBoard({}, 'thread');
            expect(bare.placeholders).toHaveLength(8);
            expect(bare.placeholders[0]).toEqual({
                seqIdx: 0,
                laneId: '',
                text: editableStoryForm({}).acts[0].sequences[0].summary
            });
            const pinned = buildStoryBoard(
                { form: pinFormBeat(editableStoryForm({}), 1, 'The bank burns.') },
                'thread'
            );
            expect(pinned.placeholders[0].text).toBe('The bank burns.');
        });
    });
});
