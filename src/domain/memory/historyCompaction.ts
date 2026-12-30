/**
 * @module domain/memory/historyCompaction
 * Fast structural cloning and threshold-gated compaction of closed `state_slots`,
 * resolved `pinned_flags`, and old `scene_handoffs` while preserving recent rollback
 * windows, active heads, `user_canon`, and flashback `custody_transfers`.
 */

import { parseSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type { UnifiedStoryMemory } from '@/types/memory';

/** Structural clone of `UnifiedStoryMemory` avoiding full `JSON.stringify` overhead in commits. */
export function cloneUnifiedMemory(memory: UnifiedStoryMemory): UnifiedStoryMemory {
    const entities: UnifiedStoryMemory['entities'] = {};
    for (const [id, ent] of Object.entries(memory.entities)) {
        entities[id] = {
            ...ent,
            aliases: [...ent.aliases],
            ...(ent.connects_place_ids ? { connects_place_ids: [...ent.connects_place_ids] } : {})
        };
    }
    return {
        version: 1,
        entities,
        active_heads: { ...memory.active_heads },
        state_slots: memory.state_slots.map((s) => ({ ...s })),
        pinned_flags: memory.pinned_flags.map((f) => ({ ...f })),
        canon_entries: memory.canon_entries.map((c) => ({
            ...c,
            entity_ids: [...c.entity_ids],
            ...(c.chronology ? { chronology: { ...c.chronology } } : {})
        })),
        scene_handoffs: memory.scene_handoffs.map((h) => ({ ...h, bullets: [...h.bullets] })),
        ...(memory.custody_transfers
            ? { custody_transfers: memory.custody_transfers.map((t) => ({ ...t })) }
            : {}),
        ...(memory.alias_records
            ? { alias_records: memory.alias_records.map((a) => ({ ...a })) }
            : {}),
        ...(memory.selected_slot_keys ? { selected_slot_keys: [...memory.selected_slot_keys] } : {}),
        world_clock: { ...memory.world_clock }
    };
}

export interface CompactMemoryOptions {
    minClosedRecords?: number;
    keepRecentSequences?: number;
}

export interface CompactMemoryResult {
    compacted: boolean;
    removedSlots: number;
    removedFlags: number;
    removedHandoffs: number;
}

/**
 * Threshold-gated compaction: runs only when closed/resolved records exceed `minClosedRecords`
 * (default 400). Always retains open/active heads, `user_canon`, `custody_transfers`, and
 * the most recent `keepRecentSequences` sequences for rewrites/rollbacks.
 */
export function compactMemoryHistory(
    memory: UnifiedStoryMemory,
    storyState: ContinuityStoryState = {},
    options: CompactMemoryOptions = {}
): CompactMemoryResult {
    const minClosed = options.minClosedRecords ?? 400;
    const keepSeqs = options.keepRecentSequences ?? 2;

    const closedSlots = memory.state_slots.filter((s) => s.valid_until_coord !== null).length;
    const closedFlags = memory.pinned_flags.filter((f) => f.resolved_at_coord !== null).length;
    const currentSeq = parseSceneCoordinates(memory.world_clock.last_coord || '0.0', storyState).sequence || 0;
    const cutoffSeq = Math.max(1, currentSeq - keepSeqs);

    const oldHandoffs = memory.scene_handoffs.filter(
        (h) => (parseSceneCoordinates(h.coord, storyState).sequence || 0) < cutoffSeq
    ).length;

    if (closedSlots + closedFlags + oldHandoffs <= minClosed) {
        return { compacted: false, removedSlots: 0, removedFlags: 0, removedHandoffs: 0 };
    }

    const beforeSlots = memory.state_slots.length;
    memory.state_slots = memory.state_slots.filter((s) => {
        if (s.valid_until_coord === null) return true;
        return (parseSceneCoordinates(s.valid_until_coord, storyState).sequence || 0) >= cutoffSeq;
    });

    const beforeFlags = memory.pinned_flags.length;
    memory.pinned_flags = memory.pinned_flags.filter((f) => {
        if (f.resolved_at_coord === null) return true;
        return (parseSceneCoordinates(f.resolved_at_coord, storyState).sequence || 0) >= cutoffSeq;
    });

    const beforeHandoffs = memory.scene_handoffs.length;
    memory.scene_handoffs = memory.scene_handoffs.filter(
        (h) => (parseSceneCoordinates(h.coord, storyState).sequence || 0) >= cutoffSeq
    );

    return {
        compacted: true,
        removedSlots: beforeSlots - memory.state_slots.length,
        removedFlags: beforeFlags - memory.pinned_flags.length,
        removedHandoffs: beforeHandoffs - memory.scene_handoffs.length
    };
}
