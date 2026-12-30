/**
 * @module domain/story/sceneStates
 * Who takes part in a scene, however the story notes it, and how each of them is.
 */

import { buildSceneCharacterStates, type StateCastLike } from '@/domain/continuity/characterStates';
import type { SceneBlueprint } from '@/types';
import { getSceneActiveCast, type ActiveCastMember } from './directiveCastResolver';

type SceneRecord = SceneBlueprint & Record<string, unknown>;

interface SceneBeat {
    character?: unknown;
    target_character?: unknown;
    characters_involved?: unknown;
}

export interface PersonInScene {
    name: string;
    state: Record<string, unknown>;
}

/** The names in a list, in objects, or in one line. */
function namesIn(stored: unknown): string[] {
    if (typeof stored === 'string') {
        return stored
            .split(/[,;\n]+/)
            .map((name) => name.trim().replace(/^-\s*/, ''))
            .filter(Boolean);
    }
    if (!Array.isArray(stored)) return [];
    return stored
        .map((item: unknown) => {
            const { name, character } = (item || {}) as { name?: unknown; character?: unknown };
            return typeof item === 'string' ? item.trim() : String(name || character || '');
        })
        .filter(Boolean);
}

export function peopleInScene(
    story: { cast?: unknown; character_states?: unknown },
    scene: SceneRecord,
    beats: SceneBeat[] = []
): PersonInScene[] {
    const cast = (Array.isArray(story.cast) ? story.cast : []) as Array<ActiveCastMember & StateCastLike>;
    const named = [
        ...namesIn(scene.characters_present),
        ...namesIn(scene.cast_ids),
        ...namesIn([scene.pov_character]),
        ...getSceneActiveCast(scene, cast).map((person) => person.name || ''),
        ...beats.flatMap((beat) => [
            ...namesIn([beat.character, beat.target_character]),
            ...namesIn(beat.characters_involved)
        ])
    ].filter(Boolean);
    const states = (story.character_states || {}) as Record<string, Record<string, unknown>>;
    return buildSceneCharacterStates(named, states, cast, scene.setting);
}
