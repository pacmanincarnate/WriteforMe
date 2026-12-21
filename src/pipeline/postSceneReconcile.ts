/**
 * @module pipeline/postSceneReconcile
 * Deterministic post-extraction hardening helpers for `postSceneCommit`:
 * conservative acute-injury slot reconciliation and fallback `story_events` synthesis.
 */

import { commitSlotUpdate, ensureCharacterRefEntity } from '@/domain/memory';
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
 * Ensures present cast members receive a concise `story_events` timeline entry from
 * `scene_synopsis` whenever Call 1 omitted `append_story_events` for them.
 */
export function synthesizeFallbackStoryEvents(
    narrative: PostSceneNarrativePayload | null,
    activeCast: ReadonlyArray<ActiveCastMember>,
    effectiveSynopsis: string
): PostSceneNarrativePayload {
    const base: PostSceneNarrativePayload = narrative ? { ...narrative } : {};
    const synopsis = effectiveSynopsis.trim();
    if (!synopsis || activeCast.length === 0) return base;

    const existing = Array.isArray(base.cast_updates) ? base.cast_updates.map((u) => ({ ...u })) : [];
    for (const member of activeCast) {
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
