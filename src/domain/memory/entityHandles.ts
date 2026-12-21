/**
 * @module domain/memory/entityHandles
 * Deterministic short prompt handles for `character_ref` entities (e.g. `C1`, `C2`, `C7`)
 * so LLM extraction never has to reproduce internal/timestamped `char_c_dyn_*` IDs.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import type { TrackedEntity, UnifiedStoryMemory } from '@/types/memory';

export interface EntityHandleTable {
    idToHandle: Map<string, string>;
    handleToId: Map<string, string>;
}

const SIMPLE_CHAR_HANDLE_RX = /^char_c(\d+)$/i;

function followMerged(memory: UnifiedStoryMemory, entityId: string): string {
    let cur = entityId;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
        seen.add(cur);
        const ent = memory.entities[cur];
        if (!ent || !ent.merged_into_id) return cur;
        cur = ent.merged_into_id;
    }
    return cur;
}

/** Builds a stable bidirectional handle map for the entities shown in `<known_entities>`. */
export function buildEntityHandleTable(
    memory: UnifiedStoryMemory,
    entities: readonly TrackedEntity[]
): EntityHandleTable {
    const idToHandle = new Map<string, string>();
    const handleToId = new Map<string, string>();
    const usedHandles = new Set<string>();

    const register = (entityId: string, handle: string) => {
        idToHandle.set(entityId, handle);
        handleToId.set(handle.toLowerCase(), entityId);
        usedHandles.add(handle.toLowerCase());
    };

    if (memory.entities[WORLD_SINGLETON_ID]) {
        register(WORLD_SINGLETON_ID, WORLD_SINGLETON_ID);
    }

    const chars = entities
        .filter((e) => !e.merged_into_id && e.primitive === 'character_ref')
        .sort((a, b) => a.created_coord.localeCompare(b.created_coord) || a.id.localeCompare(b.id));

    // Pass 1: preserve intuitive `char_c1` -> `C1` handles when available.
    for (const c of chars) {
        const m = SIMPLE_CHAR_HANDLE_RX.exec(c.id);
        if (!m) continue;
        const candidate = `C${parseInt(m[1], 10)}`;
        if (!usedHandles.has(candidate.toLowerCase())) {
            register(c.id, candidate);
        }
    }

    // Pass 2: assign compact sequential `C<n>` handles to dynamic/timestamped cast IDs.
    let nextNum = 1;
    for (const c of chars) {
        if (idToHandle.has(c.id)) continue;
        while (usedHandles.has(`c${nextNum}`)) nextNum++;
        register(c.id, `C${nextNum}`);
        nextNum++;
    }

    return { idToHandle, handleToId };
}

/** Returns the short prompt handle for `entityId` if mapped, else the raw ID. */
export function formatEntityHandle(table: EntityHandleTable, entityId: string): string {
    return table.idToHandle.get(entityId) || entityId;
}

/**
 * Resolves a prompt handle (`C7`), exact entity ID, relaxed `char_`/`char_c_` ID typo
 * (e.g. `char_dyn_megan` -> `char_c_dyn_megan`), or canonical name/alias to a live ID.
 */
export function resolveHandleOrEntityId(
    memory: UnifiedStoryMemory,
    rawId: string | null | undefined,
    handleTable?: EntityHandleTable | null
): string | null {
    const raw = String(rawId || '').trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();

    if (handleTable?.handleToId.has(lower)) {
        return followMerged(memory, handleTable.handleToId.get(lower)!);
    }
    if (memory.entities[raw]) {
        return followMerged(memory, raw);
    }
    if (lower.startsWith('char_') && !lower.startsWith('char_c_')) {
        const repaired = `char_c_${lower.slice(5)}`;
        if (memory.entities[repaired] && !memory.entities[repaired].merged_into_id) {
            return followMerged(memory, repaired);
        }
    }
    const byName = Object.values(memory.entities).find(
        (e) =>
            !e.merged_into_id &&
            (e.canonical_name.toLowerCase() === lower ||
                e.aliases.some((a) => a.toLowerCase() === lower))
    );
    return byName ? followMerged(memory, byName.id) : null;
}
