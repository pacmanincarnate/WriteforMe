/**
 * @module domain/memory/rollbackEngine
 * Atomic bi-temporal rollback across `story.memory` (state slots, pinned flags,
 * prose-derived canon, scene handoffs, world clock) and `story.epistemic_graph`.
 *
 * Uses `compareSceneCoordinates()` exclusively so `"10.1" > "2.1"` holds.
 */

import {
    rollbackEpistemicStateForScene,
    truncateEpistemicStateFromCoord
} from '@/domain/continuity/epistemicGraphTransitions';
import type { EpistemicGraph } from '@/domain/continuity/epistemicGraphTypes';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type { UnifiedStoryMemory } from '@/types/memory';
import { rebuildActiveHeads } from './stateStore';

export interface RollbackableStory extends ContinuityStoryState {
    memory?: UnifiedStoryMemory;
    epistemic_graph?: Record<string, unknown> | null;
}

function recomputeWorldClock(memory: UnifiedStoryMemory, storyState: ContinuityStoryState): void {
    let bestCoord = '0.0';
    let bestDay = 0;

    for (const handoff of memory.scene_handoffs) {
        if (compareSceneCoordinates(handoff.coord, bestCoord, storyState) >= 0) {
            bestCoord = handoff.coord;
            bestDay = handoff.story_day;
        }
    }
    for (const slot of memory.state_slots) {
        if (compareSceneCoordinates(slot.created_coord, bestCoord, storyState) > 0) {
            bestCoord = slot.created_coord;
            bestDay = Math.max(bestDay, slot.valid_from_day);
        }
    }
    memory.world_clock = { story_day: bestDay, last_coord: bestCoord };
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
        rebuildActiveHeads(memory);
        recomputeWorldClock(memory, story);
    }

    if (story.epistemic_graph && typeof story.epistemic_graph === 'object') {
        rollbackEpistemicStateForScene(story.epistemic_graph as EpistemicGraph, sceneCoord);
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

/** Alias for editorial and stage rollback callers. */
export const rollbackUnifiedMemoryAtCoord = truncateMemoryFromCoord;

/**
 * Resets all prose-derived state/canon while preserving `user_canon`, `world_main`,
 * and surviving `character_ref` entities (used by full stage resets like `prose`/`acts`).
 */
export function resetMemoryToBaseline(
    memory: UnifiedStoryMemory | undefined,
    survivingCast: ReadonlyArray<{ id?: string; name?: string }> = []
): UnifiedStoryMemory {
    const baseEntities: UnifiedStoryMemory['entities'] = {};
    const worldEnt = memory?.entities?.world_main;
    baseEntities.world_main = worldEnt || {
        id: 'world_main',
        primitive: 'world',
        subtype: 'global',
        canonical_name: 'World',
        aliases: [],
        created_coord: '0.0',
        merged_into_id: null
    };

    const survivingNames = new Set(
        survivingCast.map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean)
    );
    const survivingIds = new Set(
        survivingCast.map((c) => String(c.id || '').trim().toLowerCase()).filter(Boolean)
    );

    if (memory?.entities) {
        for (const [id, ent] of Object.entries(memory.entities)) {
            if (id === 'world_main') continue;
            if (ent.primitive === 'character_ref') {
                if (
                    survivingCast.length === 0 ||
                    survivingIds.has(id.toLowerCase()) ||
                    survivingNames.has(ent.canonical_name.toLowerCase())
                ) {
                    baseEntities[id] = { ...ent };
                }
            } else if (ent.created_coord === '0.0') {
                baseEntities[id] = { ...ent };
            }
        }
    }

    const keptCanon = (memory?.canon_entries || [])
        .filter((c) => c.authority === 'user_canon')
        .map((c) => ({ ...c, entity_ids: [...c.entity_ids] }));

    return {
        version: 1,
        entities: baseEntities,
        active_heads: {},
        state_slots: [],
        pinned_flags: [],
        canon_entries: keptCanon,
        scene_handoffs: [],
        world_clock: { story_day: 0, last_coord: '0.0' }
    };
}
