/**
 * @module domain/story/sceneEditing
 * Pure story transforms behind the manual scene editors (add / delete / move a scene,
 * edit a scene blueprint, dismiss a stale-prose banner).
 */

import { STRUCTURAL_MODALITIES } from '@/config';
import type { CastMember } from '@/types';
import { isSerializationPlaceholder } from '@/utils';
import { normalizeSceneBlueprint } from './sceneBlueprintNormalizer';
import { parseValueShiftInput } from './sceneLegacyFormat';
import {
    STALE_TRACKED_SCENE_FIELDS,
    sequenceNumberOf,
    str,
    type SceneEditableStory
} from './editableStory';

/** Why a scene's text wants a look after its plan was edited. */
export const BLUEPRINT_EDITED_REASON = 'The plan changed after this was written';

// ───────────────────────────── Scenes ─────────────────────────────

/**
 * Deletes a scene with its beats and prose, shifts the following scenes' beats/prose keys down
 * by one and renumbers the remaining scenes (`<sequence>.<position>`).
 */
export function removeSceneAt<T extends SceneEditableStory>(story: T, sequenceIndex: number, sceneIdx: number): T {
    const sequenceKey = `${sequenceIndex}`;
    const scenes = story.scenes || {};
    const nextScenes = [...(scenes[sequenceKey] || [])];
    const nextBeats = { ...(story.beats || {}) };
    const nextProse = { ...(story.prose || {}) };
    const nextSheets = { ...(story.performance_sheets as Record<string, unknown> | undefined) };
    const numScenes = nextScenes.length;

    const deletedKey = `${sequenceIndex}-${sceneIdx}`;
    delete nextBeats[deletedKey];
    delete nextProse[deletedKey];
    delete nextSheets[deletedKey];

    for (let idx = sceneIdx + 1; idx < numScenes; idx++) {
        const oldKey = `${sequenceIndex}-${idx}`;
        const newKey = `${sequenceIndex}-${idx - 1}`;
        if (nextBeats[oldKey]) {
            nextBeats[newKey] = nextBeats[oldKey];
            delete nextBeats[oldKey];
        }
        if (nextProse[oldKey]) {
            nextProse[newKey] = nextProse[oldKey];
            delete nextProse[oldKey];
        }
        if (nextSheets[oldKey]) {
            nextSheets[newKey] = nextSheets[oldKey];
            delete nextSheets[oldKey];
        }
    }

    nextScenes.splice(sceneIdx, 1);

    const sequenceNum = sequenceNumberOf(story, sequenceIndex);
    const renumbered = nextScenes.map((scene, idx) => ({
        ...scene,
        id: `${sequenceNum}.${idx + 1}`,
        number: `${sequenceNum}.${idx + 1}`
    }));

    return {
        ...story,
        scenes: { ...scenes, [sequenceKey]: renumbered },
        beats: nextBeats,
        prose: nextProse,
        ...(story.performance_sheets !== undefined && { performance_sheets: nextSheets })
    };
}

export interface InsertSceneResult<T> {
    story: T;
    /** Index the new scene ended up at (clamped into range). */
    insertIdx: number;
    /** Default title given to the new scene, e.g. `Scene 2.3`. */
    title: string;
}

/**
 * Inserts a blank, user-owned scene at `insertAtIdx` (appends when null), shifting the beats and
 * prose of every later scene up by one and renumbering the sequence. The new scene inherits POV,
 * setting and cast from the scene before it, and gets three modalities the previous scene did not
 * use so the planner's variety rule still holds.
 */
export function insertSceneAt<T extends SceneEditableStory>(
    story: T,
    sequenceIndex: number,
    insertAtIdx: number | null | undefined = null
): InsertSceneResult<T> {
    const sequenceKey = `${sequenceIndex}`;
    const prevSeqScenes = [...(story.scenes?.[sequenceKey] || [])];
    const insertIdx =
        insertAtIdx === null || insertAtIdx === undefined
            ? prevSeqScenes.length
            : Math.max(0, Math.min(prevSeqScenes.length, Number(insertAtIdx)));

    const nextBeats = { ...(story.beats || {}) };
    const nextProse = { ...(story.prose || {}) };
    const nextSheets = { ...(story.performance_sheets as Record<string, unknown> | undefined) };
    const shiftUp = (map: Record<string, unknown>, oldKey: string, newKey: string): void => {
        if (map[oldKey] !== undefined) {
            map[newKey] = map[oldKey];
            delete map[oldKey];
        }
    };
    for (let idx = prevSeqScenes.length - 1; idx >= insertIdx; idx--) {
        shiftUp(nextBeats, `${sequenceIndex}-${idx}`, `${sequenceIndex}-${idx + 1}`);
        shiftUp(nextProse, `${sequenceIndex}-${idx}`, `${sequenceIndex}-${idx + 1}`);
        shiftUp(nextSheets, `${sequenceIndex}-${idx}`, `${sequenceIndex}-${idx + 1}`);
        shiftUp(nextBeats, `${sequenceIndex}-0-${idx}`, `${sequenceIndex}-0-${idx + 1}`);
        shiftUp(nextProse, `${sequenceIndex}-0-${idx}`, `${sequenceIndex}-0-${idx + 1}`);
    }

    const seqNum = sequenceNumberOf(story, sequenceIndex);
    const prevScene = insertIdx > 0 ? prevSeqScenes[insertIdx - 1] : null;
    const prevHand = Array.isArray(prevScene?.modality_hand) ? (prevScene.modality_hand as unknown[]) : [];
    const allModalities = Object.values(STRUCTURAL_MODALITIES || {}).map((m) => m.name);
    const defaultHand = allModalities.filter((m) => !prevHand.includes(m)).slice(0, 3);
    const defaultPov = prevScene?.pov_character || story.cast?.[0]?.name || '';
    const defaultCast = prevScene?.characters_present?.length
        ? [...prevScene.characters_present]
        : defaultPov
          ? [defaultPov]
          : [];

    const newNum = `${seqNum}.${insertIdx + 1}`;
    const title = `Scene ${newNum}`;
    const newScene = normalizeSceneBlueprint(
        {
            id: newNum,
            number: newNum,
            title,
            scene_type: insertIdx % 2 === 0 ? 'PROACTIVE' : 'REACTIVE',
            pov_character: defaultPov,
            setting: prevScene?.setting || '',
            transition_jump:
                insertIdx === 0 ? 'Sequence opening' : 'Seamless temporal/spatial continuation',
            modality_hand: defaultHand,
            characters_present: [...defaultCast],
            epistemic_friction_level: 'MODERATE',
            value_shift: { start_state: '', end_state: '' },
            user_edited: true
        },
        insertIdx,
        seqNum,
        story.cast || []
    );

    prevSeqScenes.splice(insertIdx, 0, newScene);
    const reindexed = prevSeqScenes.map((scene, i) => ({
        ...scene,
        id: `${seqNum}.${i + 1}`,
        number: `${seqNum}.${i + 1}`
    }));

    return {
        story: {
            ...story,
            scenes: { ...(story.scenes || {}), [sequenceKey]: reindexed },
            beats: nextBeats,
            prose: nextProse,
            ...(story.performance_sheets !== undefined && { performance_sheets: nextSheets })
        },
        insertIdx,
        title
    };
}

export interface MoveSceneResult<T> {
    story: T;
    moved: boolean;
    /** Title of the scene that moved ('' when nothing moved). */
    title: string;
    toIdx: number;
}

/** Swaps a scene with its neighbour (`direction` -1 up, +1 down), carrying its beats, prose and speakers along. */
export function moveSceneBy<T extends SceneEditableStory>(
    story: T,
    sequenceIndex: number,
    fromIdx: number,
    direction: number
): MoveSceneResult<T> {
    const sequenceKey = `${sequenceIndex}`;
    const toIdx = fromIdx + direction;
    const prevSeqScenes = [...(story.scenes?.[sequenceKey] || [])];
    if (
        fromIdx < 0 ||
        fromIdx >= prevSeqScenes.length ||
        toIdx < 0 ||
        toIdx >= prevSeqScenes.length ||
        fromIdx === toIdx
    ) {
        return { story, moved: false, title: '', toIdx };
    }
    const title = prevSeqScenes[fromIdx]?.title || `Scene ${fromIdx + 1}`;

    const nextScenes = [...prevSeqScenes];
    const tempScene = nextScenes[fromIdx];
    nextScenes[fromIdx] = nextScenes[toIdx];
    nextScenes[toIdx] = tempScene;

    const seqNum = sequenceNumberOf(story, sequenceIndex);
    const reindexed = nextScenes.map((scene, i) => ({
        ...scene,
        id: `${seqNum}.${i + 1}`,
        number: `${seqNum}.${i + 1}`
    }));

    const swapMapKeys = <V>(mapObj: Record<string, V> | undefined): Record<string, V> => {
        const nextMap = { ...(mapObj || {}) } as Record<string, V>;
        const swapPair = (keyA: string, keyB: string): void => {
            const hasA = Object.prototype.hasOwnProperty.call(nextMap, keyA);
            const hasB = Object.prototype.hasOwnProperty.call(nextMap, keyB);
            const valA = nextMap[keyA];
            const valB = nextMap[keyB];
            if (hasB) nextMap[keyA] = valB;
            else delete nextMap[keyA];
            if (hasA) nextMap[keyB] = valA;
            else delete nextMap[keyB];
        };
        swapPair(`${sequenceIndex}-${fromIdx}`, `${sequenceIndex}-${toIdx}`);
        swapPair(`${sequenceIndex}-0-${fromIdx}`, `${sequenceIndex}-0-${toIdx}`);
        return nextMap;
    };

    return {
        story: {
            ...story,
            scenes: { ...(story.scenes || {}), [sequenceKey]: reindexed },
            beats: swapMapKeys(story.beats),
            prose: swapMapKeys(story.prose),
            ...(story.performance_sheets !== undefined && {
                performance_sheets: swapMapKeys(story.performance_sheets as Record<string, unknown>)
            })
        },
        moved: true,
        title,
        toIdx
    };
}

// ───────────────────────────── Scene blueprint ─────────────────────────────

export interface SceneBlueprintUpdateOptions {
    /** `false` keeps the scene's existing `user_edited` flag instead of setting it. */
    markUserEdited?: boolean;
    /** `false` never flags existing prose as stale. */
    markStale?: boolean;
}

export interface SceneBlueprintUpdateResult<T> {
    story: T;
    /** Tracked fields whose normalised value changed (see `STALE_TRACKED_SCENE_FIELDS`). */
    changedFields: string[];
}

const parseRawCastList = (rawVal: unknown): string[] =>
    (Array.isArray(rawVal)
        ? rawVal.map((x) =>
              typeof x === 'string' ? x.trim() : str((x as { name?: unknown } | null)?.name || String(x || '')).trim()
          )
        : typeof rawVal === 'string'
          ? rawVal.split(/[,;\n]+/).map((s) => s.trim().replace(/^-\s*/, ''))
          : []
    ).filter((x) => x && !isSerializationPlaceholder(x));

/**
 * Merges manual edits into a scene blueprint: keeps alias fields in sync (`objective`/`goal`,
 * `relationship_changes`/`relationship_shifts`), parses value shifts, resolves cast edits against
 * the story cast (names or ids, de-duplicated), re-normalises the scene, and flags existing prose
 * as stale when a tracked field actually changed. Returns the same story when the scene is missing.
 */
export function applySceneBlueprintUpdate<T extends SceneEditableStory>(
    story: T,
    sequenceIndex: number,
    sceneIdx: number,
    fieldUpdates: Record<string, unknown> | null | undefined = {},
    options: SceneBlueprintUpdateOptions = {},
    now: number = Date.now()
): SceneBlueprintUpdateResult<T> {
    const sequenceKey = `${sequenceIndex}`;
    const sceneKey = `${sequenceIndex}-${sceneIdx}`;
    const prevSeqScenes = [...(story.scenes?.[sequenceKey] || [])];
    const origScene = prevSeqScenes[sceneIdx];
    if (!origScene) return { story, changedFields: [] };

    const seqNum = sequenceNumberOf(story, sequenceIndex);
    const mergedUpdates: Record<string, unknown> = { ...(fieldUpdates || {}) };

    if ('objective' in mergedUpdates && !('goal' in mergedUpdates)) {
        mergedUpdates.goal = mergedUpdates.objective;
    } else if ('goal' in mergedUpdates && !('objective' in mergedUpdates)) {
        mergedUpdates.objective = mergedUpdates.goal;
    }

    const cloneIfArray = (value: unknown): unknown => (Array.isArray(value) ? [...value] : value);
    if ('relationship_changes' in mergedUpdates && !('relationship_shifts' in mergedUpdates)) {
        mergedUpdates.relationship_shifts = cloneIfArray(mergedUpdates.relationship_changes);
    } else if ('relationship_shifts' in mergedUpdates && !('relationship_changes' in mergedUpdates)) {
        mergedUpdates.relationship_changes = cloneIfArray(mergedUpdates.relationship_shifts);
    }

    if ('value_shift' in mergedUpdates) {
        mergedUpdates.value_shift = parseValueShiftInput(mergedUpdates.value_shift);
    }

    if ('characters_present' in mergedUpdates || 'cast_ids' in mergedUpdates) {
        const parsedCastNames =
            'characters_present' in mergedUpdates
                ? parseRawCastList(mergedUpdates.characters_present)
                : parseRawCastList(mergedUpdates.cast_ids);
        const castList: CastMember[] = Array.isArray(story.cast) ? story.cast : [];
        const deduped: string[] = [];
        const seen = new Set<string>();
        parsedCastNames.forEach((entry) => {
            const matched = castList.find(
                (c) => c.id === entry || c.name?.toLowerCase() === entry.toLowerCase()
            );
            const displayName = matched ? matched.name : entry;
            const key = displayName.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                deduped.push(displayName);
            }
        });
        mergedUpdates.characters_present = [...deduped];
        mergedUpdates.cast_ids = deduped.map((name) => {
            const matched = castList.find((c) => c.name?.toLowerCase() === name.toLowerCase());
            return matched ? matched.id : name;
        });
    }

    const normalized = normalizeSceneBlueprint(
        { ...origScene, ...mergedUpdates },
        sceneIdx,
        seqNum,
        story.cast || []
    );
    normalized.id = origScene.id || `${seqNum}.${sceneIdx + 1}`;
    normalized.number = origScene.number || `${seqNum}.${sceneIdx + 1}`;
    normalized.user_edited = options.markUserEdited === false ? Boolean(origScene.user_edited) : true;

    const origNormalized = normalizeSceneBlueprint(origScene, sceneIdx, seqNum, story.cast || []);
    const changedFields = STALE_TRACKED_SCENE_FIELDS.filter(
        (field) => JSON.stringify(normalized[field] ?? '') !== JSON.stringify(origNormalized[field] ?? '')
    );

    prevSeqScenes[sceneIdx] = normalized;
    const nextProse = { ...(story.prose || {}) };
    const existingProse = nextProse[sceneKey] as
        | { final?: unknown; prose?: unknown; draft?: unknown; [key: string]: unknown }
        | string
        | undefined;
    const hasWrittenProse =
        existingProse &&
        ((existingProse as { final?: unknown }).final ||
            (existingProse as { prose?: unknown }).prose ||
            (existingProse as { draft?: unknown }).draft);
    if (changedFields.length > 0 && options.markStale !== false && hasWrittenProse) {
        const marked = (existingProse as { stale?: Partial<ProseStaleInfo> }).stale;
        nextProse[sceneKey] = {
            ...(typeof existingProse === 'object' ? existingProse : { final: String(existingProse) }),
            stale: {
                reason: BLUEPRINT_EDITED_REASON,
                changedFields: [...new Set([...(marked?.changedFields ?? []), ...changedFields])],
                at: now,
                ...(marked?.moved_from ? { moved_from: marked.moved_from } : {})
            } satisfies ProseStaleInfo
        };
    }

    return {
        story: {
            ...story,
            scenes: { ...(story.scenes || {}), [sequenceKey]: prevSeqScenes },
            prose: nextProse
        },
        changedFields: [...changedFields]
    };
}

/** Clears the stale marker from a scene's prose entry. Returns the same story when there is none. */
export function dismissStaleProse<T extends SceneEditableStory>(story: T, sequenceIndex: number, sceneIdx: number): T {
    const sceneKey = `${sequenceIndex}-${sceneIdx}`;
    const entry = story.prose?.[sceneKey] as { stale?: unknown; [key: string]: unknown } | undefined;
    if (!entry?.stale) return story;
    const cleanedEntry = { ...entry };
    delete cleanedEntry.stale;
    return {
        ...story,
        prose: { ...(story.prose || {}), [sceneKey]: cleanedEntry }
    };
}

/** Why a scene's text may no longer fit its plan or its place. */
export interface ProseStaleInfo {
    reason: string;
    /** Plan fields edited since the text was written. */
    changedFields: string[];
    at: number;
    /** Where the scene stood when it was written ("sequence-scene"), once it has been moved. */
    moved_from?: string;
}

/** The text a scene's prose entry holds, whichever shape it was stored in. */
export function proseEntryText(entry: unknown): string {
    if (typeof entry === 'string') return entry;
    const { final, prose, draft } = (entry || {}) as Record<string, unknown>;
    return [final, prose, draft].find((text): text is string => typeof text === 'string' && text !== '') ?? '';
}

/**
 * The story with one scene's prose replaced by the author's own text. Whatever else the entry
 * holds (draft, critique) is kept; the stale flag goes, because the author has just seen it.
 * The first edit keeps the text it replaced as `before_edits`, which is what the Writer's
 * Edits switch compares against; editing back to that text drops it again.
 */
export function withSceneProseEdited<S extends { prose?: Record<string, unknown> }>(
    story: S,
    sceneKey: string,
    text: string
): S {
    const existing = story.prose?.[sceneKey];
    const entry: Record<string, unknown> = {
        ...(existing && typeof existing === 'object' ? existing : {}),
        final: text,
        user_edited: true
    };
    delete entry.stale;
    const was = typeof entry.before_edits === 'string' && entry.before_edits ? entry.before_edits : proseEntryText(existing);
    if (was && was !== text) {
        entry.before_edits = was;
        entry.memory_stale = true;
        delete entry.secret_leaks;
    } else {
        delete entry.before_edits;
        if (was) delete entry.memory_stale;
        // Text put into an empty scene: the story's memory has not read it either.
        else entry.memory_stale = true;
    }
    return { ...story, prose: { ...(story.prose || {}), [sceneKey]: entry } };
}
