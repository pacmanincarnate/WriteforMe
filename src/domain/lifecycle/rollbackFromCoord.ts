/**
 * @module domain/lifecycle/rollbackFromCoord
 * Timeline-truncating rollback ("step back in time & rewind from here"):
 * deletes everything `>= targetCoord` so Autopilot can cleanly rewrite forward.
 */

import {
    compareSceneCoordinates,
    parseSceneCoordinates,
    renderStorySoFar,
    type ContinuityStoryState
} from '@/domain/continuity';
import { truncateMemoryFromCoord, type RollbackableStory } from '@/domain/memory';
import type {
    Relationship,
    SecretEntry,
    StoryMemory,
    StoryMemoryActEntry,
    StoryMemorySceneEntry,
    StoryMemorySequenceEntry,
    UnifiedStoryMemory
} from '@/types';
import {
    cleanCastBoardForRollback,
    rebuildBaselineCharacterStates
} from './rollbackPreservation';
import { deepCloneJson, pruneRemovedCastUserEdited } from './rollbackForSequence';
import type { RollbackCastMember, RollbackStoryState } from './rollbackStageConfig';
import { isSceneKeyStrictlyBefore } from './temporalEntityProjectors';
import {
    projectCastBeforeCoord,
    projectRelationshipsBeforeCoord,
    projectSecretVaultBeforeCoord
} from './temporalProjection';

export interface RollbackFromCoordOptions {
    /** When true, also deletes planned scene blueprints at or after `targetCoord`. Default: false. */
    includeScenesFromCoord?: boolean;
}

/**
 * Truncates all prose, beats, performance sheets, unified memory, epistemic graph, cast timeline/spawns,
 * character state snapshots, relationship shifts, secret reveals/clues, and (optionally) planned
 * scenes at or after `targetCoord`, leaving everything strictly `< targetCoord` cleanly intact.
 */
export function rollbackStoryFromCoord<TStory extends RollbackStoryState & Record<string, unknown>>(
    sourceStory: TStory,
    targetCoord: string,
    options: RollbackFromCoordOptions = {}
): TStory {
    if (!sourceStory || typeof sourceStory !== 'object') return sourceStory;
    const includeScenes = Boolean(options.includeScenesFromCoord);
    const contStory = sourceStory as unknown as ContinuityStoryState;
    const target = parseSceneCoordinates(targetCoord, contStory);
    const cutoffSeqIdx = Math.max(0, target.sequence - 1);
    const cutoffSceneIdx = Math.max(0, target.scene - 1);
    const mode = includeScenes && cutoffSceneIdx === 0 ? 'scene_plan' : 'prose';

    const origCast = (sourceStory.cast || []) as RollbackCastMember[];
    const nextCast = projectCastBeforeCoord(origCast, targetCoord, sourceStory, { mode });
    const keptCastIds = new Set(nextCast.map((c) => String(c.id || '').toLowerCase()).filter(Boolean));
    const keptCastNames = new Set(nextCast.map((c) => String(c.name || '').toLowerCase()).filter(Boolean));
    const removedIds: string[] = [];
    const removedNames: string[] = [];
    for (const c of origCast) {
        const hasId = c.id && keptCastIds.has(c.id.toLowerCase());
        const hasName = c.name && keptCastNames.has(c.name.toLowerCase());
        if (!hasId && !hasName) {
            if (c.id) removedIds.push(c.id);
            if (c.name) removedNames.push(c.name);
        }
    }

    const nextRels = projectRelationshipsBeforeCoord(
        sourceStory.relationships as Record<string, Relationship> | undefined,
        targetCoord,
        removedNames,
        contStory
    );
    const nextVault = projectSecretVaultBeforeCoord(
        sourceStory.secret_vault as SecretEntry[] | undefined,
        targetCoord,
        contStory
    );

    const baselineStates = rebuildBaselineCharacterStates(nextCast as RollbackCastMember[]);
    const rawStates =
        sourceStory.character_states && typeof sourceStory.character_states === 'object'
            ? (sourceStory.character_states as Record<string, Record<string, unknown>>)
            : {};
    const nextCharStates: Record<string, Record<string, unknown>> = {};
    for (const [key, cs] of Object.entries(rawStates)) {
        if (!cs || typeof cs !== 'object') continue;
        const cName = String(cs.name || key).trim();
        if (removedNames.some((rn) => rn.toLowerCase() === cName.toLowerCase())) continue;
        const rawSnaps =
            cs.snapshots && typeof cs.snapshots === 'object'
                ? (cs.snapshots as Record<string, Record<string, unknown>>)
                : null;
        if (rawSnaps && Object.keys(rawSnaps).length > 0) {
            const keptSnaps: Record<string, Record<string, unknown>> = {};
            for (const [c, snap] of Object.entries(rawSnaps)) {
                if (compareSceneCoordinates(c, targetCoord, contStory) < 0) {
                    keptSnaps[c] = { ...snap };
                }
            }
            const sorted = Object.keys(keptSnaps).sort((a, b) =>
                compareSceneCoordinates(a, b, contStory)
            );
            if (sorted.length > 0) {
                const headCoord = sorted[sorted.length - 1];
                nextCharStates[key] = {
                    ...cs,
                    ...keptSnaps[headCoord],
                    name: cName,
                    last_updated_scene: headCoord,
                    snapshots: keptSnaps
                };
            } else if (baselineStates[cName] || baselineStates[key]) {
                nextCharStates[key] = baselineStates[cName] || baselineStates[key];
            }
        } else {
            const lastUpd = typeof cs.last_updated_scene === 'string' ? cs.last_updated_scene.trim() : '';
            if (!lastUpd || lastUpd === '0.0' || compareSceneCoordinates(lastUpd, targetCoord, contStory) < 0) {
                nextCharStates[key] = { ...cs };
            } else if (baselineStates[cName] || baselineStates[key]) {
                nextCharStates[key] = baselineStates[cName] || baselineStates[key];
            }
        }
    }

    const filterMapStrictlyBefore = (map: unknown): Record<string, unknown> => {
        const out: Record<string, unknown> = {};
        if (!map || typeof map !== 'object') return out;
        for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
            if (isSceneKeyStrictlyBefore(k, cutoffSeqIdx, cutoffSceneIdx)) {
                out[k] = v;
            }
        }
        return out;
    };

    const nextProse = filterMapStrictlyBefore(sourceStory.prose);
    const nextBeats = filterMapStrictlyBefore(sourceStory.beats);
    const nextPerfSheets = sourceStory.performance_sheets
        ? filterMapStrictlyBefore(sourceStory.performance_sheets)
        : undefined;

    let nextScenes = sourceStory.scenes ? { ...sourceStory.scenes } : {};
    let nextLengthControl = sourceStory.length_control;
    let nextSequences = sourceStory.sequences;
    if (includeScenes) {
        const filteredScenes: Record<string, Array<Record<string, unknown>>> = {};
        for (const [k, list] of Object.entries(nextScenes)) {
            const kIdx = parseInt(k, 10);
            if (!Number.isFinite(kIdx)) continue;
            if (kIdx < cutoffSeqIdx) {
                filteredScenes[k] = list;
            } else if (kIdx === cutoffSeqIdx && cutoffSceneIdx > 0 && Array.isArray(list)) {
                filteredScenes[k] = list.slice(0, cutoffSceneIdx);
            }
        }
        nextScenes = filteredScenes;

        if (sourceStory.length_control?.sequences) {
            const nextSeqLen: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(sourceStory.length_control.sequences)) {
                const kIdx = parseInt(k, 10);
                if (Number.isFinite(kIdx) && kIdx < cutoffSeqIdx) nextSeqLen[k] = v;
            }
            nextLengthControl = { ...sourceStory.length_control, sequences: nextSeqLen };
        }

        if (Array.isArray(sourceStory.sequences)) {
            nextSequences = sourceStory.sequences.map((seq, idx) => {
                if (!seq || typeof seq !== 'object' || idx < cutoffSeqIdx || !('scenes' in seq)) return seq;
                const copy = { ...seq };
                if (idx === cutoffSeqIdx && cutoffSceneIdx > 0 && Array.isArray(copy.scenes)) {
                    copy.scenes = copy.scenes.slice(0, cutoffSceneIdx);
                } else {
                    delete copy.scenes;
                }
                return copy;
            });
        }
    }

    const rawSm = (sourceStory.story_memory || { acts: {}, sequences: {}, scenes: {} }) as StoryMemory;
    const keptScenes: Record<string, StoryMemorySceneEntry> = {};
    for (const [k, sc] of Object.entries(rawSm.scenes || {})) {
        if (sc && (sc.seqIdx < cutoffSeqIdx || (sc.seqIdx === cutoffSeqIdx && sc.sceneIdx < cutoffSceneIdx))) {
            keptScenes[k] = sc;
        }
    }
    const keptSeqs: Record<string, StoryMemorySequenceEntry> = {};
    for (const [k, se] of Object.entries(rawSm.sequences || {})) {
        if (se && se.seqIdx < cutoffSeqIdx) keptSeqs[k] = se;
    }
    const keptActs: Record<string, StoryMemoryActEntry> = {};
    for (const [k, ae] of Object.entries(rawSm.acts || {})) {
        if (ae && ae.actNumber < target.act) keptActs[k] = ae;
    }
    const nextStoryMemory: StoryMemory = {
        ...rawSm,
        acts: keptActs,
        sequences: keptSeqs,
        scenes: keptScenes
    };

    const clonedMemory: UnifiedStoryMemory | undefined =
        sourceStory.memory?.version === 1 ? deepCloneJson(sourceStory.memory) : undefined;
    const clonedGraph = sourceStory.epistemic_graph
        ? deepCloneJson(sourceStory.epistemic_graph as Record<string, unknown>)
        : undefined;
    const rollbackTarget: RollbackableStory = {
        ...contStory,
        ...(clonedMemory ? { memory: clonedMemory } : {}),
        ...(clonedGraph ? { epistemic_graph: clonedGraph } : {})
    };
    truncateMemoryFromCoord(rollbackTarget, targetCoord);
    if (clonedMemory && (removedIds.length > 0 || removedNames.length > 0)) {
        const remIdSet = new Set(removedIds.map((s) => s.toLowerCase()));
        const remNameSet = new Set(removedNames.map((s) => s.toLowerCase()));
        for (const [eid, ent] of Object.entries(clonedMemory.entities)) {
            if (
                ent.primitive === 'character_ref' &&
                (remIdSet.has(eid.toLowerCase()) || remNameSet.has(ent.canonical_name.toLowerCase()))
            ) {
                delete clonedMemory.entities[eid];
            }
        }
    }

    const nextCastBoard = sourceStory.cast_board
        ? cleanCastBoardForRollback(sourceStory.cast_board, removedIds, removedNames)
        : sourceStory.cast_board;
    const nextUserEdited = pruneRemovedCastUserEdited(sourceStory.user_edited, removedIds, removedNames);

    const nextStory = {
        ...sourceStory,
        cast: nextCast,
        character_states: nextCharStates,
        relationships: nextRels,
        secret_vault: nextVault,
        scenes: nextScenes,
        ...(nextSequences !== undefined ? { sequences: nextSequences } : {}),
        ...(nextLengthControl !== undefined ? { length_control: nextLengthControl } : {}),
        beats: nextBeats,
        prose: nextProse,
        ...(nextPerfSheets !== undefined ? { performance_sheets: nextPerfSheets } : {}),
        ...(nextCastBoard !== undefined ? { cast_board: nextCastBoard } : {}),
        ...(clonedMemory ? { memory: clonedMemory } : {}),
        ...(clonedGraph ? { epistemic_graph: clonedGraph } : {}),
        story_memory: nextStoryMemory,
        user_edited: nextUserEdited,
        editorial_harness: null
    } as TStory;

    (nextStory as Record<string, unknown>).story_so_far = renderStorySoFar(nextStoryMemory, nextStory);
    return nextStory;
}
