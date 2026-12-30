/**
 * @module domain/lifecycle/rollbackForSequence
 * Exact single-sequence rollback for in-place Sequence K re-weaving (preserves `< K` and `> K`).
 */

import {
    compareCastTimelineCoords,
    eventsDigestOf,
    extractBaselineText,
    isBaselineOrUserCoord,
    renderCastTimelineText
} from '@/domain/cast';
import {
    compareSceneCoordinates,
    parseSceneCoordinates,
    pruneStoryMemoryForSequence,
    renderStorySoFar,
    resolveSequenceParentAct,
    type ContinuityStoryState
} from '@/domain/continuity';
import { rollbackMemoryForSequence, type RollbackableStory } from '@/domain/memory';
import { formOf } from '@/domain/story';
import type { CastDetails, CastMember, Relationship, SecretEntry } from '@/types';
import {
    cleanCastBoardForRollback,
    rebuildBaselineCharacterStates
} from './rollbackPreservation';
import type { RollbackCastMember, RollbackStoryState } from './rollbackStageConfig';
import { extractRelationshipHistoryCoord } from './temporalProjection';

export function deepCloneJson<T>(val: T): T {
    if (!val || typeof val !== 'object') return val;
    return JSON.parse(JSON.stringify(val)) as T;
}

export function pruneRemovedCastUserEdited(
    userEdited: Record<string, unknown> | undefined,
    removedIds: string[],
    removedNames: string[]
): Record<string, unknown> {
    const next: Record<string, unknown> = { ...(userEdited || {}) };
    const idLowers = new Set(removedIds.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const nameLowers = new Set(removedNames.map((s) => s.trim().toLowerCase()).filter(Boolean));
    if (idLowers.size === 0 && nameLowers.size === 0) return next;
    for (const k of Object.keys(next)) {
        const lower = k.toLowerCase();
        for (const name of nameLowers) {
            if (lower === `cast.${name}` || lower.startsWith(`cast.${name}.`) || lower.startsWith(`cast:${name}:`)) {
                delete next[k];
                break;
            }
        }
        for (const id of idLowers) {
            if (lower.startsWith(`cast:${id}:`)) {
                delete next[k];
                break;
            }
        }
    }
    return next;
}

/**
 * Exact single-sequence rollback (`seqIdx`, 0-based) for in-place Sequence K re-weaving.
 */
export function rollbackStoryForSequence<TStory extends RollbackStoryState & Record<string, unknown>>(
    sourceStory: TStory,
    seqIdx: number
): TStory {
    if (!sourceStory || typeof sourceStory !== 'object') return sourceStory;
    const sequences = Array.isArray(sourceStory.sequences) ? sourceStory.sequences : [];
    const currentSeq = sequences[seqIdx] as Record<string, unknown> | undefined;
    const seqNum = Number(currentSeq?.number || seqIdx + 1) || seqIdx + 1;
    const parentAct = resolveSequenceParentAct(currentSeq || {}, seqIdx, formOf(sourceStory));
    const contStory = sourceStory as unknown as ContinuityStoryState;

    const isCoordInSeq = (coord: unknown): boolean => {
        if (coord === null || coord === undefined || coord === '' || coord === '0.0') return false;
        if (isBaselineOrUserCoord(coord)) return false;
        return parseSceneCoordinates(coord, contStory).sequence === seqNum;
    };

    const deleteSeqKeys = (map: unknown): Record<string, unknown> => {
        const next = map && typeof map === 'object' ? { ...(map as Record<string, unknown>) } : {};
        Object.keys(next).forEach((k) => {
            if (k.startsWith(`${seqIdx}-`) || k === `${seqIdx}`) delete next[k];
        });
        return next;
    };

    const cleanedBeats = deleteSeqKeys(sourceStory.beats);
    const cleanedProse = deleteSeqKeys(sourceStory.prose);
    const cleanedPerfSheets = sourceStory.performance_sheets
        ? deleteSeqKeys(sourceStory.performance_sheets)
        : undefined;

    const removedIds: string[] = [];
    const removedNames: string[] = [];
    const cleanedCast: CastMember[] = [];
    for (const char of (sourceStory.cast || []) as RollbackCastMember[]) {
        if (!char || typeof char !== 'object') continue;
        if (char.spawned_dynamically === true && char.created_coord && isCoordInSeq(char.created_coord)) {
            if (char.id) removedIds.push(char.id);
            if (char.name) removedNames.push(char.name);
            continue;
        }
        const nextChar: RollbackCastMember = { ...char };
        if (char.details && typeof char.details === 'object') {
            const nextDetails: CastDetails = { ...char.details };
            if (Array.isArray(char.details.history_entries)) {
                const kept = char.details.history_entries.filter((e) => !isCoordInSeq(e?.coord));
                const baseline = extractBaselineText(char.details.history, 'history');
                nextDetails.history_entries = kept;
                nextDetails.history = renderCastTimelineText(baseline, kept, 'history');
            }
            if (Array.isArray(char.details.story_event_entries)) {
                const kept = char.details.story_event_entries.filter((e) => !isCoordInSeq(e?.coord));
                const digest = eventsDigestOf(char.details);
                const dropDigest = Boolean(
                    digest && compareCastTimelineCoords(digest.through, `${seqNum}.1`) >= 0
                );
                if (dropDigest) delete nextDetails.story_events_digest;
                const baseline = extractBaselineText(char.details.story_events, 'story_events');
                nextDetails.story_event_entries = kept;
                nextDetails.story_events = renderCastTimelineText(
                    baseline,
                    kept,
                    'story_events',
                    dropDigest ? undefined : digest
                );
            }
            if (Array.isArray(char.details.desire_entries)) {
                const kept = char.details.desire_entries
                    .filter((d) => !isCoordInSeq(d?.coord))
                    .sort((a, b) => compareCastTimelineCoords(a.coord, b.coord));
                nextDetails.desire_entries = kept;
                if (kept.length > 0) {
                    nextChar.core_desire = kept[kept.length - 1].text;
                } else if (typeof char.initial_core_desire === 'string') {
                    nextChar.core_desire = char.initial_core_desire;
                }
            }
            nextChar.details = nextDetails;
        }
        cleanedCast.push(nextChar);
    }

    const survivingNamesLower = new Set(
        cleanedCast.map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean)
    );
    const baselineStates = rebuildBaselineCharacterStates(cleanedCast as RollbackCastMember[]);

    const rawStates =
        sourceStory.character_states && typeof sourceStory.character_states === 'object'
            ? (sourceStory.character_states as Record<string, Record<string, unknown>>)
            : {};
    const cleanedCharStates: Record<string, Record<string, unknown>> = {};
    for (const [key, cs] of Object.entries(rawStates)) {
        if (!cs || typeof cs !== 'object') continue;
        const cName = String(cs.name || key).trim();
        if (removedNames.some((rn) => rn.toLowerCase() === cName.toLowerCase())) continue;

        const snapshots =
            cs.snapshots && typeof cs.snapshots === 'object'
                ? { ...(cs.snapshots as Record<string, Record<string, unknown>>) }
                : null;
        if (snapshots) {
            for (const cKey of Object.keys(snapshots)) {
                if (isCoordInSeq(cKey)) delete snapshots[cKey];
            }
            const remainingCoords = Object.keys(snapshots).sort((a, b) =>
                compareSceneCoordinates(a, b, contStory)
            );
            if (remainingCoords.length > 0) {
                const headCoord = remainingCoords[remainingCoords.length - 1];
                cleanedCharStates[key] = {
                    ...cs,
                    ...snapshots[headCoord],
                    name: cName,
                    last_updated_scene: headCoord,
                    snapshots
                };
            } else if (baselineStates[cName] || baselineStates[key]) {
                cleanedCharStates[key] = baselineStates[cName] || baselineStates[key];
            }
        } else if (isCoordInSeq(cs.last_updated_scene)) {
            if (baselineStates[cName] || baselineStates[key]) {
                cleanedCharStates[key] = baselineStates[cName] || baselineStates[key];
            }
        } else {
            cleanedCharStates[key] = { ...cs };
        }
    }

    const rawRels =
        sourceStory.relationships && typeof sourceStory.relationships === 'object'
            ? (sourceStory.relationships as Record<string, Relationship>)
            : {};
    const cleanedRels: Record<string, Relationship> = {};
    for (const [key, rel] of Object.entries(rawRels)) {
        if (!rel || typeof rel !== 'object') continue;
        const parts = key.split('->');
        if (parts.length === 2 && survivingNamesLower.size > 0) {
            if (
                !survivingNamesLower.has(parts[0].trim().toLowerCase()) ||
                !survivingNamesLower.has(parts[1].trim().toLowerCase())
            ) {
                continue;
            }
        }
        if (rel.created_coord && isCoordInSeq(rel.created_coord)) continue;
        const origHist = Array.isArray(rel.history) ? rel.history : [];
        const keptHist = origHist.filter((h) => !isCoordInSeq(extractRelationshipHistoryCoord(h)));
        if (origHist.length > 0 && keptHist.length === 0) continue;

        const nextRel: Relationship = { ...rel, history: keptHist.map((h) => ({ ...h })) };
        if (keptHist.length < origHist.length) {
            const latest = keptHist[keptHist.length - 1];
            if (latest && typeof latest.feeling === 'string' && latest.feeling.trim()) {
                nextRel.current = latest.feeling;
            } else if (rel.initial_feeling && keptHist.every((h) => extractRelationshipHistoryCoord(h) === '0.0')) {
                nextRel.current = rel.initial_feeling;
            }
            if (latest && typeof latest.trust_level === 'number') {
                nextRel.trust_level = latest.trust_level;
            } else if (rel.initial_trust_level !== undefined) {
                nextRel.trust_level = rel.initial_trust_level;
            }
            if (latest && latest.hidden_tension !== undefined) {
                if (latest.hidden_tension === null || latest.hidden_tension === '') delete nextRel.hidden_tension;
                else nextRel.hidden_tension = latest.hidden_tension;
            } else if (rel.initial_hidden_tension !== undefined) {
                if (rel.initial_hidden_tension === null || rel.initial_hidden_tension === '') {
                    delete nextRel.hidden_tension;
                } else {
                    nextRel.hidden_tension = rel.initial_hidden_tension;
                }
            }
        }
        cleanedRels[key] = nextRel;
    }

    const cleanedVault: SecretEntry[] = Array.isArray(sourceStory.secret_vault)
        ? sourceStory.secret_vault.map((sec) => {
              if (!sec || typeof sec !== 'object') return sec;
              const nextSec: SecretEntry & Record<string, unknown> = { ...sec };
              if (nextSec.revealed_in_scene && isCoordInSeq(nextSec.revealed_in_scene)) {
                  delete nextSec.revealed_in_scene;
                  nextSec.status = 'dormant';
              }
              if (Array.isArray(nextSec.clue_schedule)) {
                  const updated = (nextSec.clue_schedule as Array<Record<string, unknown>>).map((clue) => {
                      const inSeq = clue.seeded_in_scene
                          ? isCoordInSeq(clue.seeded_in_scene)
                          : Number(clue.sequence_number) === seqNum;
                      if (inSeq && clue.seeded_in_prose) {
                          const c: Record<string, unknown> = { ...clue, seeded_in_prose: false };
                          delete c.seeded_in_scene;
                          return c;
                      }
                      return clue;
                  });
                  nextSec.clue_schedule = updated;
                  if (nextSec.status !== 'revealed') {
                      nextSec.status = updated.some((c) => Boolean(c.seeded_in_prose)) ? 'seeded' : 'dormant';
                  }
              }
              return nextSec;
          })
        : [];

    const clonedMemory =
        sourceStory.memory?.version === 1 ? deepCloneJson(sourceStory.memory) : undefined;
    const clonedGraph = sourceStory.epistemic_graph
        ? deepCloneJson(sourceStory.epistemic_graph as Record<string, unknown>)
        : undefined;
    const rollbackTarget: RollbackableStory = {
        ...contStory,
        ...(clonedMemory ? { memory: clonedMemory } : {}),
        ...(clonedGraph ? { epistemic_graph: clonedGraph } : {})
    };
    rollbackMemoryForSequence(rollbackTarget, seqNum);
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

    const nextStoryMemory = pruneStoryMemoryForSequence(sourceStory.story_memory, seqIdx, parentAct);
    const nextCastBoard = sourceStory.cast_board
        ? cleanCastBoardForRollback(sourceStory.cast_board, removedIds, removedNames)
        : sourceStory.cast_board;
    const nextUserEdited = pruneRemovedCastUserEdited(sourceStory.user_edited, removedIds, removedNames);

    const nextStory = {
        ...sourceStory,
        cast: cleanedCast,
        character_states: cleanedCharStates,
        relationships: cleanedRels,
        secret_vault: cleanedVault,
        beats: cleanedBeats,
        prose: cleanedProse,
        ...(cleanedPerfSheets !== undefined ? { performance_sheets: cleanedPerfSheets } : {}),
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
