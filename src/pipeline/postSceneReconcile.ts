/**
 * @module pipeline/postSceneReconcile
 * Deterministic post-extraction hardening helpers for `postSceneCommit`:
 * conservative acute-injury slot reconciliation and fallback `story_events` synthesis.
 */

import { MEMORY_LIMITS } from '@/config/entityRegistry';
import { commitSlotUpdate, ensureCharacterRefEntity, resolveSlotSpec } from '@/domain/memory';
import type { ActiveCastMember } from '@/domain/story';
import type { UnifiedStoryMemory } from '@/types';
import type { PostSceneNarrativePayload } from './postSceneExtraction';

const ACUTE_INJURY_RX =
    /\b(?:broken\s+\w+|fractured?\s+\w+|stabbed|shot\b|gunshot|concussion|dislocated\s+\w+|bleeding\s+heavily|slashed|shattered\s+(?:arm|leg|rib|wrist|ankle|hand|jaw)|sprained\s+(?:ankle|wrist|knee))\b/i;

/**
 * Conservatively reconciles Call 1 `character_state_updates[].physical_state` against
 * Call 2 `character_ref.injury_severity`: promotes `healthy -> moderate` only when an
 * unambiguous acute injury appears in `physical_state` and Call 2 did not already set a
 * more severe/non-default injury value. Never infers `dead`.
 */
export function reconcileInjuryStateSlots(
    memory: UnifiedStoryMemory,
    narrative: PostSceneNarrativePayload | null,
    sceneCoord: string,
    effectiveStoryDay: number,
    diagnostics: string[],
    cast: ReadonlyArray<ActiveCastMember> = []
): number {
    const updates = narrative?.character_state_updates;
    if (!Array.isArray(updates) || updates.length === 0) return 0;

    let reconciled = 0;
    for (const csu of updates) {
        const name = String(csu?.name || csu?.character_name || csu?.character || '').trim();
        const physical = String(csu?.physical_state || '').trim();
        if (!name || !physical) continue;
        if (!ACUTE_INJURY_RX.test(physical)) continue;

        const lower = name.toLowerCase();
        const matchedCast = cast.find((c) => {
            const cn = String(c?.name || '').trim().toLowerCase();
            return cn === lower || (Array.isArray(c?.aliases) && c.aliases.some((a) => String(a).trim().toLowerCase() === lower));
        });
        const existingRef = Object.values(memory.entities).find(
            (e) =>
                !e.merged_into_id &&
                e.primitive === 'character_ref' &&
                (e.canonical_name.toLowerCase() === lower ||
                    e.aliases.some((a) => a.toLowerCase() === lower) ||
                    (matchedCast?.id && e.id === matchedCast.id))
        );
        const charEnt =
            existingRef ||
            ensureCharacterRefEntity(
                memory,
                { id: matchedCast?.id, name: matchedCast?.name || name },
                '0.0'
            );
        const headId = memory.active_heads[`${charEnt.id}::injury_severity`];
        const curSlot = headId ? memory.state_slots.find((s) => s.id === headId) : undefined;
        if (curSlot && curSlot.valid_until_coord === null && curSlot.value !== 'healthy') {
            continue;
        }
        const committed = commitSlotUpdate(
            memory,
            {
                entity_id: charEnt.id,
                slot_key: 'injury_severity',
                value: 'moderate',
                detail_note: physical.slice(0, 120)
            },
            sceneCoord,
            effectiveStoryDay
        );
        if (committed) {
            reconciled++;
            diagnostics.push(
                `Reconciled injury_severity=moderate for ${name} from physical_state ("${physical.slice(0, 60)}").`
            );
        }
    }
    return reconciled;
}

/**
 * Ensures the scene's POV character (or sole present character when POV is unspecified)
 * receives a concise `story_events` timeline entry from `scene_synopsis` whenever Call 1
 * omitted `append_story_events` for them — without leaking solo actions onto remote cast.
 */
export function synthesizeFallbackStoryEvents(
    narrative: PostSceneNarrativePayload | null,
    activeCast: ReadonlyArray<ActiveCastMember>,
    effectiveSynopsis: string,
    povCharacterName?: string
): PostSceneNarrativePayload {
    const base: PostSceneNarrativePayload = narrative ? { ...narrative } : {};
    const synopsis = effectiveSynopsis.trim();
    if (!synopsis || activeCast.length === 0) return base;

    const povLower = String(povCharacterName || '').trim().toLowerCase();
    const targetCast = povLower
        ? activeCast.filter((m) => {
              const cn = String(m?.name || '').trim().toLowerCase();
              return (
                  cn === povLower ||
                  (Array.isArray(m?.aliases) && m.aliases.some((a) => String(a).trim().toLowerCase() === povLower))
              );
          })
        : activeCast.length === 1
          ? activeCast
          : [];
    if (targetCast.length === 0) return base;

    const existing = Array.isArray(base.cast_updates) ? base.cast_updates.map((u) => ({ ...u })) : [];
    for (const member of targetCast) {
        const name = String(member?.name || '').trim();
        if (!name) continue;
        const idx = existing.findIndex((u) => String(u.name || '').trim().toLowerCase() === name.toLowerCase());
        if (idx !== -1) {
            if (!existing[idx].append_story_events?.trim()) {
                existing[idx].append_story_events = synopsis;
            }
        } else {
            existing.push({ name, append_story_events: synopsis });
        }
    }
    base.cast_updates = existing;
    return base;
}

/**
 * Returns true when a Call 2 slot update only re-states a registry default/baseline value
 * with no active non-default open head to revert.
 */
export function isRedundantBaselineSlotUpdate(
    memory: UnifiedStoryMemory,
    entityId: string,
    slotKey: string,
    value: string
): boolean {
    const ent = memory.entities[entityId];
    if (!ent) return false;
    const spec = resolveSlotSpec(ent.primitive, ent.subtype, slotKey);
    if (!spec) return false;
    const cleanVal = String(value || '').trim().toLowerCase();
    if (cleanVal !== spec.default_value.toLowerCase()) return false;
    const headId = memory.active_heads[`${entityId}::${spec.slot_key}`];
    const prior = headId ? memory.state_slots.find((s) => s.id === headId && s.valid_until_coord === null) : undefined;
    return !prior || prior.value.toLowerCase() === spec.default_value.toLowerCase();
}

const EPHEMERAL_CANON_RX =
    /\b(?:has not yet|remains? open|still hissing|still burning|still ringing|continues? hissing|left open overnight|at the moment|for now|until morning|tonight'?s|has been open (?:for|at least) \w+ (?:minute|hour)s?)\b/i;

/** Detects unmistakable temporary scene-state chatter misclassified as permanent canon. */
export function isEphemeralSceneStateCanon(statement: string, category?: string): boolean {
    if (String(category || '').toLowerCase() === 'history') return false;
    return EPHEMERAL_CANON_RX.test(String(statement || ''));
}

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

/** Enforces per-scene pinned-flag cap and open-flag near-duplicate rejection. */
export function canAcceptPinnedFlag(
    memory: UnifiedStoryMemory,
    statement: string,
    acceptedThisScene: number,
    ignoreFlagId?: string
): { ok: boolean; reason?: string } {
    if (acceptedThisScene >= MEMORY_LIMITS.maxPinnedFlagsPerScene) {
        return {
            ok: false,
            reason: `Skipped pinned_flag (per-scene cap ${MEMORY_LIMITS.maxPinnedFlagsPerScene}): ${statement.slice(0, 80)}`
        };
    }
    const dup = memory.pinned_flags.find(
        (f) =>
            f.resolved_at_coord === null &&
            f.id !== ignoreFlagId &&
            flagTokenOverlap(f.statement, statement) >= 0.65
    );
    if (dup) {
        return {
            ok: false,
            reason: `Skipped near-duplicate pinned_flag (matches ${dup.id}): ${statement.slice(0, 80)}`
        };
    }
    return { ok: true };
}
