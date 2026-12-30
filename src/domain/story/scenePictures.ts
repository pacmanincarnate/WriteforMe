/**
 * @module domain/story/scenePictures
 * Which stored picture belongs to a scene. The scene itself says so (`illustration`), so a picture
 * goes where its scene goes, leaves with it, and is back when History brings the scene back.
 */

import type { SceneBlueprint } from '@/types';

interface PicturedStory {
    scenes?: unknown;
    /** False or absent in a story whose pictures are still kept by the place of their scene. */
    has_scene_pictures?: unknown;
}

type Scenes = Record<string, SceneBlueprint[] | undefined>;

const sceneAt = (story: PicturedStory | null | undefined, sequence: number, scene: number) =>
    (story?.scenes as Scenes | undefined)?.[String(sequence)]?.[scene];

/** The end of the name a scene's picture is stored under, or '' when it has none. */
export function scenePictureKey(
    story: PicturedStory | null | undefined,
    sequence: number,
    scene: number
): string {
    const own = sceneAt(story, sequence, scene)?.illustration;
    if (typeof own === 'string' && own) return own;
    return story?.has_scene_pictures ? '' : `${sequence}-${scene}`;
}

/** Gives a scene its picture; with '' it has none any more. */
export function withScenePicture<S extends PicturedStory>(
    story: S,
    sequence: number,
    scene: number,
    key: string
): S {
    if (!sceneAt(story, sequence, scene)) return story;
    const scenes = story.scenes as Scenes;
    const list = (scenes[String(sequence)] || []).map((one, i) =>
        i === scene ? { ...one, illustration: key || undefined } : one
    );
    return { ...story, scenes: { ...scenes, [String(sequence)]: list } };
}

/** Hands the pictures that are kept by place (`2-0`) to the scenes that are there now. */
export function withPicturesOnScenes<S extends PicturedStory>(story: S, stored: string[]): S {
    const placed = stored.filter((key) => /^\d+-\d+$/.test(key));
    return placed.reduce<S>(
        (next, key) => {
            const [sequence, scene] = key.split('-').map(Number);
            return sceneAt(next, sequence, scene)?.illustration
                ? next
                : withScenePicture(next, sequence, scene, key);
        },
        { ...story, has_scene_pictures: true }
    );
}
