/**
 * @module domain/story/nextStep
 * What the author would do next in this story: the outline's main button, and the scene that Scene
 * Studio opens on when none was picked.
 */

import { proseEntryText } from './sceneEditing';
import { storyActCount, storySequenceCount } from './form';

interface StoryParts {
    acts?: unknown[];
    cast?: unknown[];
    sequences?: Array<{ number?: unknown }>;
    scenes?: Record<string, Array<{ number?: unknown }>>;
    prose?: Record<string, unknown>;
    status_quo?: unknown;
}

export interface ScenePlace {
    sequence: number;
    scene: number;
}

export type OutlineStep =
    | { kind: 'overview' | 'acts' | 'sequences' | 'done' }
    | { kind: 'scenes'; sequence: number }
    | ({ kind: 'scene' } & ScenePlace);

const scenesIn = (story: StoryParts, sequence: number) => story.scenes?.[String(sequence)] || [];

export const sceneAt = (story: StoryParts, sequence: number | null, scene: number | null) =>
    sequence === null || scene === null ? undefined : scenesIn(story, sequence)[scene];

export const isSceneWritten = (story: StoryParts, { sequence, scene }: ScenePlace): boolean =>
    proseEntryText(story.prose?.[`${sequence}-${scene}`]).trim() !== '';

/** "2.3", as the scene is called everywhere else. */
export function sceneNumber(story: StoryParts, { sequence, scene }: ScenePlace): string {
    const number = sceneAt(story, sequence, scene)?.number;
    return String(number || `${story.sequences?.[sequence]?.number || sequence + 1}.${scene + 1}`);
}

function scenePlaces(story: StoryParts): ScenePlace[] {
    return (story.sequences || []).flatMap((_, sequence) =>
        scenesIn(story, sequence).map((_scene, scene) => ({ sequence, scene }))
    );
}

/** The first scene without text, or the last scene of a finished book; null while there are none. */
export function sceneToOpen(story: StoryParts): ScenePlace | null {
    const places = scenePlaces(story);
    return places.find((place) => !isSceneWritten(story, place)) ?? places.at(-1) ?? null;
}

export function nextOutlineStep(story: StoryParts): OutlineStep {
    const sequences = story.sequences || [];
    const acts = story.acts || [];
    if (sequences.length === 0 && acts.length < storyActCount(story)) {
        return { kind: story.status_quo || story.cast?.length || acts.length ? 'acts' : 'overview' };
    }
    if (sequences.length < storySequenceCount(story)) return { kind: 'sequences' };
    for (let sequence = 0; sequence < sequences.length; sequence++) {
        const scenes = scenesIn(story, sequence);
        if (scenes.length === 0) return { kind: 'scenes', sequence };
        const scene = scenes.findIndex((_, i) => !isSceneWritten(story, { sequence, scene: i }));
        if (scene >= 0) return { kind: 'scene', sequence, scene };
    }
    return { kind: 'done' };
}
