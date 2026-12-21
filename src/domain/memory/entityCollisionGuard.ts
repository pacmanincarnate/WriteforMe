/**
 * @module domain/memory/entityCollisionGuard
 * Deterministic entity normalization, possessive/head-noun collision guard,
 * and zero-LLM sequence-boundary duplicate merge sweep.
 */

import { ENTITY_ID_PREFIX, MEMORY_LIMITS } from '@/config/entityRegistry';
import type {
    EntityCandidateInput,
    EntityPrimitive,
    TrackedEntity,
    UnifiedStoryMemory
} from '@/types/memory';

export interface NormalizedEntityName {
    fullKey: string;
    headNounKey: string;
    tokens: string[];
}

const LEADING_ARTICLE_RX = /^(?:the|a|an)\s+/i;
const LEADING_POSSESSIVE_RX = /^(?:[a-z0-9]+['’]s|his|her|their|its|my|our|your)\s+/i;
const DESCRIPTIVE_CLAUSE_RX = /\s+(?:with|in|at|on|from|behind|near|beside|under|parked|sitting)\b.*$/i;

const NON_HEAD_MODIFIERS = new Set([
    'old',
    'new',
    'small',
    'big',
    'large',
    'little',
    'dark',
    'main',
    'front',
    'back',
    'locked',
    'broken',
    'brass',
    'iron',
    'wooden',
    'silver',
    'gold',
    'black',
    'white',
    'red',
    'blue',
    'green',
    'hidden',
    'secret'
]);

/** Strips leading articles and possessives to compute normalized name and head-noun keys. */
export function normalizeEntityName(rawName: string): NormalizedEntityName {
    const rawTrimmed = String(rawName || '').trim().toLowerCase().replace(/[’`]/g, "'");
    const base = rawTrimmed
        .replace(/[^a-z0-9'\s-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!base) return { fullKey: '', headNounKey: '', tokens: [] };

    const stripLeading = (text: string): string => {
        let cur = text;
        for (let i = 0; i < 3; i++) {
            const next = cur
                .replace(LEADING_ARTICLE_RX, '')
                .replace(LEADING_POSSESSIVE_RX, '')
                .trim();
            if (next === cur) break;
            cur = next;
        }
        return cur;
    };

    const stripped = stripLeading(base);
    const tokens = stripped
        .replace(/'s\b/g, '')
        .split(/[\s-]+/)
        .map((t) => t.replace(/[^a-z0-9]/g, ''))
        .filter((t) => t.length > 0 && t !== 'the' && t !== 'a' && t !== 'an');

    const headRaw = rawTrimmed
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^a-z0-9'\s-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const headSource = stripLeading(headRaw)
        .replace(DESCRIPTIVE_CLAUSE_RX, '')
        .trim();
    const headBaseTokens = (headSource || stripped)
        .replace(/'s\b/g, '')
        .split(/[\s-]+/)
        .map((t) => t.replace(/[^a-z0-9]/g, ''))
        .filter((t) => t.length > 0 && t !== 'the' && t !== 'a' && t !== 'an');
    const meaningful = headBaseTokens.filter((t) => !NON_HEAD_MODIFIERS.has(t));
    const headTokens = meaningful.length > 0 ? meaningful : headBaseTokens;
    const headNounKey = headTokens.length > 0 ? headTokens[headTokens.length - 1] : '';
    return {
        fullKey: tokens.join(' '),
        headNounKey,
        tokens
    };
}

/** Builds a prefixed canonical entity ID for a given primitive and display name. */
export function makePrefixedEntityId(primitive: EntityPrimitive, name: string): string {
    const prefix = ENTITY_ID_PREFIX[primitive] || 'obj_';
    const slug = normalizeEntityName(name)
        .tokens.join('_')
        .slice(0, 48) || 'entity';
    return `${prefix}${slug}`;
}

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

function defaultSubtypeFor(primitive: EntityPrimitive): string {
    switch (primitive) {
        case 'world':
            return 'global';
        case 'place':
            return 'site';
        case 'connector':
            return 'door';
        case 'object':
            return 'tool';
        case 'group':
            return 'faction';
        case 'character_ref':
            return 'cast';
    }
}

function addAliasUnique(entity: TrackedEntity, alias: string): void {
    const clean = String(alias || '').trim();
    if (!clean) return;
    const normClean = clean.toLowerCase();
    if (entity.canonical_name.toLowerCase() === normClean) return;
    if (entity.aliases.some((a) => a.toLowerCase() === normClean)) return;
    entity.aliases.push(clean);
}

function tokenJaccard(a: readonly string[], b: readonly string[]): number {
    if (a.length === 0 || b.length === 0) return 0;
    const setA = new Set(a);
    const setB = new Set(b);
    let shared = 0;
    for (const tok of setA) {
        if (setB.has(tok)) shared++;
    }
    return shared / (setA.size + setB.size - shared);
}

function sameContext(a: TrackedEntity, parentPlaceId?: string | null, attachedTo?: string | null): boolean {
    if (a.primitive === 'object') {
        if (attachedTo && a.attached_to) return a.attached_to === attachedTo;
        if (parentPlaceId && a.parent_place_id) return a.parent_place_id === parentPlaceId;
        return false;
    }
    if (a.primitive === 'place') {
        return (a.parent_place_id || null) === (parentPlaceId || null);
    }
    return true;
}

export interface ResolveOrCreateResult {
    entity: TrackedEntity | null;
    created: boolean;
    id: string | null;
}

/**
 * Resolves a candidate entity against existing IDs, canonical names, aliases, and
 * same-context head-noun collisions before creating a new prefixed entity.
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

    const liveEntities = Object.values(memory.entities).filter((e) => !e.merged_into_id);

    // 1. Exact normalized canonical name or alias match (prefer same primitive).
    const exactMatch = liveEntities.find((e) => {
        if (e.primitive !== candidate.primitive) return false;
        const cNorm = normalizeEntityName(e.canonical_name);
        if (cNorm.fullKey && cNorm.fullKey === norm.fullKey) return true;
        return e.aliases.some((al) => normalizeEntityName(al).fullKey === norm.fullKey && Boolean(norm.fullKey));
    });
    if (exactMatch) {
        addAliasUnique(exactMatch, name);
        (candidate.aliases || []).forEach((al) => addAliasUnique(exactMatch, al));
        if (!exactMatch.parent_place_id && parentId) exactMatch.parent_place_id = parentId;
        if (!exactMatch.attached_to && holderId) exactMatch.attached_to = holderId;
        return { entity: exactMatch, created: false, id: exactMatch.id };
    }

    // 2. Same-parent / same-holder head-noun collision guard ("the condo" vs "George's condo").
    if (candidate.primitive !== 'character_ref' && candidate.primitive !== 'world' && norm.headNounKey.length >= 3) {
        const collision = liveEntities.find((e) => {
            if (e.primitive !== candidate.primitive) return false;
            if (!sameContext(e, parentId, holderId)) return false;
            const eNorm = normalizeEntityName(e.canonical_name);
            if (eNorm.headNounKey && eNorm.headNounKey === norm.headNounKey) {
                if (eNorm.tokens.length <= 1 || norm.tokens.length <= 1) return true;
                return tokenJaccard(eNorm.tokens, norm.tokens) >= 0.45;
            }
            return e.aliases.some((al) => {
                const aNorm = normalizeEntityName(al);
                if (!aNorm.headNounKey || aNorm.headNounKey !== norm.headNounKey) return false;
                if (aNorm.tokens.length <= 1 || norm.tokens.length <= 1) return true;
                return tokenJaccard(aNorm.tokens, norm.tokens) >= 0.45;
            });
        });
        if (collision) {
            addAliasUnique(collision, name);
            (candidate.aliases || []).forEach((al) => addAliasUnique(collision, al));
            return { entity: collision, created: false, id: collision.id };
        }
    }

    // 3. Enforce per-scene creation cap when creating non-character entities.
    const cap = options.maxCreations ?? MEMORY_LIMITS.maxEntityCreationsPerScene;
    if (
        candidate.primitive !== 'character_ref' &&
        candidate.primitive !== 'world' &&
        typeof options.createdThisScene === 'number' &&
        options.createdThisScene >= cap
    ) {
        return { entity: null, created: false, id: null };
    }

    let id = candidate.id || makePrefixedEntityId(candidate.primitive, name);
    if (memory.entities[id]) {
        let suffix = 2;
        while (memory.entities[`${id}_${suffix}`]) suffix++;
        id = `${id}_${suffix}`;
    }

    const created: TrackedEntity = {
        id,
        primitive: candidate.primitive,
        subtype: candidate.subtype || defaultSubtypeFor(candidate.primitive),
        canonical_name: name,
        aliases: [],
        parent_place_id: parentId,
        connects_place_ids: candidate.connects_place_ids
            ? candidate.connects_place_ids
                  .map((p) => followMergedEntityId(memory, p))
                  .filter((pid) => memory.entities[pid]?.primitive === 'place')
            : null,
        attached_to: holderId,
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

/** Repoints all references from `fromId` to `toId` across slots, flags, canon, entities, and GESM. */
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
    }
    for (const canon of memory.canon_entries) {
        if (!canon.entity_ids.includes(fromId)) continue;
        canon.entity_ids = Array.from(
            new Set(canon.entity_ids.map((id) => (id === fromId ? toId : id)))
        );
    }
    for (const ent of Object.values(memory.entities)) {
        if (ent.parent_place_id === fromId) ent.parent_place_id = toId;
        if (ent.attached_to === fromId) ent.attached_to = toId;
        if (Array.isArray(ent.connects_place_ids)) {
            ent.connects_place_ids = ent.connects_place_ids.map((id) => (id === fromId ? toId : id));
        }
    }
    const nextHeads: Record<string, string> = {};
    for (const slot of memory.state_slots) {
        if (slot.valid_until_coord === null) {
            nextHeads[`${slot.entity_id}::${slot.slot_key}`] = slot.id;
        }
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
    if (Array.isArray(epistemicGraph?.holds_belief_edges)) {
        for (const edge of epistemicGraph.holds_belief_edges) {
            if (!edge) continue;
            if (edge.holder_id === fromId) edge.holder_id = toId;
            if (edge.source_agent_id === fromId) edge.source_agent_id = toId;
        }
    }
    if (Array.isArray(epistemicGraph?.second_order_edges)) {
        for (const edge of epistemicGraph.second_order_edges) {
            if (!edge) continue;
            if (edge.observer_id === fromId) edge.observer_id = toId;
            if (edge.target_agent_id === fromId) edge.target_agent_id = toId;
        }
    }
}

/**
 * Zero-LLM sequence-boundary sweep: auto-merges duplicate non-character entities
 * sharing primitive+subtype, compatible parent/holder context, and high name overlap.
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
            if (b.merged_into_id) continue;
            if (a.primitive !== b.primitive || a.subtype !== b.subtype) continue;
            if (!sameContext(a, b.parent_place_id, b.attached_to)) continue;

            const bNorm = normalizeEntityName(b.canonical_name);
            const aliasOverlap =
                a.aliases.some((al) => normalizeEntityName(al).fullKey === bNorm.fullKey && Boolean(bNorm.fullKey)) ||
                b.aliases.some((al) => normalizeEntityName(al).fullKey === aNorm.fullKey && Boolean(aNorm.fullKey));
            const jaccard = tokenJaccard(aNorm.tokens, bNorm.tokens);
            const headMatch =
                Boolean(aNorm.headNounKey) &&
                aNorm.headNounKey === bNorm.headNounKey &&
                (aNorm.tokens.length === 1 || bNorm.tokens.length === 1);

            if (!aliasOverlap && jaccard < 0.75 && !headMatch) continue;

            // Keep the entity with more descriptive name / earlier existence.
            const survivor = aNorm.tokens.length >= bNorm.tokens.length ? a : b;
            const victim = survivor === a ? b : a;
            victim.merged_into_id = survivor.id;
            addAliasUnique(survivor, victim.canonical_name);
            victim.aliases.forEach((al) => addAliasUnique(survivor, al));
            if (!survivor.parent_place_id && victim.parent_place_id) {
                survivor.parent_place_id = victim.parent_place_id;
            }
            if (!survivor.attached_to && victim.attached_to) {
                survivor.attached_to = victim.attached_to;
            }
            repointEntityReferences(memory, victim.id, survivor.id, epistemicGraph);
            merged.push({ mergedId: victim.id, survivorId: survivor.id });
        }
    }

    return merged;
}
