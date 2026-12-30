/**
 * @module domain/memory/stateStore
 * Non-destructive bi-temporal state CRUD, `active_heads` O(1) index,
 * `NORMAL_PRUNE`, read-time TTL expiration, and pinned flags.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type {
    PinnedFlagKind,
    PinnedFlagRecord,
    SlotUpdateInput,
    TemporalSlotRecord,
    TrackedEntity,
    UnifiedStoryMemory
} from '@/types/memory';
import { followMergedEntityId } from './entityCollisionGuard';
import { computeSlotExpiryDay, resolveSlotSpec } from './entityRegistry';

let idSeq = 0;
function nextId(prefix: string): string {
    idSeq = (idSeq + 1) % 1_000_000;
    return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}`;
}

/** Creates an empty v1 unified memory store with the singleton `world_main` entity. */
export function createEmptyUnifiedMemory(): UnifiedStoryMemory {
    return {
        version: 1,
        entities: {
            [WORLD_SINGLETON_ID]: {
                id: WORLD_SINGLETON_ID,
                primitive: 'world',
                subtype: 'global',
                canonical_name: 'World',
                aliases: [],
                created_coord: '0.0',
                merged_into_id: null
            }
        },
        active_heads: {},
        state_slots: [],
        pinned_flags: [],
        canon_entries: [],
        scene_handoffs: [],
        world_clock: { story_day: 0, last_coord: '0.0' }
    };
}

function normalizeCharId(rawIdOrName: string): string {
    const clean = String(rawIdOrName || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_');
    return /^(?:char|obj|loc|meta|world|place|conn|group)_/.test(clean) ? clean : `char_${clean}`;
}

/** Ensures a `character_ref` entity exists matching a cast member's canonical ID. */
export function ensureCharacterRefEntity(
    memory: UnifiedStoryMemory,
    castMember: { id?: string; name: string; aliases?: string[] },
    coord = '0.0'
): TrackedEntity {
    const id = normalizeCharId(castMember.id || castMember.name);
    const existing = memory.entities[id];
    if (existing) {
        if (castMember.name && existing.canonical_name !== castMember.name) {
            if (!existing.aliases.includes(existing.canonical_name)) {
                existing.aliases.push(existing.canonical_name);
            }
            existing.canonical_name = castMember.name;
        }
        (castMember.aliases || []).forEach((al) => {
            if (al && al !== existing.canonical_name && !existing.aliases.includes(al)) {
                existing.aliases.push(al);
            }
        });
        return existing;
    }
    const created: TrackedEntity = {
        id,
        primitive: 'character_ref',
        subtype: 'cast',
        canonical_name: castMember.name,
        aliases: Array.isArray(castMember.aliases)
            ? castMember.aliases.filter((a) => typeof a === 'string' && a.trim().length > 0)
            : [],
        created_coord: coord,
        merged_into_id: null
    };
    memory.entities[id] = created;
    return created;
}

/** Rebuilds the O(1) `active_heads` lookup map from currently open `state_slots`. */
export function rebuildActiveHeads(memory: UnifiedStoryMemory): void {
    const next: Record<string, string> = {};
    for (const slot of memory.state_slots) {
        if (slot.valid_until_coord === null) {
            const entityId = followMergedEntityId(memory, slot.entity_id);
            next[`${entityId}::${slot.slot_key}`] = slot.id;
        }
    }
    memory.active_heads = next;
}

/**
 * Slots whose explicit reversion from a non-default head back to `default_value`
 * remains visible in context (e.g. a restricted area reopened: `restricted` -> `open`).
 */
const REVERSION_VISIBLE_SLOTS = new Set(['access_state', 'passability']);

/**
 * Commits a temporal slot update: archives any prior active head at `coord`, computes
 * registry-bound TTL / time-immunity, applies `NORMAL_PRUNE`, and updates `active_heads`.
 */
export function commitSlotUpdate(
    memory: UnifiedStoryMemory,
    update: SlotUpdateInput,
    coord: string,
    storyDay: number
): TemporalSlotRecord | null {
    const entityId = followMergedEntityId(memory, update.entity_id);
    const entity = memory.entities[entityId];
    if (!entity) return null;

    const spec = resolveSlotSpec(entity.primitive, entity.subtype, update.slot_key);
    if (!spec) return null;

    const cleanVal = String(update.value || '').trim().toLowerCase();
    if (!spec.allowed_values.some((v) => v.toLowerCase() === cleanVal)) {
        return null;
    }

    const headKey = `${entityId}::${spec.slot_key}`;
    const priorId = memory.active_heads[headKey];
    const newId = nextId('slot');
    let priorWasNonDefault = false;

    if (priorId) {
        const prior = memory.state_slots.find((s) => s.id === priorId);
        if (prior && prior.valid_until_coord === null) {
            const nextNote = update.detail_note ? update.detail_note.trim() : '';
            if (prior.value === cleanVal) {
                if (nextNote && prior.detail_note !== nextNote) {
                    prior.detail_note = nextNote;
                }
                const nextQuote = update.quote_evidence ? update.quote_evidence.trim() : '';
                if (nextQuote && !prior.quote_evidence) {
                    prior.quote_evidence = nextQuote;
                }
                entity.last_touched_coord = coord;
                return prior;
            }
            priorWasNonDefault = prior.value.toLowerCase() !== spec.default_value.toLowerCase();
            prior.valid_until_coord = coord;
            prior.superseded_by_id = newId;
        }
    }
    entity.last_touched_coord = coord;

    const isDefaultVal = cleanVal === spec.default_value.toLowerCase();
    const keepReversionVisible =
        isDefaultVal && priorWasNonDefault && REVERSION_VISIBLE_SLOTS.has(spec.slot_key);

    const record: TemporalSlotRecord = {
        id: newId,
        entity_id: entityId,
        slot_key: spec.slot_key,
        value: cleanVal,
        ...(update.detail_note ? { detail_note: update.detail_note.trim() } : {}),
        ...(update.quote_evidence ? { quote_evidence: update.quote_evidence.trim() } : {}),
        created_coord: coord,
        valid_from_coord: coord,
        valid_until_coord: null,
        valid_from_day: storyDay,
        expires_at_day: computeSlotExpiryDay(spec, cleanVal, storyDay),
        expires_on_break:
            typeof update.expires_on_break === 'boolean'
                ? update.expires_on_break
                : spec.expires_on_break,
        hidden_from_context: isDefaultVal && !keepReversionVisible,
        superseded_by_id: null
    };

    memory.state_slots.push(record);
    memory.active_heads[headKey] = newId;
    return record;
}

/**
 * Non-destructive read-time filter for active state slots at `(targetCoord, effectiveStoryDay)`.
 * Hides `hidden_from_context` (`NORMAL_PRUNE`), expired TTLs, and `expires_on_break` when `!isContinuous`.
 */
export function queryActiveSlotsAt(
    memory: UnifiedStoryMemory,
    entityIds: readonly string[],
    effectiveStoryDay: number,
    isContinuous: boolean,
    targetCoord: string,
    storyState: ContinuityStoryState = {},
    opts?: { strictBefore?: boolean }
): TemporalSlotRecord[] {
    const strictBefore = Boolean(opts?.strictBefore);
    const allowed = new Set(entityIds.map((id) => followMergedEntityId(memory, id)));
    const latestByKey = new Map<string, TemporalSlotRecord>();

    for (const slot of memory.state_slots) {
        const eid = followMergedEntityId(memory, slot.entity_id);
        if (!allowed.has(eid)) continue;
        const fromCmp = compareSceneCoordinates(slot.valid_from_coord, targetCoord, storyState);
        if (strictBefore ? (slot.valid_from_coord !== '0.0' && fromCmp >= 0) : fromCmp > 0) {
            continue;
        }
        if (slot.valid_until_coord !== null) {
            const untilCmp = compareSceneCoordinates(slot.valid_until_coord, targetCoord, storyState);
            if (strictBefore ? untilCmp < 0 : untilCmp <= 0) {
                continue;
            }
        }
        const key = `${eid}::${slot.slot_key}`;
        const prev = latestByKey.get(key);
        if (
            !prev ||
            compareSceneCoordinates(slot.valid_from_coord, prev.valid_from_coord, storyState) >= 0
        ) {
            latestByKey.set(key, slot);
        }
    }

    const out: TemporalSlotRecord[] = [];
    for (const slot of latestByKey.values()) {
        if (slot.hidden_from_context) continue;
        if (slot.expires_at_day !== null && slot.expires_at_day <= effectiveStoryDay) continue;
        if (slot.expires_on_break && !isContinuous && slot.valid_from_coord !== targetCoord) continue;
        out.push(slot);
    }
    return out;
}

/** Normalizes a pinned-flag slug into `${entity_id}::${snake_slug}` (returns undefined if blank/too short). */
export function normalizeFlagKey(entityId: string, rawKey?: string | null): string | undefined {
    const raw = String(rawKey || '').trim();
    if (!raw) return undefined;
    const sep = raw.indexOf('::');
    const slugPart = sep >= 0 ? raw.slice(sep + 2) : raw;
    const slug = slugPart
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
    if (slug.length < 2) return undefined;
    return `${entityId}::${slug}`;
}

/** Resolves a raw `flag_key` (`left_open` or `C1::west_chester_drive`) to `${entityId}::${slug}` and any open match. */
export function resolveOpenFlagByKey(
    memory: UnifiedStoryMemory,
    entityId: string,
    rawFlagKey: string | null | undefined,
    resolveEntity: (rawId?: string | null) => string | null
): { flagKey?: string; existing?: PinnedFlagRecord } {
    const raw = String(rawFlagKey || '').trim();
    if (!raw) return {};
    const sep = raw.indexOf('::');
    const keyEntityId = sep > 0 ? resolveEntity(raw.slice(0, sep)) || entityId : entityId;
    const flagKey = normalizeFlagKey(keyEntityId, raw);
    if (!flagKey) return {};
    const existing = memory.pinned_flags.find((f) => f.resolved_at_coord === null && f.flag_key === flagKey);
    return { flagKey, existing };
}

/** Creates an event-locked pinned flag (immune to passive story-clock expiration). */
export function commitPinnedFlag(
    memory: UnifiedStoryMemory,
    input: {
        entity_id?: string;
        flag_key?: string;
        statement: string;
        quote_evidence?: string;
        flag_kind?: PinnedFlagKind;
        due_day?: number | null;
    },
    coord: string
): PinnedFlagRecord | null {
    const statement = String(input.statement || '').trim();
    if (!statement) return null;
    const rawEntity = input.entity_id || WORLD_SINGLETON_ID;
    const entityId = memory.entities[rawEntity]
        ? followMergedEntityId(memory, rawEntity)
        : WORLD_SINGLETON_ID;
    const flagKey = normalizeFlagKey(entityId, input.flag_key);
    const dup = memory.pinned_flags.find(
        (f) =>
            f.resolved_at_coord === null &&
            f.entity_id === entityId &&
            f.statement.toLowerCase() === statement.toLowerCase()
    );
    if (dup) {
        if (!dup.flag_key && flagKey) dup.flag_key = flagKey;
        return dup;
    }
    const validKinds: ReadonlySet<string> = new Set(['obligation', 'deadline', 'hazard', 'promise']);
    const flagKind =
        input.flag_kind && validKinds.has(input.flag_kind) ? input.flag_kind : undefined;
    const dueDay =
        typeof input.due_day === 'number' && Number.isFinite(input.due_day)
            ? Math.max(0, Math.round(input.due_day))
            : null;
    const flag: PinnedFlagRecord = {
        id: nextId('flag'),
        entity_id: entityId,
        ...(flagKey ? { flag_key: flagKey } : {}),
        statement,
        ...(flagKind ? { flag_kind: flagKind } : {}),
        ...(dueDay !== null ? { due_day: dueDay } : {}),
        ...(input.quote_evidence ? { quote_evidence: input.quote_evidence.trim() } : {}),
        created_coord: coord,
        resolved_at_coord: null
    };
    memory.pinned_flags.push(flag);
    return flag;
}

/** Marks an active pinned flag resolved at `coord`. */
export function resolvePinnedFlag(
    memory: UnifiedStoryMemory,
    flagId: string,
    coord: string
): boolean {
    const flag = memory.pinned_flags.find((f) => f.id === flagId);
    if (!flag || flag.resolved_at_coord !== null) return false;
    flag.resolved_at_coord = coord;
    return true;
}

/** Queries active pinned flags visible at `targetCoord` for the given entity IDs (plus global `world_main`). */
export function queryActivePinnedFlagsAt(
    memory: UnifiedStoryMemory,
    entityIds: readonly string[],
    targetCoord: string,
    storyState: ContinuityStoryState = {},
    opts?: { strictBefore?: boolean }
): PinnedFlagRecord[] {
    const strictBefore = Boolean(opts?.strictBefore);
    const allowed = new Set([
        WORLD_SINGLETON_ID,
        ...entityIds.map((id) => followMergedEntityId(memory, id))
    ]);
    return memory.pinned_flags.filter((f) => {
        const eid = followMergedEntityId(memory, f.entity_id);
        if (!allowed.has(eid)) return false;
        const createdCmp = compareSceneCoordinates(f.created_coord, targetCoord, storyState);
        if (strictBefore ? (f.created_coord !== '0.0' && createdCmp >= 0) : createdCmp > 0) {
            return false;
        }
        if (f.resolved_at_coord !== null) {
            const resCmp = compareSceneCoordinates(f.resolved_at_coord, targetCoord, storyState);
            if (strictBefore ? resCmp < 0 : resCmp <= 0) {
                return false;
            }
        }
        return true;
    });
}

const FLAG_WEEKDAY_RX = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi;
const FLAG_STOP_WORDS = new Set([
    'that', 'this', 'with', 'from', 'have', 'will', 'been', 'were', 'they', 'their',
    'there', 'still', 'into', 'over', 'about', 'after', 'before', 'night', 'morning',
    'afternoon', 'evening', 'today', 'tomorrow', 'week', 'already', 'because', 'without',
    'committed', 'promised', 'promise', 'obligation', 'deadline', 'scheduled'
]);

function flagTokenOverlap(a: string, b: string): number {
    const tok = (s: string) =>
        new Set(
            s
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((t) => t.length >= 3)
        );
    const sa = tok(a);
    const sb = tok(b);
    if (sa.size === 0 || sb.size === 0) return 0;
    let shared = 0;
    for (const w of sa) {
        if (sb.has(w)) shared++;
    }
    return shared / (sa.size + sb.size - shared);
}

/** Detects cross-entity duplicate scheduled commitments sharing a weekday and >= 2 content anchors. */
export function isDuplicatePinnedFlagStatement(a: string, b: string): boolean {
    if (flagTokenOverlap(a, b) >= 0.65) return true;
    const daysA = new Set((a.toLowerCase().match(FLAG_WEEKDAY_RX) || []).map((d) => d.toLowerCase()));
    const daysB = new Set((b.toLowerCase().match(FLAG_WEEKDAY_RX) || []).map((d) => d.toLowerCase()));
    let sharedDay = false;
    for (const d of daysA) {
        if (daysB.has(d)) {
            sharedDay = true;
            break;
        }
    }
    if (!sharedDay) return false;
    const contentTokens = (s: string) =>
        new Set(
            s
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((t) => t.length >= 4 && !FLAG_STOP_WORDS.has(t) && !daysA.has(t) && !daysB.has(t))
        );
    const ta = contentTokens(a);
    const tb = contentTokens(b);
    let sharedAnchors = 0;
    for (const tok of ta) {
        if (tb.has(tok)) sharedAnchors++;
    }
    return sharedAnchors >= 2;
}
