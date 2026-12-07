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
});
