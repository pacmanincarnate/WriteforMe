/**
 * @module domain/memory/rollbackEngine
 * Atomic bi-temporal rollback across `story.memory` (state slots, pinned flags,
 * prose-derived canon, scene handoffs, world clock) and `story.epistemic_graph`.
 *
 * Uses `compareSceneCoordinates()` exclusively so `"10.1" > "2.1"` holds.
 */

import {
    rollbackEpistemicStateForScene,
    rollbackEpistemicStateForSequence,
    truncateEpistemicStateFromCoord
} from '@/domain/continuity/epistemicGraphTransitions';
import type { EpistemicGraph } from '@/domain/continuity/epistemicGraphTypes';
import { compareSceneCoordinates, formatSceneCoord, parseSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type { TimeOfDay, UnifiedStoryMemory } from '@/types/memory';
import { rebuildAttachedToHeads } from './custodyStore';
import { rebuildActiveHeads } from './stateStore';

export interface RollbackableStory extends ContinuityStoryState {
    memory?: UnifiedStoryMemory;
    epistemic_graph?: Record<string, unknown> | null;
}

function recomputeWorldClock(memory: UnifiedStoryMemory, storyState: ContinuityStoryState): void {
    let bestCoord = '0.0';
    let bestDay = 0;
    let bestWeekday: number | undefined;
    let bestTimeOfDay: TimeOfDay | undefined;

    for (const handoff of memory.scene_handoffs) {
        if (compareSceneCoordinates(handoff.coord, bestCoord, storyState) >= 0) {
            bestCoord = handoff.coord;
            bestDay = handoff.story_day;
            bestWeekday =
                typeof handoff.weekday === 'number' && handoff.weekday >= 0 && handoff.weekday <= 6
                    ? handoff.weekday
                    : undefined;
            bestTimeOfDay = handoff.time_of_day ?? undefined;
        }
    }
    for (const slot of memory.state_slots) {
        if (compareSceneCoordinates(slot.created_coord, bestCoord, storyState) > 0) {
            bestCoord = slot.created_coord;
            if (slot.valid_from_day > bestDay) {
                bestDay = slot.valid_from_day;
                bestWeekday = undefined;
                bestTimeOfDay = undefined;
            }
        }
    }
    memory.world_clock = {
        story_day: bestDay,
        last_coord: bestCoord,
        ...(bestWeekday !== undefined ? { weekday: bestWeekday } : {}),
        ...(bestTimeOfDay !== undefined ? { time_of_day: bestTimeOfDay } : {})
    };
}

function revertAliasRecords(
    memory: UnifiedStoryMemory,
    shouldRemove: (coord: string | null | undefined) => boolean
): void {
    if (!Array.isArray(memory.alias_records) || memory.alias_records.length === 0) return;
    const kept = [];
    for (const rec of memory.alias_records) {
        if (shouldRemove(rec.created_coord)) {
            const ent = memory.entities[rec.entity_id];
            if (ent) {
                const lower = rec.alias.toLowerCase();
                ent.aliases = ent.aliases.filter((a) => a.toLowerCase() !== lower);
            }
        } else {
            kept.push(rec);
        }
    }
    memory.alias_records = kept;
}

function revertCustodyTransfers(
    memory: UnifiedStoryMemory,
    shouldRemove: (coord: string | null | undefined) => boolean
): void {
    if (!Array.isArray(memory.custody_transfers) || memory.custody_transfers.length === 0) return;
    const removed = memory.custody_transfers.filter((tr) => shouldRemove(tr.created_coord));
    memory.custody_transfers = memory.custody_transfers.filter((tr) => !shouldRemove(tr.created_coord));
    for (const tr of memory.custody_transfers) {
        if (shouldRemove(tr.valid_until_coord)) {
            tr.valid_until_coord = null;
        }
    }
    rebuildAttachedToHeads(memory);

    // If rolling back removed an object's only open transfer span, restore its pre-transfer holder.
    const removedByObj = new Map<string, typeof removed>();
    for (const tr of removed) {
        const list = removedByObj.get(tr.object_id) || [];
        list.push(tr);
        removedByObj.set(tr.object_id, list);
    }
    for (const [objectId, list] of removedByObj.entries()) {
        const stillOpen = memory.custody_transfers.some(
            (tr) => tr.object_id === objectId && tr.valid_until_coord === null
        );
        if (stillOpen) continue;
        const earliest = list.sort((a, b) => compareSceneCoordinates(a.valid_from_coord, b.valid_from_coord))[0];
        const ent = memory.entities[objectId];
        if (ent && ent.primitive === 'object') {
            ent.attached_to = earliest.from_holder_id ?? null;
        }
    }
}

function shiftCoordInSeq(
    coord: string | null | undefined,
    seqNum: number,
    deletedSceneNum: number
): string | null | undefined {
    if (!coord || coord === '0.0' || !coord.includes('.')) return coord;
    const m = /^(\d+)\.(\d+)$/.exec(coord.trim());
    if (!m) return coord;
    const sq = parseInt(m[1], 10);
    const sc = parseInt(m[2], 10);
    if (sq === seqNum && sc > deletedSceneNum) {
        return formatSceneCoord(sq, sc - 1);
    }
    return coord;
}

/**
 * Exact single-scene rollback (`=== sceneCoord`) for idempotent scene re-archiving.
 * Leaves later scenes (`> sceneCoord`) intact.
 */
export function rollbackMemoryForSingleScene(
    story: RollbackableStory,
    sceneCoord: string
): void {
    if (!story || !sceneCoord || sceneCoord === '0.0') return;
    const isSame = (coord: string | null | undefined): boolean =>
        Boolean(coord) &&
        coord !== '0.0' &&
        compareSceneCoordinates(coord, sceneCoord, story) === 0;

    const memory = story.memory;
    if (memory) {
        memory.state_slots = memory.state_slots.filter((s) => !isSame(s.created_coord));
        for (const s of memory.state_slots) {
            if (isSame(s.valid_until_coord)) {
                s.valid_until_coord = null;
                s.superseded_by_id = null;
            }
        }
        memory.pinned_flags = memory.pinned_flags.filter((f) => !isSame(f.created_coord));
        for (const f of memory.pinned_flags) {
            if (isSame(f.resolved_at_coord)) f.resolved_at_coord = null;
        }
        memory.canon_entries = memory.canon_entries.filter(
            (c) => !(c.authority === 'prose_derived' && isSame(c.created_coord))
        );
        memory.scene_handoffs = memory.scene_handoffs.filter((h) => !isSame(h.coord));
        revertCustodyTransfers(memory, isSame);
        revertAliasRecords(memory, isSame);
        rebuildActiveHeads(memory);
        recomputeWorldClock(memory, story);
    }

    if (story.epistemic_graph && typeof story.epistemic_graph === 'object') {
        rollbackEpistemicStateForScene(story.epistemic_graph as EpistemicGraph, sceneCoord);
    }
}

/**
 * Exact single-sequence rollback (`parseSceneCoordinates(coord).sequence === seqNum`)
 * for in-place sequence re-weaving. Leaves earlier (`< seqNum`) and later (`> seqNum`)
 * sequences intact.
 */
export function rollbackMemoryForSequence(
    story: RollbackableStory,
    seqNum: number
): void {
    if (!story || !Number.isFinite(seqNum) || seqNum < 1) return;
    const isInSeq = (coord: string | null | undefined): boolean => {
        if (!coord || coord === '0.0') return false;
        return parseSceneCoordinates(coord, story).sequence === seqNum;
    };

    const memory = story.memory;
    if (memory) {
        memory.state_slots = memory.state_slots.filter((s) => !isInSeq(s.created_coord));
        for (const s of memory.state_slots) {
            if (isInSeq(s.valid_until_coord)) {
                s.valid_until_coord = null;
                s.superseded_by_id = null;
            }
        }
        memory.pinned_flags = memory.pinned_flags.filter((f) => !isInSeq(f.created_coord));
        for (const f of memory.pinned_flags) {
            if (isInSeq(f.resolved_at_coord)) f.resolved_at_coord = null;
        }
        memory.canon_entries = memory.canon_entries.filter(
            (c) => !(c.authority === 'prose_derived' && isInSeq(c.created_coord))
        );
        memory.scene_handoffs = memory.scene_handoffs.filter((h) => !isInSeq(h.coord));
        revertCustodyTransfers(memory, isInSeq);
        revertAliasRecords(memory, isInSeq);
        for (const [id, ent] of Object.entries(memory.entities)) {
            if (
                ent.primitive !== 'world' &&
                ent.primitive !== 'character_ref' &&
                isInSeq(ent.created_coord)
            ) {
                delete memory.entities[id];
            }
        }
        rebuildActiveHeads(memory);
        recomputeWorldClock(memory, story);
    }

    if (story.epistemic_graph && typeof story.epistemic_graph === 'object') {
        rollbackEpistemicStateForSequence(story.epistemic_graph as EpistemicGraph, seqNum, story);
    }
}

/**
 * Timeline-truncating rollback (`>= sceneCoord`) for editorial rewrites and stage resets.
 * Truncates `story.memory` and `story.epistemic_graph` atomically using chronological comparison.
 */
export function truncateMemoryFromCoord(
    story: RollbackableStory,
    sceneCoord: string
): void {
    if (!story || !sceneCoord || sceneCoord === '0.0') return;
    const isAtOrAfter = (coord: string | null | undefined): boolean =>
        Boolean(coord) &&
        coord !== '0.0' &&
        compareSceneCoordinates(coord, sceneCoord, story) >= 0;

    const memory = story.memory;
    if (memory) {
        memory.state_slots = memory.state_slots.filter((s) => !isAtOrAfter(s.created_coord));
        for (const s of memory.state_slots) {
            if (isAtOrAfter(s.valid_until_coord)) {
                s.valid_until_coord = null;
                s.superseded_by_id = null;
            }
        }
        memory.pinned_flags = memory.pinned_flags.filter((f) => !isAtOrAfter(f.created_coord));
        for (const f of memory.pinned_flags) {
            if (isAtOrAfter(f.resolved_at_coord)) f.resolved_at_coord = null;
        }
        memory.canon_entries = memory.canon_entries.filter(
            (c) => !(c.authority === 'prose_derived' && isAtOrAfter(c.created_coord))
        );
        memory.scene_handoffs = memory.scene_handoffs.filter((h) => !isAtOrAfter(h.coord));
        revertCustodyTransfers(memory, isAtOrAfter);
        revertAliasRecords(memory, isAtOrAfter);

        for (const [id, ent] of Object.entries(memory.entities)) {
            if (
                ent.primitive !== 'world' &&
                ent.primitive !== 'character_ref' &&
                isAtOrAfter(ent.created_coord)
            ) {
                delete memory.entities[id];
            }
        }

        rebuildActiveHeads(memory);
        recomputeWorldClock(memory, story);
    }

    if (story.epistemic_graph && typeof story.epistemic_graph === 'object') {
        truncateEpistemicStateFromCoord(story.epistemic_graph as EpistemicGraph, sceneCoord, story);
    }
}

/**
 * Handles deletion of a single scene (`seqIdx`, `deletedSceneIdx`): drops that scene's own
 * records and shifts later scenes in the same sequence down by 1 (`1.3 -> 1.2`) across
 * `story.memory` and `story.epistemic_graph`.
 */
export function shiftMemoryCoordsAfterSceneDelete(
    story: RollbackableStory,
    seqIdx: number,
    deletedSceneIdx: number
): void {
    const seqs = Array.isArray(story.sequences) ? story.sequences : [];
    const seqNum = Number(seqs[seqIdx]?.number || seqIdx + 1) || 1;
    const deletedSceneNum = deletedSceneIdx + 1;
    const deletedCoord = formatSceneCoord(seqNum, deletedSceneNum);

    rollbackMemoryForSingleScene(story, deletedCoord);

    const memory = story.memory;
    if (memory) {
        const shift = (c: string | null | undefined): string | null => {
            const next = shiftCoordInSeq(c, seqNum, deletedSceneNum);
            return next ?? null;
        };
        for (const s of memory.state_slots) {
            s.created_coord = shift(s.created_coord) || s.created_coord;
            s.valid_from_coord = shift(s.valid_from_coord) || s.valid_from_coord;
            if (s.valid_until_coord) s.valid_until_coord = shift(s.valid_until_coord);
        }
        for (const f of memory.pinned_flags) {
            f.created_coord = shift(f.created_coord) || f.created_coord;
            if (f.resolved_at_coord) f.resolved_at_coord = shift(f.resolved_at_coord);
        }
        for (const c of memory.canon_entries) {
            c.created_coord = shift(c.created_coord) || c.created_coord;
            if (c.valid_from_coord) c.valid_from_coord = shift(c.valid_from_coord) || c.valid_from_coord;
        }
        for (const h of memory.scene_handoffs) {
            h.coord = shift(h.coord) || h.coord;
        }
        for (const tr of memory.custody_transfers || []) {
            tr.created_coord = shift(tr.created_coord) || tr.created_coord;
            tr.valid_from_coord = shift(tr.valid_from_coord) || tr.valid_from_coord;
            if (tr.valid_until_coord) tr.valid_until_coord = shift(tr.valid_until_coord);
        }
        for (const al of memory.alias_records || []) {
            al.created_coord = shift(al.created_coord) || al.created_coord;
        }
        for (const ent of Object.values(memory.entities)) {
            ent.created_coord = shift(ent.created_coord) || ent.created_coord;
        }
        rebuildActiveHeads(memory);
        rebuildAttachedToHeads(memory);
        recomputeWorldClock(memory, story);
    }

    const graph = story.epistemic_graph as EpistemicGraph | null | undefined;
    if (graph && typeof graph === 'object') {
        const shiftStr = (c: string | null | undefined): string | null => {
            if (!c) return null;
            return shiftCoordInSeq(c, seqNum, deletedSceneNum) ?? null;
        };
        if (graph.propositions) {
            for (const p of Object.values(graph.propositions)) {
                if (!p) continue;
                p.world_valid_from_scene = shiftStr(p.world_valid_from_scene) || p.world_valid_from_scene;
                if (p.world_valid_to_scene) p.world_valid_to_scene = shiftStr(p.world_valid_to_scene);
            }
        }
        for (const e of graph.holds_belief_edges || []) {
            e.acquired_at_scene = shiftStr(e.acquired_at_scene) || e.acquired_at_scene;
            if (e.invalidated_at_scene) e.invalidated_at_scene = shiftStr(e.invalidated_at_scene);
        }
        for (const se of graph.second_order_edges || []) {
            se.acquired_at_scene = shiftStr(se.acquired_at_scene) || se.acquired_at_scene;
            if (se.invalidated_at_scene) se.invalidated_at_scene = shiftStr(se.invalidated_at_scene);
        }
        void parseSceneCoordinates;
    }
}

/** Alias for editorial and stage rollback callers. */
export const rollbackUnifiedMemoryAtCoord = truncateMemoryFromCoord;

export { resetMemoryToBaseline } from './baselineReset';
