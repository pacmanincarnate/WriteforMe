/**
 * @module domain/story/sceneMoves
 * Scenes that change place: finding one again, marking its text as written for elsewhere, and
 * taking a move back.
 */

import type { SceneEditableStory } from './editableStory';
import { BLUEPRINT_EDITED_REASON, proseEntryText, type ProseStaleInfo } from './sceneEditing';

export const SCENE_MOVED_REASON = 'Moved since it was written';

/** A scene without the parts that only say where it stands. */
function sceneContent(scene: unknown): string {
    const content = { ...(scene as Record<string, unknown> | null) };
    delete content.id;
    delete content.number;
    delete content.illustration;
    return JSON.stringify(content);
}

/**
 * Where a scene stands now in its sequence. Autopilot can put new scenes before the one being
 * edited, so an editor that saves late looks its scene up first. Answers `sceneIdx` when no other
 * place holds it.
 */
export function locateScene(
    story: SceneEditableStory,
    seqIdx: number,
    sceneIdx: number,
    scene: unknown
): number {
    const scenes = story.scenes?.[`${seqIdx}`] || [];
    if (!scene || scenes[sceneIdx] === scene) return sceneIdx;
    const wanted = sceneContent(scene);
    if (sceneContent(scenes[sceneIdx]) === wanted) return sceneIdx;
    const found = scenes.findIndex((candidate) => sceneContent(candidate) === wanted);
    return found >= 0 ? found : sceneIdx;
}

/** A scene as it was at some moment: its plan, and its text when it had one. */
export interface KnownScene {
    scene: unknown;
    text: string;
    /** Where it stood ("2-0"). */
    place: string;
}

export function sceneAsItIs(story: SceneEditableStory | null | undefined, place: string): KnownScene {
    const [sequence, at] = place.split('-').map(Number);
    return { scene: story?.scenes?.[sequence]?.[at], text: proseEntryText(story?.prose?.[place]), place };
}

/**
 * Where a scene is now, in any sequence, or null when it is gone. It is known by its plan, and by
 * its text when the plan was changed.
 */
export function placeOfScene(story: SceneEditableStory, known: KnownScene): string | null {
    if (!known.scene) return null;
    const scenes = story.scenes || {};
    const now = sceneAsItIs(story, known.place).scene;
    if (now === known.scene) return known.place;
    const places = Object.keys(scenes).flatMap((sequence) => scenes[sequence].map((_, i) => `${sequence}-${i}`));
    places.sort((a, b) => Number(b === known.place) - Number(a === known.place));
    const wanted = sceneContent(known.scene);
    const samePlan = places.find((place) => sceneContent(sceneAsItIs(story, place).scene) === wanted);
    if (samePlan || !known.text) return samePlan ?? null;
    return places.find((place) => sceneAsItIs(story, place).text === known.text) ?? null;
}

/**
 * Says of a scene that was just moved that its text was written for another place. A scene that is
 * back where it was written loses the mark; plan edits it was marked for stay.
 */
export function markProseMoved<S extends { prose?: Record<string, unknown> }>(
    story: S,
    fromKey: string,
    toKey: string
): S {
    const entry = story.prose?.[toKey];
    if (!proseEntryText(entry)) return story;
    const { stale: marked, ...kept } = (
        typeof entry === 'object' ? entry : { final: String(entry) }
    ) as Record<string, unknown> & { stale?: Partial<ProseStaleInfo> };
    const changedFields = marked?.changedFields ?? [];
    const origin = marked?.moved_from ?? fromKey;
    const isMoved = origin !== toKey;
    const next: Record<string, unknown> = kept;
    if (isMoved || changedFields.length > 0) {
        next.stale = {
            reason: changedFields.length > 0 ? BLUEPRINT_EDITED_REASON : SCENE_MOVED_REASON,
            changedFields,
            at: Date.now(),
            ...(isMoved ? { moved_from: origin } : {})
        } satisfies ProseStaleInfo;
    }
    return { ...story, prose: { ...story.prose, [toKey]: next } };
}

/** What holds something for each scene by its place, so it changes when a scene moves or goes. */
const BY_PLACE = ['scenes', 'beats', 'prose', 'performance_sheets', 'memory', 'epistemic_graph'] as const;

/**
 * Puts the scenes back as they were `before` one was moved or deleted. Null when any of them was
 * changed `after` it, or another story is open: going back would take that work away too.
 */
export function undoSceneMove<T extends SceneEditableStory & { id?: string }>(story: T, before: T, after: T): T | null {
    const [now, then, was] = [story, after, before] as Array<Record<string, unknown>>;
    const changed = BY_PLACE.filter((key) => then[key] !== was[key]);
    const isUntouched =
        story.id === after.id &&
        story.scenes === after.scenes &&
        story.beats === after.beats &&
        story.prose === after.prose &&
        changed.every((key) => now[key] === then[key]);
    return isUntouched ? { ...story, ...Object.fromEntries(changed.map((key) => [key, was[key]])) } : null;
}
