/**
 * @module hooks/useRecordingsFollowScenes
 * Keeps each recording at the scene it is of, whatever moved the scene: the Outline, the Board, a
 * requested change, an undo or an older version from History.
 */

import { useEffect, useRef } from 'react';
import {
    isWaitingRecording,
    recordingMoves,
    type AudioStoryLike,
    type RecordingMove,
    type SceneRecording
} from '@/domain/audio';
import { sceneAsItIs, type KnownScene, type SceneEditableStory } from '@/domain/story';
import type { AudioStore } from '@/services/storage';

type Store = Pick<AudioStore, 'getSceneAudio' | 'saveSceneAudio' | 'deleteSceneAudio'>;

/** A place far behind every scene, for one recording during a move. */
const ASIDE = 9999;

const placeOf = (key: string): [number, number] => {
    const [sequence, scene] = key.split('-').map(Number);
    return [sequence, scene];
};

/**
 * All are read before the first is written, and none is written over before it is safe in its own
 * new place, so closing the app halfway loses nothing.
 */
export async function moveRecordings(store: Store, storyId: string, moves: RecordingMove[]): Promise<void> {
    const read = await Promise.all(
        moves.map(async (move) => ({ ...move, record: await store.getSceneAudio(storyId, ...placeOf(move.from)) }))
    );
    const left = read.filter(({ record }) => record?.blob);
    const filled = new Set(left.map(({ to }) => to));
    const emptied = left.map(({ from }) => from).filter((from) => !filled.has(from));
    const save = (record: (typeof left)[number]['record'], place: string) => {
        const [seqIdx, sceneIdx] = placeOf(place);
        return store.saveSceneAudio({ ...record!, storyId, seqIdx, sceneIdx });
    };
    const isSafe = new Set<string>();
    while (left.length > 0) {
        const free = left.findIndex(({ to }) => isSafe.has(to) || !left.some(({ from }) => from === to));
        if (free < 0) {
            // They change places in a circle: a copy of one is kept aside until all are done.
            const { from, record } = left[0];
            const aside = `${placeOf(from)[0]}-${ASIDE}`;
            await save(record, aside);
            isSafe.add(from);
            emptied.push(aside);
        } else {
            const [{ to, record }] = left.splice(free, 1);
            await save(record, to);
        }
    }
    for (const place of emptied) await store.deleteSceneAudio(storyId, ...placeOf(place));
}

export interface UseRecordingsFollowScenesParams {
    story: (AudioStoryLike & { id?: string }) | null | undefined;
    recordings: Record<string, SceneRecording & { storyId?: string }>;
    store: Store | null | undefined;
    /** While something is being recorded nothing is moved. */
    isBusy: boolean;
    onMoved: (storyId: string) => unknown;
}

export function useRecordingsFollowScenes(params: UseRecordingsFollowScenesParams): void {
    const { story, recordings, store, isBusy, onMoved } = params;
    const moving = useRef(false);
    const tried = useRef('');
    /** The scene each recording is of, as it was when the scenes were last looked at. */
    const known = useRef<{ storyId?: string; scenes: Record<string, KnownScene | undefined> }>({ scenes: {} });
    const { id: storyId, prose, scenes } = story || {};
    const latest = useRef({ story, onMoved });
    latest.current = { story, onMoved };

    useEffect(() => {
        if (!storyId || !store || isBusy || moving.current) return;
        // The list of another story is still there for a moment after switching.
        if (Object.values(recordings).some((one) => one.storyId && one.storyId !== storyId)) return;
        const was = known.current.storyId === storyId ? known.current.scenes : {};
        const moves = recordingMoves(latest.current.story, recordings, was);
        const isAt = Object.fromEntries(Object.keys(recordings).map((place) => [place, place]));
        moves.forEach(({ from, to }) => (isAt[from] = to));
        known.current = {
            storyId,
            scenes: Object.fromEntries(
                Object.entries(isAt).map(([from, to]) => [
                    to,
                    isWaitingRecording(to)
                        ? was[from]
                        : sceneAsItIs(latest.current.story as SceneEditableStory, to)
                ])
            )
        };
        const plan = JSON.stringify([storyId, moves]);
        if (moves.length === 0) tried.current = '';
        // A move that did not work is not tried over and over.
        if (moves.length === 0 || plan === tried.current) return;
        tried.current = plan;
        moving.current = true;
        moveRecordings(store, storyId, moves)
            .catch((err: unknown) =>
                console.warn('[AudioStore] Recordings were not moved with their scenes:', err)
            )
            .finally(() => {
                moving.current = false;
                latest.current.onMoved(storyId);
            });
    }, [storyId, prose, scenes, recordings, store, isBusy]);
}
