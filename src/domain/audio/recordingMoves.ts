/**
 * @module domain/audio/recordingMoves
 * Recordings are stored by the place of their scene. When scenes are added, moved, deleted or
 * brought back, each recording goes to where its scene is now.
 */

import { placeOfScene, type KnownScene, type SceneEditableStory } from '@/domain/story';
import { sceneAudioText } from './performanceSheet';
import { computeSceneProseHash } from './sequenceAudioPlan';
import type { SceneRecording } from './sceneRecordings';
import type { AudioStoryLike } from './voiceProfileTypes';

export interface RecordingMove {
    from: string;
    to: string;
}

/** Recordings of scenes that are gone wait from here on, where no scene ever stands. */
const WAITING_FROM = 1000;
export const isWaitingRecording = (place: string): boolean => Number(place.split('-')[1]) >= WAITING_FROM;

/**
 * Where recordings have to go. A recording is known by the text it was made from, and one whose
 * scene was written again since by the scene it was at (`scenes`, by place). No recording is lost:
 * one without a scene waits, and goes back when an undo or History brings the scene back.
 */
export function recordingMoves(
    story: AudioStoryLike | null | undefined,
    recordings: Record<string, SceneRecording>,
    scenes: Record<string, KnownScene | undefined> = {}
): RecordingMove[] {
    const places = Object.keys(recordings);
    if (!story || places.length === 0) return [];
    const wanted = new Map<string, string>();
    Object.keys(story.prose || {}).forEach((place) => {
        const [sequence, scene] = place.split('-').map(Number);
        const text = sceneAudioText(story, sequence, scene).trim();
        if (text) wanted.set(place, computeSceneProseHash(text));
    });

    const goesTo = new Map<string, string>();
    const taken = new Set<string>();
    const settle = (from: string, to: string): void => {
        goesTo.set(from, to);
        taken.add(to);
    };
    places.forEach((place) => {
        const { textHash } = recordings[place];
        if (textHash && textHash === wanted.get(place)) settle(place, place);
    });
    wanted.forEach((hash, to) => {
        if (taken.has(to)) return;
        const from = places.find((place) => !goesTo.has(place) && recordings[place].textHash === hash);
        if (from) settle(from, to);
    });

    const old = places.filter((place) => !goesTo.has(place));
    old.forEach((from) => {
        const scene = scenes[from];
        const to = scene ? placeOfScene(story as SceneEditableStory, scene) : from;
        if (to && !taken.has(to)) settle(from, to);
        else if (isWaitingRecording(from)) settle(from, from);
    });
    old.filter((from) => !goesTo.has(from)).forEach((from) => {
        const sequence = from.split('-')[0];
        let at = WAITING_FROM;
        while (taken.has(`${sequence}-${at}`) || recordings[`${sequence}-${at}`]) at += 1;
        settle(from, `${sequence}-${at}`);
    });
    return [...goesTo].filter(([from, to]) => from !== to).map(([from, to]) => ({ from, to }));
}
