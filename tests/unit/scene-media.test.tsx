import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { computeSceneProseHash, recordingMoves } from '@/domain/audio';
import {
    insertSceneAt,
    removeSceneAt,
    moveBoardScene,
    moveSceneBy,
    placeOfScene,
    sceneAsItIs,
    scenePictureKey,
    withPicturesOnScenes,
    withScenePicture
} from '@/domain/story';
import { moveRecordings, useRecordingsFollowScenes } from '@/hooks/useRecordingsFollowScenes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const scene = (title: string) => ({ title });
const story = () => ({
    id: 's1',
    sequences: [{ number: 1, title: 'One' }],
    scenes: { '0': [scene('A'), scene('B'), scene('C')] },
    beats: {},
    prose: { '0-0': { final: 'Text a.' }, '0-1': { final: 'Text b.' }, '0-2': { final: 'Text c.' } }
});

describe('the picture of a scene', () => {
    const drawn = () => withPicturesOnScenes(story(), ['0-0', '0-2', '9-9']);

    it('is found by place in an older story, and by the scene once it was handed over', () => {
        expect(scenePictureKey(story(), 0, 1)).toBe('0-1');
        expect([0, 1, 2].map((i) => scenePictureKey(drawn(), 0, i))).toEqual(['0-0', '', '0-2']);
    });

    it('goes where the scene goes', () => {
        const without = removeSceneAt(drawn(), 0, 0);
        expect([0, 1].map((i) => scenePictureKey(without, 0, i))).toEqual(['', '0-2']);
        const more = insertSceneAt(drawn(), 0, 0).story;
        expect([0, 1, 2, 3].map((i) => scenePictureKey(more, 0, i))).toEqual(['', '0-0', '', '0-2']);
    });

    it('does not stay for a scene that is planned in its place', () => {
        const again = { ...drawn(), scenes: { '0': [scene('X')] } };
        expect(scenePictureKey(again, 0, 0)).toBe('');
        expect(scenePictureKey(withScenePicture(again, 0, 0, '0-0-new'), 0, 0)).toBe('0-0-new');
    });
});

const recording = (text: string, voiceSigHash = 'v') => ({
    textHash: computeSceneProseHash(text),
    voiceSigHash
});
const recorded = () => ({
    '0-0': recording('Text a.'),
    '0-1': recording('Text b.'),
    '0-2': recording('Text c.')
});

describe('a scene that changes place', () => {
    it('takes along who speaks in it', () => {
        const cast = { ...story(), sequences: [{ number: 1 }, { number: 2 }], performance_sheets: { '0-0': 'sheet a' } };
        const sheets = (one: object) => (one as { performance_sheets: unknown }).performance_sheets;
        expect(sheets(moveSceneBy(cast as never, 0, 0, 1).story)).toEqual({ '0-1': 'sheet a' });
        expect(sheets(insertSceneAt(cast as never, 0, 0).story)).toEqual({ '0-1': 'sheet a' });
        const from = { seqIdx: 0, sceneIdx: 0 };
        const moved = moveBoardScene(cast as never, 'thread', from, { seqIdx: 1, laneId: '' });
        expect(sheets(moved.story)).toEqual({ '1-0': 'sheet a' });
    });

    it('is found by its plan, by its text when the plan was changed, and not when it is gone', () => {
        const a = sceneAsItIs(story(), '0-0');
        const later = insertSceneAt(story(), 0, 0).story;
        expect(placeOfScene(later, a)).toBe('0-1');
        const replanned = { ...later, scenes: { '0': later.scenes!['0'].map((one) => ({ ...one, title: 'New' })) } };
        expect(placeOfScene(replanned as never, a)).toBe('0-1');
        expect(placeOfScene(removeSceneAt(story(), 0, 0), a)).toBeNull();
    });
});

describe('recordings', () => {
    it('stay when each is at its scene', () => {
        expect(recordingMoves(story(), recorded())).toEqual([]);
        expect(recordingMoves(story(), { '0-0': recording('An older text.') })).toEqual([]);
        expect(recordingMoves(null, recorded())).toEqual([]);
    });

    it('move up behind a deleted scene, whose own waits until it is back', () => {
        const without = removeSceneAt(story(), 0, 0);
        const moves = recordingMoves(without, recorded());
        expect(moves).toEqual([
            { from: '0-1', to: '0-0' },
            { from: '0-2', to: '0-1' },
            { from: '0-0', to: '0-1000' }
        ]);
        const before = recorded() as Record<string, ReturnType<typeof recording>>;
        const after = Object.fromEntries(moves.map(({ from, to }) => [to, before[from]]));
        expect(recordingMoves(without, after)).toEqual([]);
        expect(recordingMoves(story(), after)).toHaveLength(3);
    });

    it('never pass for the scene that moved up, and are known by their scene when its text is newer', () => {
        const known = Object.fromEntries(['0-0', '0-1', '0-2'].map((at) => [at, sceneAsItIs(story(), at)]));
        const without = removeSceneAt(story(), 0, 0);
        expect(recordingMoves(without, { '0-0': recording('Text a.') }, known)).toEqual([
            { from: '0-0', to: '0-1000' }
        ]);
        expect(recordingMoves(without, { '0-2': recording('An older c.') }, known)).toEqual([
            { from: '0-2', to: '0-1' }
        ]);
        const edited = { ...story(), prose: { ...story().prose, '0-0': { final: 'Text a, written again.' } } };
        expect(recordingMoves(edited, { '0-0': recording('Text a.') }, known)).toEqual([]);
        expect(recordingMoves(story(), { '0-1000': recording('An older a.') }, { '0-1000': known['0-0'] })).toEqual([
            { from: '0-1000', to: '0-0' }
        ]);
    });

    const store = () => {
        const kept = new Map(['0:0', '0:1', '0:2'].map((at, i) => [at, { blob: 'abc'[i], textHash: at }]));
        return {
            kept,
            getSceneAudio: vi.fn(async (_id: string, q: number, s: number) => kept.get(`${q}:${s}`) || null),
            saveSceneAudio: vi.fn(
                async (one: { seqIdx: number; sceneIdx: number; blob: string; textHash: string }) => {
                    kept.set(`${one.seqIdx}:${one.sceneIdx}`, { blob: one.blob, textHash: one.textHash });
                }
            ),
            deleteSceneAudio: vi.fn(
                async (_id: string, q: number, s: number) => void kept.delete(`${q}:${s}`)
            )
        };
    };

    it('change places without one being lost', async () => {
        const one = store();
        await moveRecordings(one as never, 's1', [
            { from: '0-0', to: '0-1' },
            { from: '0-1', to: '0-0' }
        ]);
        expect([...one.kept.values()].map(({ blob }) => blob)).toEqual(['b', 'a', 'c']);
        expect(one.kept.size).toBe(3);
        await moveRecordings(one as never, 's1', [{ from: '0-2', to: '1-0' }]);
        expect(one.kept.has('0:2')).toBe(false);
        expect(one.kept.get('1:0')?.blob).toBe('c');
    });

    it('are moved when the scenes have moved, and never while one is being made', async () => {
        const one = store();
        const onMoved = vi.fn();
        const root = createRoot(document.createElement('div'));
        function Probe(props: { isBusy: boolean }) {
            useRecordingsFollowScenes({
                story: removeSceneAt(story(), 0, 0) as never,
                recordings: recorded(),
                store: one as never,
                isBusy: props.isBusy,
                onMoved
            });
            return null;
        }
        await act(async () => root.render(<Probe isBusy />));
        expect(one.saveSceneAudio).not.toHaveBeenCalled();
        await act(async () => root.render(<Probe isBusy={false} />));
        await vi.waitFor(() => expect(onMoved).toHaveBeenCalledWith('s1'));
        expect(one.kept.get('0:0')?.blob).toBe('b');
        // The list was not read again here: the same move is not made twice.
        await act(async () => root.render(<Probe isBusy={false} />));
        expect(one.saveSceneAudio).toHaveBeenCalledTimes(3);
        expect(one.kept.get('0:1000')?.blob).toBe('a');
        act(() => root.unmount());
    });
});
