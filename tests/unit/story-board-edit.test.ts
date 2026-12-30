import { describe, expect, it } from 'vitest';
import { addBoardScene, moveBoardScene, SCENE_MOVED_REASON, sceneInLane } from '@/domain/story';

const story = () => ({
    sequences: [{ number: 1 }, { number: 2 }],
    cast: [],
    scenes: {
        '0': [
            {
                id: '1.1',
                number: '1.1',
                title: 'Ink',
                pov_character: 'Imre',
                active_thread_ids: ['T1', 'T2']
            },
            {
                id: '1.2',
                number: '1.2',
                title: 'Tide',
                pov_character: 'Dace',
                active_thread_ids: ['T2']
            }
        ],
        '1': [
            {
                id: '2.1',
                number: '2.1',
                title: 'Seal',
                pov_character: 'Imre',
                active_thread_ids: []
            }
        ]
    },
    beats: { '0-0': [{ text: 'a beat' }], '0-1': [{ text: 'tide beat' }] },
    prose: { '0-0': { final: 'It rained.' }, '0-1': { final: 'The tide.' } }
});
const titles = (s: { scenes: Record<string, Array<{ title?: string }>> }, seq: string) =>
    s.scenes[seq].map((scene) => scene.title);

describe('sceneInLane', () => {
    const scene = story().scenes['0'][0] as never;
    it('puts the lane first among the threads', () => {
        expect(sceneInLane(scene, 'thread', 'T2')).toMatchObject({
            active_thread_ids: ['T2', 'T1']
        });
        expect(sceneInLane(scene, 'thread', 'T3')).toMatchObject({
            active_thread_ids: ['T3', 'T1', 'T2']
        });
        expect(sceneInLane(scene, 'thread', 'T1')).toBe(scene);
    });
    it('drops the placing thread in the lane with none', () => {
        expect(sceneInLane(scene, 'thread', '')).toMatchObject({ active_thread_ids: ['T2'] });
    });
    it('changes the narrator, and keeps it in the lane with none', () => {
        expect(sceneInLane(scene, 'pov', 'Dace')).toMatchObject({ pov_character: 'Dace' });
        expect(sceneInLane(scene, 'pov', '')).toBe(scene);
    });
});

describe('moveBoardScene', () => {
    it('changes only the lane inside a sequence', () => {
        const result = moveBoardScene(
            story(),
            'thread',
            { seqIdx: 0, sceneIdx: 0 },
            { seqIdx: 0, laneId: 'T2' }
        );
        expect(result.changed).toBe(true);
        expect(result.at).toEqual({ seqIdx: 0, sceneIdx: 0 });
        expect(titles(result.story, '0')).toEqual(['Ink', 'Tide']);
        expect(result.story.prose['0-0']).toEqual({ final: 'It rained.' });
    });

    it('carries beats and prose to the end of another sequence and renumbers both', () => {
        const result = moveBoardScene(
            story(),
            'thread',
            { seqIdx: 0, sceneIdx: 0 },
            { seqIdx: 1, laneId: 'T1' }
        );
        expect(result.at).toEqual({ seqIdx: 1, sceneIdx: 1 });
        expect(titles(result.story, '0')).toEqual(['Tide']);
        expect(titles(result.story, '1')).toEqual(['Seal', 'Ink']);
        expect(result.story.scenes['0'][0].number).toBe('1.1');
        expect(result.story.scenes['1'][1].number).toBe('2.2');
        expect(result.story.prose).toEqual({
            '0-0': { final: 'The tide.' },
            // Its text was written for another place, so the Writer offers to patch it.
            '1-1': {
                final: 'It rained.',
                stale: { reason: SCENE_MOVED_REASON, changedFields: [], at: expect.any(Number), moved_from: expect.any(String) }
            }
        });
        expect(result.story.beats).toEqual({
            '0-0': [{ text: 'tide beat' }],
            '1-1': [{ text: 'a beat' }]
        });
    });

    it('does nothing for the cell the scene is already in, or a scene that is not there', () => {
        const s = story();
        expect(
            moveBoardScene(s, 'thread', { seqIdx: 0, sceneIdx: 0 }, { seqIdx: 0, laneId: 'T1' })
                .story
        ).toBe(s);
        expect(
            moveBoardScene(s, 'thread', { seqIdx: 4, sceneIdx: 0 }, { seqIdx: 0, laneId: 'T1' })
                .changed
        ).toBe(false);
    });
});

describe('addBoardScene', () => {
    it('starts a scene at the end of the sequence, in the lane', () => {
        const result = addBoardScene(story(), 'thread', { seqIdx: 1, laneId: 'T2' });
        expect(result.at).toEqual({ seqIdx: 1, sceneIdx: 1 });
        expect(result.story.scenes['1'][1]).toMatchObject({
            number: '2.2',
            active_thread_ids: ['T2']
        });
    });
    it('gives it the narrator of a point-of-view lane', () => {
        const result = addBoardScene(story(), 'pov', { seqIdx: 0, laneId: 'Dace' });
        expect(result.story.scenes['0'][2]).toMatchObject({ pov_character: 'Dace' });
    });
});
