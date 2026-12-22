/**
 * @module pipeline/postSceneReconcile
 * Deterministic post-extraction hardening helpers for `postSceneCommit`:
 * conservative acute-injury slot reconciliation and fallback `story_events` synthesis.
 */

import { MEMORY_LIMITS, WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import {
    commitCustodyTransfer,
    commitPinnedFlag,
    commitSlotUpdate,
    ensureCharacterRefEntity,
    isAcceptableEntityAlias,
    isAliasTakenByOtherEntity,
    isDuplicatePinnedFlagStatement,
    isLikelyFurniturePlace,
    regularizeEntityCandidate,
    resolveOrCreateEntity,
    resolveOpenFlagByKey,
    resolvePinnedFlag,
    resolveSlotSpec
} from '@/domain/memory';
import { textTellsSecret } from '@/domain/continuity';
import type { ActiveCastMember } from '@/domain/story';
import type { UnifiedStoryMemory } from '@/types';
import type { PostSceneNarrativePayload, PostSceneWorldPayload } from './postSceneExtraction';
import {
    canSetCustodyCarried,
    checkCustodyQuoteMismatch,
    collectSameSceneCharTransferIds,
    getEntityAwayStatus,
    quoteMentionsEntity,
    reconcileCustodySlotAfterPlaceTransfer,
    retireContradictedHazardsAndCanon,
    statementTokenJaccard,
    verifyQuoteEvidenceInProse,
    warnCustodyStateMismatches
} from './postSceneVerify';
export { reconcileCustodySlotAfterPlaceTransfer, warnCustodyStateMismatches };

const INJURY_BODY_PART =
    '(?:arm|arms|leg|legs|rib|ribs|wrist|wrists|ankle|ankles|hand|hands|finger|fingers|thumb|thumbs|toe|toes|foot|feet|nose|jaw|collarbone|hip|knee|knees|elbow|elbows|shoulder|shoulders|back|neck|bone|bones|skull)';

const ACUTE_INJURY_RX = new RegExp(
    `\\b(?:broken\\s+${INJURY_BODY_PART}|fractured?\\s+${INJURY_BODY_PART}|dislocated\\s+${INJURY_BODY_PART}|(?:been|was|got|left)\\s+shot|shot\\s+in\\s+(?:the|his|her|their)\\s+\\w+|bullet\\s+wound|gunshot(?:\\s+wound)?|stabbed|concussion|bleeding\\s+heavily|slashed|shattered\\s+${INJURY_BODY_PART}|sprained\\s+(?:ankle|wrist|knee))\\b`,
    'i'
);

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

/** Enforces per-scene pinned-flag cap and open-flag near-duplicate rejection (including cross-entity scheduled commitments). */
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
            isDuplicatePinnedFlagStatement(f.statement, statement)
    );
    if (dup) {
        return {
            ok: false,
            reason: `Skipped near-duplicate pinned_flag (matches ${dup.id}): ${statement.slice(0, 80)}`
        };
    }
    return { ok: true };
}

/** Regularizes, resolves/creates, and maps `temp_id` for Call 2 `entity_creations`. */
export function commitEntityCreationsFromWorld(args: {
    memory: UnifiedStoryMemory;
    creations: ReadonlyArray<NonNullable<PostSceneWorldPayload['entity_creations']>[number]>;
    tempIdMap: Map<string, string>;
    resolveRef: (rawId?: string | null) => string | null;
    resolvePlaceRef: (rawId: string | null | undefined, contextLabel: string) => string | null;
    sceneCoord: string;
    diagnostics: string[];
}): number {
    const { memory, creations, tempIdMap, resolveRef, resolvePlaceRef, sceneCoord, diagnostics } = args;
    let createdThisScene = 0;
    for (const cand of creations) {
        let prim = cand.primitive;
        let subtype = cand.subtype;
        if (!prim || !cand.canonical_name) continue;
        if (prim === 'place' && subtype === 'room' && isLikelyFurniturePlace(cand.canonical_name)) {
            diagnostics.push(
                `Re-typed furniture entity "${cand.canonical_name}" from place/room to object/artifact.`
            );
            prim = 'object';
            subtype = 'artifact';
        }
        const reg = regularizeEntityCandidate(memory, {
            primitive: prim, subtype, canonical_name: cand.canonical_name,
            owner_id: cand.owner_id ? resolveRef(cand.owner_id) : null, qualifiers: cand.qualifiers
        });
        const cleanedName = reg.canonical_name;
        const filteredAliases = (Array.isArray(cand.aliases) ? cand.aliases : []).filter((al) => {
            if (isAcceptableEntityAlias(al, cleanedName)) return true;
            diagnostics.push(`Skipped low-signal alias "${String(al)}" on entity "${cleanedName}".`);
            return false;
        });
        const ctxLabel = `entity "${cleanedName}"`;
        const res = resolveOrCreateEntity(
            memory,
            {
                primitive: prim, subtype, canonical_name: cleanedName, aliases: [],
                parent_place_id: resolvePlaceRef(cand.parent_place_id, ctxLabel),
                connects_place_ids: cand.connects_place_ids
                    ? cand.connects_place_ids.map((p) => resolvePlaceRef(p, ctxLabel)).filter((id): id is string => Boolean(id))
                    : null,
                attached_to: resolveRef(cand.attached_to), owner_id: reg.owner_id || null, qualifiers: reg.qualifiers
            },
            sceneCoord,
            { createdThisScene, maxCreations: MEMORY_LIMITS.maxEntityCreationsPerScene }
        );
        if (res.entity) {
            for (const al of filteredAliases) {
                const cleanAl = String(al).trim();
                if (!cleanAl || cleanAl.toLowerCase() === res.entity.canonical_name.toLowerCase()) continue;
                if (res.entity.aliases.some((a) => a.toLowerCase() === cleanAl.toLowerCase())) continue;
                if (isAliasTakenByOtherEntity(memory, res.entity.id, cleanAl)) {
                    diagnostics.push(`Skipped duplicate cross-entity alias "${cleanAl}" on ${res.entity.id}.`);
                    continue;
                }
                res.entity.aliases.push(cleanAl);
            }
        }
        if (res.created) createdThisScene++;
        if (cand.temp_id && res.id) tempIdMap.set(cand.temp_id, res.id);
    }
    return createdThisScene;
}

/** Filters and appends AI-emitted aliases with provenance records, logging low-signal skips. */
export function applyAliasAdditions(
    memory: UnifiedStoryMemory,
    additions: ReadonlyArray<{ entity_id?: string; alias?: string }>,
    resolveEntity: (rawId?: string | null) => string | null,
    sceneCoord: string,
    diagnostics: string[]
): void {
    for (const al of additions) {
        const eid = resolveEntity(al.entity_id);
        const cleanAlias = String(al.alias ?? '').trim();
        const ent = eid ? memory.entities[eid] : undefined;
        if (!ent || !cleanAlias) continue;
        if (ent.canonical_name.toLowerCase() === cleanAlias.toLowerCase()) continue;
        if (ent.aliases.some((a) => a.toLowerCase() === cleanAlias.toLowerCase())) continue;
        if (!isAcceptableEntityAlias(cleanAlias, ent.canonical_name)) {
            diagnostics.push(`Skipped low-signal alias "${cleanAlias}" on ${ent.id}.`);
            continue;
        }
        if (isAliasTakenByOtherEntity(memory, ent.id, cleanAlias)) {
            diagnostics.push(`Skipped duplicate cross-entity alias "${cleanAlias}" on ${ent.id}.`);
            continue;
        }
        ent.aliases.push(cleanAlias);
        if (!Array.isArray(memory.alias_records)) memory.alias_records = [];
        memory.alias_records.push({
            id: `alias_${Date.now().toString(36)}_${memory.alias_records.length}`,
            entity_id: ent.id,
            alias: cleanAlias,
            created_coord: sceneCoord
        });
    }
}

/** Commits Call 2 state slots and custody transfers while keeping `custody_state` aligned. */
export function commitSlotsAndCustody(args: {
    memory: UnifiedStoryMemory;
    world: PostSceneWorldPayload | null;
    resolveEntity: (rawId?: string | null) => string | null;
    sceneCoord: string;
    effectiveStoryDay: number;
    proseText?: string;
    diagnostics: string[];
}): { seasonUpdatedByCall2: boolean } {
    const { memory, world, resolveEntity, sceneCoord, effectiveStoryDay, proseText = '', diagnostics } = args;
    let seasonUpdatedByCall2 = false;
    const custodyStateSetThisScene = new Set<string>();
    const sameSceneCharTransferIds = collectSameSceneCharTransferIds(memory, world?.custody_transfers, resolveEntity);
    for (const su of Array.isArray(world?.slot_updates) ? world.slot_updates : []) {
        const eid = resolveEntity(su.entity_id);
        if (!eid || !su.slot_key || !su.value) {
            diagnostics.push(`Skipped slot_update (unresolved entity/field): ${String(su.entity_id)}.${String(su.slot_key)}=${String(su.value)}`);
            continue;
        }
        if (proseText && !verifyQuoteEvidenceInProse(su.quote_evidence, proseText)) {
            diagnostics.push(`Rejected slot_update (${eid}.${su.slot_key}=${su.value}): ungrounded quote_evidence.`);
            continue;
        }
        // Require explicit character naming in quote_evidence before clearing an active away_status.
        const targetEnt = memory.entities[eid];
        if (
            targetEnt &&
            su.slot_key === 'custody_state' &&
            String(su.value).trim().toLowerCase() === 'carried'
        ) {
            const carriedCheck = canSetCustodyCarried(memory, targetEnt, sameSceneCharTransferIds);
            if (!carriedCheck.ok) {
                if (carriedCheck.reason) diagnostics.push(carriedCheck.reason);
                continue;
            }
        }
        if (
            targetEnt &&
            su.slot_key === 'away_status' &&
            String(su.value).trim().toLowerCase() === 'present_normally' &&
            getEntityAwayStatus(memory, eid) &&
            !quoteMentionsEntity(su.quote_evidence, targetEnt)
        ) {
            diagnostics.push(
                `Rejected slot_update (${eid}.away_status=present_normally): remote character not named in quote_evidence.`
            );
            continue;
        }
        if (isRedundantBaselineSlotUpdate(memory, eid, su.slot_key, su.value)) {
            diagnostics.push(`Skipped baseline default slot_update (${eid}.${su.slot_key}=${su.value}).`);
            continue;
        }
        const committed = commitSlotUpdate(
            memory,
            { entity_id: eid, slot_key: su.slot_key, value: su.value, detail_note: su.detail_note, quote_evidence: su.quote_evidence },
            sceneCoord,
            effectiveStoryDay
        );
        if (!committed) {
            diagnostics.push(`Rejected slot_update (${eid}.${su.slot_key}=${su.value}): invalid key, subtype, or enum.`);
        } else {
            if (eid === WORLD_SINGLETON_ID && committed.slot_key === 'season') {
                seasonUpdatedByCall2 = true;
            }
            if (committed.slot_key === 'custody_state') {
                custodyStateSetThisScene.add(eid);
            }
            retireContradictedHazardsAndCanon(
                memory,
                eid,
                committed.slot_key,
                committed.value,
                sceneCoord,
                diagnostics
            );
        }
    }
    for (const tr of Array.isArray(world?.custody_transfers) ? world.custody_transfers : []) {
        const oid = resolveEntity(tr.object_id);
        const hid = resolveEntity(tr.to_holder_id);
        if (!oid || !hid) {
            diagnostics.push(`Skipped custody_transfer (unresolved): ${String(tr.object_id)} -> ${String(tr.to_holder_id)}`);
            continue;
        }
        if (proseText && !verifyQuoteEvidenceInProse(tr.quote_evidence, proseText)) {
            diagnostics.push(`Rejected custody_transfer (${oid} -> ${hid}): ungrounded quote_evidence.`);
            continue;
        }
        const holderCandidate = memory.entities[hid];
        if (
            holderCandidate &&
            holderCandidate.primitive === 'character_ref' &&
            getEntityAwayStatus(memory, hid) &&
            !quoteMentionsEntity(tr.quote_evidence, holderCandidate)
        ) {
            diagnostics.push(
                `Rejected custody_transfer (${oid} -> ${hid}): remote/away character not named in quote_evidence.`
            );
            continue;
        }
        const prevHolderId = memory.entities[oid]?.attached_to ?? null;
        const res = commitCustodyTransfer(
            memory,
            { object_id: oid, to_holder_id: hid, quote_evidence: tr.quote_evidence },
            sceneCoord
        );
        if (!res.ok && res.reason) {
            diagnostics.push(res.reason);
            continue;
        }
        const objEnt = memory.entities[oid];
        const holderEnt = memory.entities[hid];
        if (objEnt && holderEnt) {
            checkCustodyQuoteMismatch(memory, objEnt, holderEnt, prevHolderId, tr.quote_evidence, diagnostics);
        }
        reconcileCustodySlotAfterPlaceTransfer(
            memory, oid, hid, custodyStateSetThisScene,
            sceneCoord, effectiveStoryDay, tr.quote_evidence, diagnostics
        );
    }
    warnCustodyStateMismatches(memory, custodyStateSetThisScene, diagnostics);
    return { seasonUpdatedByCall2 };
}

/** Commits Call 2 pinned flags with grounding, secret scrub, dedup, and supersession support. */
export function commitPinnedFlagsFromWorld(args: {
    memory: UnifiedStoryMemory;
    world: PostSceneWorldPayload | null;
    resolveEntity: (rawId?: string | null) => string | null;
    sceneCoord: string;
    unrevealedSecrets: ReadonlyArray<{ truth?: string; title?: string }>;
    castNames: readonly string[];
    proseText: string;
    diagnostics: string[];
}): void {
    const { memory, world, resolveEntity, sceneCoord, unrevealedSecrets, castNames, proseText, diagnostics } = args;
    let acceptedFlagsThisScene = 0;
    for (const pf of Array.isArray(world?.pinned_flag_creations) ? world.pinned_flag_creations : []) {
        const statement = String(pf?.statement ?? '').trim();
        if (!statement) continue;
        if (proseText && !verifyQuoteEvidenceInProse(pf.quote_evidence, proseText)) {
            diagnostics.push(`Rejected pinned_flag (ungrounded quote_evidence): ${statement.slice(0, 60)}`);
            continue;
        }
        if (unrevealedSecrets.some((sec) => sec.truth && textTellsSecret(statement, sec.truth, castNames))) continue;
        const rawFlagOrEntity = String(pf?.entity_id ?? '').trim();
        const targetFlag = rawFlagOrEntity ? memory.pinned_flags.find((f) => f.id === rawFlagOrEntity) : undefined;
        const baseEid = targetFlag ? targetFlag.entity_id : resolveEntity(pf.entity_id) || WORLD_SINGLETON_ID;
        const { flagKey, existing: keyFlag } = resolveOpenFlagByKey(memory, baseEid, pf.flag_key, resolveEntity);
        const supersedeTarget = targetFlag || keyFlag;
        if (keyFlag && keyFlag.statement.toLowerCase() === statement.toLowerCase()) continue;
        if (keyFlag && statementTokenJaccard(keyFlag.statement, statement) >= 0.85) {
            diagnostics.push(`Skipped near-unchanged flag_key update "${flagKey}" (${keyFlag.id}).`);
            continue;
        }
        const gate = canAcceptPinnedFlag(memory, statement, acceptedFlagsThisScene, supersedeTarget?.id);
        if (!gate.ok) {
            if (gate.reason) diagnostics.push(gate.reason);
            continue;
        }
        const committed = commitPinnedFlag(
            memory,
            { entity_id: baseEid, flag_key: flagKey, statement, quote_evidence: pf.quote_evidence, flag_kind: pf.flag_kind, due_day: pf.due_day },
            sceneCoord
        );
        if (committed) acceptedFlagsThisScene++;
        if (supersedeTarget && supersedeTarget.resolved_at_coord === null && committed && committed.id !== supersedeTarget.id) {
            resolvePinnedFlag(memory, supersedeTarget.id, sceneCoord);
            const via = targetFlag ? 'entity_id reference' : `flag_key "${flagKey}"`;
            diagnostics.push(`Superseded pinned_flag ${supersedeTarget.id} via ${via}.`);
        }
    }
    for (const flagId of Array.isArray(world?.resolved_pinned_flag_ids) ? world.resolved_pinned_flag_ids : []) {
        if (flagId) resolvePinnedFlag(memory, flagId, sceneCoord);
    }
}
