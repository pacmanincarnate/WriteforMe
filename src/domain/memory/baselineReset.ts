/**
 * @module domain/memory/baselineReset
 * Full baseline reset for `UnifiedStoryMemory` (used by stage resets like `prose`/`scenes`/`acts`).
 * Reverts prose-time alias records, custody transfers, entity pointers, and `user_canon` counters.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { UnifiedStoryMemory } from '@/types/memory';
import { rebuildActiveHeads } from './stateStore';

/**
 * Resets all prose-derived state/canon while preserving `user_canon`, `world_main`,
 * `'0.0'` baseline entities/slots, and surviving `character_ref` entities.
 */
export function resetMemoryToBaseline(
    memory: UnifiedStoryMemory | undefined,
    survivingCast: ReadonlyArray<{ id?: string; name?: string; aliases?: string[] }> = []
): UnifiedStoryMemory {
    const baseEntities: UnifiedStoryMemory['entities'] = {};
    const worldEnt = memory?.entities?.world_main;
    baseEntities.world_main = worldEnt
        ? {
              ...worldEnt,
              aliases: Array.isArray(worldEnt.aliases) ? [...worldEnt.aliases] : [],
              merged_into_id: null
          }
        : {
              id: 'world_main',
              primitive: 'world',
              subtype: 'global',
              canonical_name: 'World',
              aliases: [],
              created_coord: '0.0',
              merged_into_id: null
          };

    const proseAliasesByEntity = new Map<string, Set<string>>();
    for (const rec of memory?.alias_records || []) {
        if (!rec || !rec.alias || rec.created_coord === '0.0') continue;
        const set = proseAliasesByEntity.get(rec.entity_id) || new Set<string>();
        set.add(rec.alias.trim().toLowerCase());
        proseAliasesByEntity.set(rec.entity_id, set);
    }

    const earliestProseTransferByObject = new Map<
        string,
        { from_holder_id: string | null; valid_from_coord: string }
    >();
    for (const tr of memory?.custody_transfers || []) {
        if (!tr || tr.created_coord === '0.0') continue;
        const prev = earliestProseTransferByObject.get(tr.object_id);
        if (!prev || compareSceneCoordinates(tr.valid_from_coord, prev.valid_from_coord) < 0) {
            earliestProseTransferByObject.set(tr.object_id, {
                from_holder_id: tr.from_holder_id ?? null,
                valid_from_coord: tr.valid_from_coord
            });
        }
    }

    const castById = new Map<string, { id?: string; name?: string; aliases?: string[] }>();
    const castByName = new Map<string, { id?: string; name?: string; aliases?: string[] }>();
    for (const c of survivingCast) {
        if (c.id) castById.set(String(c.id).trim().toLowerCase(), c);
        if (c.name) castByName.set(String(c.name).trim().toLowerCase(), c);
    }

    if (memory?.entities) {
        for (const [id, ent] of Object.entries(memory.entities)) {
            if (id === 'world_main') continue;
            const isSurvivingChar =
                ent.primitive === 'character_ref' &&
                (survivingCast.length === 0 ||
                    castById.has(id.toLowerCase()) ||
                    castByName.has(ent.canonical_name.toLowerCase()));
            const isBaselineEntity = ent.created_coord === '0.0';
            if (!isSurvivingChar && !isBaselineEntity) continue;

            const proseAliases = proseAliasesByEntity.get(id);
            const matchedCast =
                isSurvivingChar && survivingCast.length > 0
                    ? castById.get(id.toLowerCase()) || castByName.get(ent.canonical_name.toLowerCase())
                    : undefined;
            const rawAliases =
                matchedCast && Array.isArray(matchedCast.aliases)
                    ? [...matchedCast.aliases]
                    : Array.isArray(ent.aliases)
                      ? [...ent.aliases]
                      : [];
            const cleanedAliases = proseAliases
                ? rawAliases.filter((a) => !proseAliases.has(String(a || '').trim().toLowerCase()))
                : rawAliases;

            const cloned: UnifiedStoryMemory['entities'][string] = {
                ...ent,
                aliases: cleanedAliases,
                merged_into_id: null,
                ...(Array.isArray(ent.connects_place_ids)
                    ? { connects_place_ids: [...ent.connects_place_ids] }
                    : {})
            };
            delete cloned.last_touched_coord;
            if (cloned.primitive === 'object' && earliestProseTransferByObject.has(id)) {
                cloned.attached_to = earliestProseTransferByObject.get(id)!.from_holder_id;
            }
            baseEntities[id] = cloned;
        }
    }

    for (const ent of Object.values(baseEntities)) {
        if (ent.parent_place_id && !baseEntities[ent.parent_place_id]) {
            ent.parent_place_id = null;
        }
        if (ent.attached_to && !baseEntities[ent.attached_to]) {
            ent.attached_to = null;
        }
        if (Array.isArray(ent.connects_place_ids)) {
            ent.connects_place_ids = ent.connects_place_ids.filter((pid) => Boolean(baseEntities[pid]));
        }
    }

    const keptCanon = (memory?.canon_entries || [])
        .filter((c) => c.authority === 'user_canon')
        .map((c) => {
            const validEntityIds = (Array.isArray(c.entity_ids) ? c.entity_ids : []).filter((eid) =>
                Boolean(baseEntities[eid])
            );
            const cleaned = {
                ...c,
                status: 'active' as const,
                entity_ids: validEntityIds.length > 0 ? validEntityIds : [WORLD_SINGLETON_ID],
                ...(c.primary_entity_id
                    ? {
                          primary_entity_id: baseEntities[c.primary_entity_id]
                              ? c.primary_entity_id
                              : WORLD_SINGLETON_ID
                      }
                    : {})
            };
            delete cleaned.times_injected;
            delete cleaned.times_referenced;
            delete cleaned.last_used_coord;
            return cleaned;
        });

    const baselineSlots = (memory?.state_slots || [])
        .filter((s) => s && s.created_coord === '0.0' && Boolean(baseEntities[s.entity_id]))
        .map((s) => ({
            ...s,
            valid_until_coord: null,
            superseded_by_id: null
        }));

    const baselineAliasRecords = (memory?.alias_records || []).filter(
        (rec) => rec && rec.created_coord === '0.0' && Boolean(baseEntities[rec.entity_id])
    );

    const nextMemory: UnifiedStoryMemory = {
        version: 1,
        entities: baseEntities,
        active_heads: {},
        state_slots: baselineSlots,
        pinned_flags: [],
        canon_entries: keptCanon,
        scene_handoffs: [],
        ...(baselineAliasRecords.length > 0 ? { alias_records: baselineAliasRecords } : {}),
        ...(Array.isArray(memory?.selected_slot_keys) && memory.selected_slot_keys.length > 0
            ? { selected_slot_keys: [...memory.selected_slot_keys] }
            : {}),
        world_clock: { story_day: 0, last_coord: '0.0' }
    };
    if (baselineSlots.length > 0) {
        rebuildActiveHeads(nextMemory);
    }
    return nextMemory;
}
