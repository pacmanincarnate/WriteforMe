/**
 * @module domain/memory/entityCollisionGuard
 * Deterministic entity collision guard and zero-LLM sequence-boundary duplicate merge sweep.
 */

import { MEMORY_LIMITS } from '@/config/entityRegistry';
import type { EntityCandidateInput, TrackedEntity, UnifiedStoryMemory } from '@/types/memory';
import {
    GENERIC_NON_UNIQUE_ALIASES,
    PLACE_INTERIOR_CONTAINMENT_SUBTYPES,
    addAliasUnique,
    extractLeadingNamedPossessiveOwner,
    hasConflictingNamedOwner,
    isAliasTakenByOtherEntity,
    isCompatibleObjectCore,
    isCompatiblePlacePhrase,
    isParentCompatibleForPlaceMerge,
    makePrefixedEntityId,
    normalizeEntityName,
    sameContext,
    sanitizeEntitySubtype,
    tokenJaccard,
    mergeQualifiers,
    type NormalizedEntityName
} from './entityNameHelpers';
import { ownerIdToSlug, resolveOwnerEntityByName } from './entityRegularizer';

export {
    formatEntityDisplayLabel,
    hasConflictingStreetNumber,
    isAcceptableEntityAlias,
    isAliasTakenByOtherEntity,
    makePrefixedEntityId,
    mergeQualifiers,
    normalizeEntityName,
    sanitizeEntitySubtype,
    stripObjectLocationSuffix,
    type NormalizedEntityName
} from './entityNameHelpers';

/** Follows `merged_into_id` chains safely (cycle-guarded) to the surviving entity ID. */
export function followMergedEntityId(memory: UnifiedStoryMemory, entityId: string): string {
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

export interface ResolveOrCreateResult {
    entity: TrackedEntity | null;
    created: boolean;
    id: string | null;
}

function matchesHeadNoun(aNorm: NormalizedEntityName, bNorm: NormalizedEntityName): boolean {
    if (!aNorm.headNounKey || aNorm.headNounKey !== bNorm.headNounKey) return false;
    if (aNorm.tokens.length <= 1 || bNorm.tokens.length <= 1) return true;
    return tokenJaccard(aNorm.tokens, bNorm.tokens) >= 0.45;
}

/**
 * Resolves a candidate entity against existing IDs, canonical names, aliases, and
 * same-context / phrase collisions before creating a new prefixed entity.
 */
export function resolveOrCreateEntity(
    memory: UnifiedStoryMemory,
    candidate: EntityCandidateInput,
    coord: string,
    options: { createdThisScene?: number; maxCreations?: number } = {}
): ResolveOrCreateResult {
    const name = String(candidate.canonical_name || '').trim();
    if (!name && !candidate.id) return { entity: null, created: false, id: null };

    if (candidate.id && memory.entities[candidate.id]) {
        const realId = followMergedEntityId(memory, candidate.id);
        const existing = memory.entities[realId];
        if (existing) {
            if (name) addAliasUnique(existing, name);
            (candidate.aliases || []).forEach((al) => addAliasUnique(existing, al));
            return { entity: existing, created: false, id: realId };
        }
    }

    const norm = normalizeEntityName(name);
    const rawParentId = candidate.parent_place_id
        ? followMergedEntityId(memory, candidate.parent_place_id)
        : null;
    const parentId =
        rawParentId && memory.entities[rawParentId]?.primitive === 'place' ? rawParentId : null;
    const holderId = candidate.attached_to
        ? followMergedEntityId(memory, candidate.attached_to)
        : null;
    const explicitOwnerId = candidate.owner_id
        ? followMergedEntityId(memory, candidate.owner_id)
        : null;
    const candOwner = extractLeadingNamedPossessiveOwner(name);
    const resolvedOwnerId =
        explicitOwnerId && memory.entities[explicitOwnerId]
            ? explicitOwnerId
            : candidate.primitive === 'object' && candOwner
              ? resolveOwnerEntityByName(memory, candOwner)
              : null;

    const liveEntities = Object.values(memory.entities).filter((e) => !e.merged_into_id);
    const isCharacterHolder = (id: string | null | undefined): boolean =>
        Boolean(id && memory.entities[id]?.primitive === 'character_ref');
    const ownersConflict = (e: TrackedEntity): boolean => {
        if (resolvedOwnerId && e.owner_id && resolvedOwnerId !== followMergedEntityId(memory, e.owner_id)) {
            return true;
        }
        return (
            hasConflictingNamedOwner(e.canonical_name, name) ||
            (Boolean(candOwner) && e.aliases.some((al) => hasConflictingNamedOwner(al, name)))
        );
    };
    const ownerMatchesEntity = (e: TrackedEntity): boolean => {
        const existingOwnerId = e.owner_id ? followMergedEntityId(memory, e.owner_id) : null;
        if (resolvedOwnerId && existingOwnerId) return resolvedOwnerId === existingOwnerId;
        const existingOwnerName = extractLeadingNamedPossessiveOwner(e.canonical_name);
        if (candOwner && existingOwnerName) return candOwner === existingOwnerName;
        if (resolvedOwnerId && existingOwnerName) {
            return resolveOwnerEntityByName(memory, existingOwnerName) === resolvedOwnerId;
        }
        if (candOwner && existingOwnerId) {
            return resolveOwnerEntityByName(memory, candOwner) === existingOwnerId;
        }
        return false;
    };
    const enrichMatch = (target: TrackedEntity) => {
        addAliasUnique(target, name);
        (candidate.aliases || []).forEach((al) => addAliasUnique(target, al));
        if (!target.parent_place_id && parentId) target.parent_place_id = parentId;
        if (!target.attached_to && holderId) target.attached_to = holderId;
        if (!target.owner_id && resolvedOwnerId) target.owner_id = resolvedOwnerId;
        if (candidate.qualifiers) target.qualifiers = mergeQualifiers(target.qualifiers, candidate.qualifiers);
    };

    // 1. Exact normalized canonical name or alias match (never collapse distinct owners).
    const exactMatch = liveEntities.find((e) => {
        if (e.primitive !== candidate.primitive || ownersConflict(e)) return false;
        const existingOwner = extractLeadingNamedPossessiveOwner(e.canonical_name);
        const hasCandidateOwner = Boolean(candOwner || resolvedOwnerId);
        const hasExistingOwner = Boolean(existingOwner || e.owner_id);
        if (candidate.primitive === 'object') {
            if (
                isCharacterHolder(e.attached_to) &&
                isCharacterHolder(holderId) &&
                e.attached_to !== holderId &&
                !ownerMatchesEntity(e)
            ) {
                return false;
            }
            // Do not collapse a named/explicitly owned object into an unowned alias (e.g. "Darren's phone" vs "the phone").
            if (hasCandidateOwner && !ownerMatchesEntity(e)) {
                const sameOwnedAlias = e.aliases.some(
                    (al) =>
                        Boolean(candOwner) &&
                        extractLeadingNamedPossessiveOwner(al) === candOwner &&
                        normalizeEntityName(al).fullKey === norm.fullKey &&
                        Boolean(norm.fullKey)
                );
                if (!sameOwnedAlias) return false;
            }
            if (!hasCandidateOwner && hasExistingOwner && !e.owner_id) {
                // Allow unowned bare reference only if caller didn't supply a conflicting character holder.
            }
        }
        const cNorm = normalizeEntityName(e.canonical_name);
        if (cNorm.fullKey && cNorm.fullKey === norm.fullKey) return true;
        return e.aliases.some(
            (al) =>
                !hasConflictingNamedOwner(al, name) &&
                normalizeEntityName(al).fullKey === norm.fullKey &&
                Boolean(norm.fullKey)
        );
    });
    if (exactMatch) {
        enrichMatch(exactMatch);
        return { entity: exactMatch, created: false, id: exactMatch.id };
    }

    // 2. Same-context head-noun guard plus cross-context multi-token phrase dedup.
    if (candidate.primitive !== 'character_ref' && candidate.primitive !== 'world' && norm.headNounKey.length >= 3) {
        const collision = liveEntities.find((e) => {
            if (e.primitive !== candidate.primitive || ownersConflict(e)) return false;
            const eNorm = normalizeEntityName(e.canonical_name);
            const hasCandidateOwner = Boolean(candOwner || resolvedOwnerId);
            if (candidate.primitive === 'object' && hasCandidateOwner && !ownerMatchesEntity(e)) {
                return false;
            }
            if (
                candidate.primitive === 'place' &&
                isParentCompatibleForPlaceMerge(e.parent_place_id, parentId) &&
                isCompatiblePlacePhrase(eNorm.tokens, norm.tokens)
            ) {
                return true;
            }
            if (candidate.primitive === 'object' && isCompatibleObjectCore(eNorm.tokens, norm.tokens)) {
                return true;
            }
            if (!sameContext(e, parentId, holderId)) return false;
            if (matchesHeadNoun(eNorm, norm)) return true;
            return e.aliases.some(
                (al) => !hasConflictingNamedOwner(al, name) && matchesHeadNoun(normalizeEntityName(al), norm)
            );
        });
        if (collision) {
            enrichMatch(collision);
            return { entity: collision, created: false, id: collision.id };
        }
    }

    // 3. Enforce per-scene creation cap for non-character entities.
    const cap = options.maxCreations ?? MEMORY_LIMITS.maxEntityCreationsPerScene;
    if (
        candidate.primitive !== 'character_ref' &&
        candidate.primitive !== 'world' &&
        typeof options.createdThisScene === 'number' &&
        options.createdThisScene >= cap
    ) {
        return { entity: null, created: false, id: null };
    }

    const ownerSlug = ownerIdToSlug(memory, resolvedOwnerId);
    let id = candidate.id || makePrefixedEntityId(candidate.primitive, name, ownerSlug);
    if (memory.entities[id]) {
        let suffix = 2;
        while (memory.entities[`${id}_${suffix}`]) suffix++;
        id = `${id}_${suffix}`;
    }

    const created: TrackedEntity = {
        id,
        primitive: candidate.primitive,
        subtype: sanitizeEntitySubtype(candidate.primitive, candidate.subtype),
        canonical_name: name,
        aliases: [],
        parent_place_id: parentId,
        connects_place_ids: candidate.connects_place_ids
            ? candidate.connects_place_ids
                  .map((p) => followMergedEntityId(memory, p))
                  .filter((pid) => memory.entities[pid]?.primitive === 'place')
            : null,
        attached_to: holderId,
        ...(resolvedOwnerId ? { owner_id: resolvedOwnerId } : {}),
        ...(candidate.qualifiers ? { qualifiers: candidate.qualifiers } : {}),
        created_coord: coord || '0.0',
        last_touched_coord: coord || '0.0',
        merged_into_id: null
    };
    (candidate.aliases || []).forEach((al) => addAliasUnique(created, al));
    memory.entities[id] = created;
    return { entity: created, created: true, id };
}

interface RepairableEpistemicGraph {
    entities?: Record<string, { id?: string; [key: string]: unknown }>;
    propositions?: Record<string, { subject_id: string; object_id: string }>;
    holds_belief_edges?: Array<{ holder_id?: string; source_agent_id?: string | null }>;
    second_order_edges?: Array<{ observer_id?: string; target_agent_id?: string }>;
}

/** Repoints all references from `fromId` to `toId` across memory collections and GESM. */
function repointEntityReferences(
    memory: UnifiedStoryMemory,
    fromId: string,
    toId: string,
    epistemicGraph?: RepairableEpistemicGraph | null
): void {
    for (const slot of memory.state_slots) {
        if (slot.entity_id === fromId) slot.entity_id = toId;
    }
    for (const flag of memory.pinned_flags) {
        if (flag.entity_id === fromId) flag.entity_id = toId;
        if (flag.flag_key?.startsWith(`${fromId}::`)) {
            flag.flag_key = `${toId}::${flag.flag_key.slice(fromId.length + 2)}`;
        }
    }
    for (const canon of memory.canon_entries) {
        if (canon.primary_entity_id === fromId) canon.primary_entity_id = toId;
        if (canon.canon_key?.startsWith(`${fromId}::`)) {
            canon.canon_key = `${toId}::${canon.canon_key.slice(fromId.length + 2)}`;
        }
        if (!canon.entity_ids.includes(fromId)) continue;
        canon.entity_ids = Array.from(new Set(canon.entity_ids.map((id) => (id === fromId ? toId : id))));
    }
    for (const ent of Object.values(memory.entities)) {
        if (ent.parent_place_id === fromId) ent.parent_place_id = toId;
        if (ent.attached_to === fromId) ent.attached_to = toId;
        if (ent.owner_id === fromId) ent.owner_id = toId;
        if (Array.isArray(ent.connects_place_ids)) {
            ent.connects_place_ids = ent.connects_place_ids.map((id) => (id === fromId ? toId : id));
        }
    }
    for (const tr of memory.custody_transfers || []) {
        if (tr.object_id === fromId) tr.object_id = toId;
        if (tr.from_holder_id === fromId) tr.from_holder_id = toId;
        if (tr.to_holder_id === fromId) tr.to_holder_id = toId;
    }
    for (const ar of memory.alias_records || []) {
        if (ar.entity_id === fromId) ar.entity_id = toId;
    }
    const nextHeads: Record<string, string> = {};
    for (const slot of memory.state_slots) {
        if (slot.valid_until_coord === null) nextHeads[`${slot.entity_id}::${slot.slot_key}`] = slot.id;
    }
    memory.active_heads = nextHeads;

    if (epistemicGraph?.entities && epistemicGraph.entities[fromId]) {
        if (!epistemicGraph.entities[toId]) {
            epistemicGraph.entities[toId] = { ...epistemicGraph.entities[fromId], id: toId };
        }
        delete epistemicGraph.entities[fromId];
    }
    if (epistemicGraph?.propositions) {
        for (const prop of Object.values(epistemicGraph.propositions)) {
            if (!prop) continue;
            if (prop.subject_id === fromId) prop.subject_id = toId;
            if (prop.object_id === fromId) prop.object_id = toId;
        }
    }
    for (const edge of epistemicGraph?.holds_belief_edges || []) {
        if (!edge) continue;
        if (edge.holder_id === fromId) edge.holder_id = toId;
        if (edge.source_agent_id === fromId) edge.source_agent_id = toId;
    }
    for (const edge of epistemicGraph?.second_order_edges || []) {
        if (!edge) continue;
        if (edge.observer_id === fromId) edge.observer_id = toId;
        if (edge.target_agent_id === fromId) edge.target_agent_id = toId;
    }
}

/**
 * Zero-LLM sequence-boundary sweep: merges duplicate non-character entities including
 * cross-parent interior room pairs and cross-holder multi-token object duplicates.
 */
export function sweepDuplicateEntitiesAtSequenceBoundary(
    memory: UnifiedStoryMemory,
    epistemicGraph?: RepairableEpistemicGraph | null
): Array<{ mergedId: string; survivorId: string }> {
    const merged: Array<{ mergedId: string; survivorId: string }> = [];
    const candidates = Object.values(memory.entities).filter(
        (e) => !e.merged_into_id && e.primitive !== 'character_ref' && e.primitive !== 'world'
    );

    for (let i = 0; i < candidates.length; i++) {
        const a = candidates[i];
        if (a.merged_into_id) continue;
        const aNorm = normalizeEntityName(a.canonical_name);

        for (let j = i + 1; j < candidates.length; j++) {
            const b = candidates[j];
            if (b.merged_into_id || a.primitive !== b.primitive) continue;
            const compatibleSubtype =
                a.subtype === b.subtype ||
                (a.primitive === 'place' &&
                    PLACE_INTERIOR_CONTAINMENT_SUBTYPES.has(a.subtype) &&
                    PLACE_INTERIOR_CONTAINMENT_SUBTYPES.has(b.subtype)) ||
                a.primitive === 'object';
            const conflictingOwnerId =
                a.owner_id &&
                b.owner_id &&
                followMergedEntityId(memory, a.owner_id) !== followMergedEntityId(memory, b.owner_id);
            if (!compatibleSubtype || conflictingOwnerId || hasConflictingNamedOwner(a.canonical_name, b.canonical_name)) {
                continue;
            }

            const bNorm = normalizeEntityName(b.canonical_name);
            const aliasOverlap =
                a.aliases.some((al) => {
                    const key = normalizeEntityName(al).fullKey;
                    if (!key) return false;
                    if (key === bNorm.fullKey) return true;
                    return (
                        !GENERIC_NON_UNIQUE_ALIASES.has(key) &&
                        key.includes(' ') &&
                        b.aliases.some((bal) => normalizeEntityName(bal).fullKey === key)
                    );
                }) ||
                b.aliases.some((al) => normalizeEntityName(al).fullKey === aNorm.fullKey && Boolean(aNorm.fullKey));
            const jaccard = tokenJaccard(aNorm.tokens, bNorm.tokens);
            const headMatch =
                Boolean(aNorm.headNounKey) &&
                aNorm.headNounKey === bNorm.headNounKey &&
                (aNorm.tokens.length === 1 || bNorm.tokens.length === 1);
            const placePhraseMatch =
                a.primitive === 'place' &&
                isParentCompatibleForPlaceMerge(a.parent_place_id, b.parent_place_id) &&
                isCompatiblePlacePhrase(aNorm.tokens, bNorm.tokens);
            const objectCoreMatch = a.primitive === 'object' && isCompatibleObjectCore(aNorm.tokens, bNorm.tokens);

            if (!placePhraseMatch && !objectCoreMatch) {
                if (!sameContext(a, b.parent_place_id, b.attached_to)) continue;
                if (!aliasOverlap && jaccard < 0.75 && !headMatch) continue;
            }

            const survivor = aNorm.tokens.length >= bNorm.tokens.length ? a : b;
            const victim = survivor === a ? b : a;
            victim.merged_into_id = survivor.id;
            addAliasUnique(survivor, victim.canonical_name);
            victim.aliases.forEach((al) => {
                if (!isAliasTakenByOtherEntity(memory, survivor.id, al)) addAliasUnique(survivor, al);
            });
            if (!survivor.parent_place_id && victim.parent_place_id) {
                survivor.parent_place_id = victim.parent_place_id;
            }
            if (!survivor.attached_to && victim.attached_to) survivor.attached_to = victim.attached_to;
            if (!survivor.owner_id && victim.owner_id) survivor.owner_id = victim.owner_id;
            if (victim.qualifiers) survivor.qualifiers = mergeQualifiers(survivor.qualifiers, victim.qualifiers);
            repointEntityReferences(memory, victim.id, survivor.id, epistemicGraph);
            merged.push({ mergedId: victim.id, survivorId: survivor.id });
        }
    }

    return merged;
}
