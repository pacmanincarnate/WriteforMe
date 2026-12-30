/**
 * @module domain/story/boardEdit
 * Changes made on the Story Board: put a scene in another cell, or start a scene in a cell.
 * A cell is a sequence and a lane, so a move can change the scene's sequence, its plot thread
 * or narrator, or both. Pure; beats and prose travel with the scene. See `docs/STORY_BOARD.md`.
 */
import type { SceneBlueprint } from '@/types';
import type { BoardLaneMode } from './board';
import { insertSceneAt, removeSceneAt } from './sceneEditing';
import { markProseMoved } from './sceneMoves';
import type { SceneEditableStory } from './editableStory';

export interface BoardCell {
    seqIdx: number;
    /** A thread id or a character name; '' is the lane with neither. */
    laneId: string;
}

export interface BoardSceneRef {
    seqIdx: number;
    sceneIdx: number;
}

export interface BoardEditResult<T> {
    story: T;
    changed: boolean;
    /** Where the scene is now. */
    at: BoardSceneRef;
    title: string;
}

/** The scene as it reads once it sits in `laneId`: first thread, or narrator. */
export function sceneInLane(
    scene: SceneBlueprint,
    mode: BoardLaneMode,
    laneId: string
): SceneBlueprint {
    const rec = scene as Record<string, unknown>;
    if (mode === 'pov') {
        // A scene always has a narrator: the lane with none leaves the one it has.
        return laneId && rec.pov_character !== laneId
            ? ({ ...scene, pov_character: laneId, user_edited: true } as SceneBlueprint)
            : scene;
    }
    const threads = (Array.isArray(rec.active_thread_ids) ? rec.active_thread_ids : []).map(String);
    if ((threads[0] || '') === laneId) return scene;
    const rest = threads.filter((id) => id !== laneId);
    return {
        ...scene,
        // Dropped on the lane with no thread, the scene lets go of the one that placed it.
        active_thread_ids: laneId ? [laneId, ...rest] : rest.slice(1),
        user_edited: true
    } as SceneBlueprint;
}

const sceneAt = (story: SceneEditableStory, ref: BoardSceneRef): SceneBlueprint | undefined =>
    story.scenes?.[String(ref.seqIdx)]?.[ref.sceneIdx];

function withScene<T extends SceneEditableStory>(
    story: T,
    ref: BoardSceneRef,
    scene: SceneBlueprint
): T {
    const key = String(ref.seqIdx);
    const list = [...(story.scenes?.[key] || [])];
    list[ref.sceneIdx] = scene;
    return { ...story, scenes: { ...(story.scenes || {}), [key]: list } };
}

/**
 * Moves a scene to another cell. In a new sequence it goes last; in its own sequence it keeps
 * its place and only changes lane.
 */
export function moveBoardScene<T extends SceneEditableStory>(
    story: T,
    mode: BoardLaneMode,
    from: BoardSceneRef,
    to: BoardCell
): BoardEditResult<T> {
    const scene = sceneAt(story, from);
    const title = scene?.title || '';
    if (!scene) return { story, changed: false, at: from, title };
    const relaned = sceneInLane(scene, mode, to.laneId);

    if (to.seqIdx === from.seqIdx) {
        if (relaned === scene) return { story, changed: false, at: from, title };
        return { story: withScene(story, from, relaned), changed: true, at: from, title };
    }

    const key = `${from.seqIdx}-${from.sceneIdx}`;
    const beats = story.beats?.[key];
    const prose = story.prose?.[key];
    const sheet = (story.performance_sheets as Record<string, unknown> | undefined)?.[key];
    const inserted = insertSceneAt(removeSceneAt(story, from.seqIdx, from.sceneIdx), to.seqIdx);
    const at = { seqIdx: to.seqIdx, sceneIdx: inserted.insertIdx };
    const blank = sceneAt(inserted.story, at);
    let next = withScene(inserted.story, at, {
        ...relaned,
        id: blank?.id,
        number: blank?.number,
        user_edited: true
    } as SceneBlueprint);
    const newKey = `${at.seqIdx}-${at.sceneIdx}`;
    if (beats) next = { ...next, beats: { ...(next.beats || {}), [newKey]: beats } };
    if (prose !== undefined) next = { ...next, prose: { ...(next.prose || {}), [newKey]: prose } };
    if (sheet) next = { ...next, performance_sheets: { ...(next.performance_sheets as object), [newKey]: sheet } };
    return { story: markProseMoved(next, key, newKey), changed: true, at, title };
}

/** Starts a scene at the end of a sequence, in the lane of the cell it was added to. */
export function addBoardScene<T extends SceneEditableStory>(
    story: T,
    mode: BoardLaneMode,
    cell: BoardCell
): BoardEditResult<T> {
    const inserted = insertSceneAt(story, cell.seqIdx);
    const at = { seqIdx: cell.seqIdx, sceneIdx: inserted.insertIdx };
    const scene = sceneAt(inserted.story, at);
    if (!scene) return { story, changed: false, at, title: '' };
    return {
        story: withScene(inserted.story, at, sceneInLane(scene, mode, cell.laneId)),
        changed: true,
        at,
        title: inserted.title
    };
}
