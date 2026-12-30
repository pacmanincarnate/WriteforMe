/**
 * @module domain/memory/deterministicPull
 * Stage 2 zero-LLM graph pull: walks parent place tree to world singleton, pulls
 * connectors, attached_to custody objects, character_ref exceptions, pinned flags,
 * direct setting canon, and Stage 1 continuous handoff bullets.
 */

import { MEMORY_LIMITS, WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type {
    CanonEntry,
    PinnedFlagRecord,
    TemporalSlotRecord,
    TrackedEntity,
    UnifiedStoryMemory
} from '@/types/memory';
import { isStatusQuoTopic } from './canonKeyHelpers';
import { queryCustodyHolderAt } from './custodyStore';
import { followMergedEntityId } from './entityCollisionGuard';
import type { ResolvedSceneEntities } from './settingResolver';
import { queryActivePinnedFlagsAt, queryActiveSlotsAt } from './stateStore';

export interface DeterministicPullOptions {
    targetCoord: string;
    effectiveStoryDay: number;
    isContinuous: boolean;
    timelineMode?: 'linear' | 'flashback' | 'parallel';
    prevCoord?: string | null;
    storyState?: ContinuityStoryState;
    /** Lowercase blueprint text used to keep mentioned objects in context. */
    sceneTextBlob?: string;
    /** When true, excludes non-'0.0' entities, slots, flags, custody, and canon stamped at `>= targetCoord`. */
    strictBefore?: boolean;
}

export interface DeterministicPullResult {
    placeChainIds: string[];
    attachedObjectIds: string[];
    stateFacts: TemporalSlotRecord[];
    custodyFacts: Array<{ object: TrackedEntity; holderName: string }>;
    pinnedFlags: PinnedFlagRecord[];
    settingCanon: CanonEntry[];
    characterCanon: CanonEntry[];
    handoffBullets: string[];
    handoffMeta?: { coord: string; storyDay: number; isCrossBreak: boolean } | null;
    effectiveStoryDay: number;
    seenStateIds: Set<string>;
    seenCanonIds: Set<string>;
}

/** Walks `parent_place_id` upward to `world_main`, guarded against cycles. */
export function walkPlaceParentChain(
    memory: UnifiedStoryMemory,
    startPlaceId: string | null
): string[] {
    const chain: string[] = [];
    const seen = new Set<string>();
    let cur = startPlaceId ? followMergedEntityId(memory, startPlaceId) : null;
    while (cur && !seen.has(cur)) {
        seen.add(cur);
        const ent = memory.entities[cur];
        if (!ent) break;
        chain.push(cur);
        cur = ent.parent_place_id ? followMergedEntityId(memory, ent.parent_place_id) : null;
    }
    if (!seen.has(WORLD_SINGLETON_ID) && memory.entities[WORLD_SINGLETON_ID]) {
        chain.push(WORLD_SINGLETON_ID);
    }
    return chain;
}

const ALWAYS_VISIBLE_OBJECT_SUBTYPES = new Set(['key_item', 'weapon', 'artifact']);
/** `custody_state` values of an object its holder does not have on them. */
export const NON_HELD_CUSTODY_VALUES = new Set(['stored', 'dropped', 'lost', 'hidden', 'confiscated']);

function parseNumericCoord(coord: string | null | undefined): [number, number] | null {
    const m = /^(\d+)\.(\d+)$/.exec(String(coord || '').trim());
    if (!m) return null;
    return [parseInt(m[1], 10), parseInt(m[2], 10)];
}

function objectMentionedInText(obj: TrackedEntity, textLower: string): boolean {
    if (!textLower) return false;
    for (const candidate of [obj.canonical_name, ...obj.aliases]) {
        const clean = String(candidate || '').trim().toLowerCase();
        if (clean.length < 3) continue;
        const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(textLower)) return true;
    }
    return false;
}

function resolveObjectLastTouchedCoord(
    memory: UnifiedStoryMemory,
    obj: TrackedEntity,
    targetCoord: string,
    storyState: ContinuityStoryState
): string {
    let best = obj.last_touched_coord || obj.created_coord || '0.0';
    if (compareSceneCoordinates(best, targetCoord, storyState) > 0) best = obj.created_coord || '0.0';
    for (const tr of memory.custody_transfers || []) {
        if (followMergedEntityId(memory, tr.object_id) !== obj.id) continue;
        if (compareSceneCoordinates(tr.valid_from_coord, targetCoord, storyState) > 0) continue;
        if (compareSceneCoordinates(tr.valid_from_coord, best, storyState) > 0) best = tr.valid_from_coord;
    }
    for (const sl of memory.state_slots) {
        if (followMergedEntityId(memory, sl.entity_id) !== obj.id) continue;
        if (compareSceneCoordinates(sl.valid_from_coord, targetCoord, storyState) > 0) continue;
        if (compareSceneCoordinates(sl.valid_from_coord, best, storyState) > 0) best = sl.valid_from_coord;
    }
    return best;
}

/** Collects `object` entities attached to active holders/places at `targetCoord`, filtering stale unmentioned props. */
function collectAttachedObjects(
    memory: UnifiedStoryMemory,
    holderIds: ReadonlySet<string>,
    activeSettingId: string | null,
    targetCoord: string,
    effectiveStoryDay: number,
    isContinuous: boolean,
    mentionTextLower: string,
    referencedEntityIds: ReadonlySet<string>,
    storyState: ContinuityStoryState,
    strictBefore: boolean
): Array<{ object: TrackedEntity; holderId: string }> {
    const objects = Object.values(memory.entities).filter((e) => {
        if (e.merged_into_id || e.primitive !== 'object') return false;
        if (
            strictBefore &&
            e.created_coord &&
            e.created_coord !== '0.0' &&
            compareSceneCoordinates(e.created_coord, targetCoord, storyState) >= 0
        ) {
            return false;
        }
        return true;
    });
    const targetPair = parseNumericCoord(targetCoord);
    const direct = new Map<string, { object: TrackedEntity; holderId: string }>();
    for (const obj of objects) {
        const holder = queryCustodyHolderAt(memory, obj.id, targetCoord, storyState, { strictBefore });
        if (!holder || !holderIds.has(holder)) continue;
        const holderEnt = memory.entities[holder];
        const isAncestorPlace = holderEnt?.primitive === 'place' && holder !== activeSettingId;
        if (holderEnt?.primitive === 'character_ref' || holderEnt?.primitive === 'place') {
            const mentioned = objectMentionedInText(obj, mentionTextLower);
            const objSlots = queryActiveSlotsAt(
                memory,
                [obj.id],
                effectiveStoryDay,
                isContinuous,
                targetCoord,
                storyState,
                { strictBefore }
            );
            const custodySlot = objSlots.find((s) => s.slot_key === 'custody_state');
            if (
                holderEnt.primitive === 'character_ref' &&
                custodySlot &&
                NON_HELD_CUSTODY_VALUES.has(custodySlot.value) &&
                !mentioned
            ) {
                continue;
            }
            const hasAbnormalSlot = objSlots.some(
                (s) => !(s.slot_key === 'custody_state' && (s.value === 'carried' || s.value === 'stored'))
            );
            const lastTouched = resolveObjectLastTouchedCoord(memory, obj, targetCoord, storyState);
            const lastPair = parseNumericCoord(lastTouched);
            const isRecent = Boolean(
                targetPair &&
                    lastPair &&
                    targetPair[0] === lastPair[0] &&
                    targetPair[1] - lastPair[1] >= 0 &&
                    targetPair[1] - lastPair[1] <= MEMORY_LIMITS.maxIdleObjectScenes
            );
            const keep = isAncestorPlace
                ? mentioned || ALWAYS_VISIBLE_OBJECT_SUBTYPES.has(obj.subtype) || hasAbnormalSlot
                : mentioned ||
                  ALWAYS_VISIBLE_OBJECT_SUBTYPES.has(obj.subtype) ||
                  referencedEntityIds.has(obj.id) ||
                  hasAbnormalSlot ||
                  isRecent;
            if (!keep) continue;
        }
        direct.set(obj.id, { object: obj, holderId: holder });
    }
    // 1-hop container expansion (e.g. key inside a bag held by a present character).
    const containerIds = new Set(direct.keys());
    for (const obj of objects) {
        if (direct.has(obj.id)) continue;
        const holder = queryCustodyHolderAt(memory, obj.id, targetCoord, storyState, { strictBefore });
        if (holder && containerIds.has(holder)) {
            direct.set(obj.id, { object: obj, holderId: holder });
        }
    }
    return Array.from(direct.values());
}

/** Executes Stage 2 deterministic memory pull for a resolved scene. */
export function runDeterministicPull(
    memory: UnifiedStoryMemory,
    resolved: ResolvedSceneEntities,
    opts: DeterministicPullOptions
): DeterministicPullResult {
    const storyState = opts.storyState || {};
    const strictBefore = Boolean(opts.strictBefore);
    const isEntityVisible = (entityId: string): boolean => {
        if (!strictBefore) return true;
        const ent = memory.entities[followMergedEntityId(memory, entityId)];
        if (!ent || !ent.created_coord || ent.created_coord === '0.0') return true;
        return compareSceneCoordinates(ent.created_coord, opts.targetCoord, storyState) < 0;
    };
    let handoffBullets: string[] = [];
    let handoffMeta: DeterministicPullResult['handoffMeta'] = null;
    if (memory.scene_handoffs.length > 0) {
        const earlier = memory.scene_handoffs
            .filter((h) => compareSceneCoordinates(h.coord, opts.targetCoord, storyState) < 0)
            .sort((a, b) => compareSceneCoordinates(b.coord, a.coord, storyState));
        const chosen = opts.prevCoord
            ? earlier.find((h) => compareSceneCoordinates(h.coord, opts.prevCoord, storyState) === 0) || earlier[0]
            : earlier[0];
        if (chosen) {
            const isRecentCrossBreak =
                opts.timelineMode !== 'flashback' &&
                Math.abs(opts.effectiveStoryDay - chosen.story_day) <= 7;
            if (opts.isContinuous || isRecentCrossBreak) {
                const limit = opts.isContinuous
                    ? MEMORY_LIMITS.maxHandoffBullets
                    : MEMORY_LIMITS.maxCrossBreakHandoffBullets;
                handoffBullets = chosen.bullets.slice(0, limit);
                handoffMeta = {
                    coord: chosen.coord,
                    storyDay: chosen.story_day,
                    isCrossBreak: !opts.isContinuous
                };
            }
        }
    }

    const placeChainIds = walkPlaceParentChain(memory, resolved.settingId).filter(isEntityVisible);
    const primaryHolders = new Set<string>([
        ...resolved.presentCharacterIds.filter(isEntityVisible),
        ...placeChainIds,
        ...resolved.connectorIds.filter(isEntityVisible)
    ]);
    const mentionTextLower = [opts.sceneTextBlob || '', ...handoffBullets].join('\n').toLowerCase();
    const referencedEntityIds = new Set<string>();
    for (const flag of memory.pinned_flags) {
        if (
            flag.resolved_at_coord === null ||
            compareSceneCoordinates(flag.resolved_at_coord, opts.targetCoord, storyState) > 0
        ) {
            if (flag.entity_id !== WORLD_SINGLETON_ID) {
                referencedEntityIds.add(followMergedEntityId(memory, flag.entity_id));
            }
        }
    }
    for (const canon of memory.canon_entries) {
        if (canon.status !== 'active') continue;
        for (const eid of canon.entity_ids) {
            if (eid !== WORLD_SINGLETON_ID) referencedEntityIds.add(followMergedEntityId(memory, eid));
        }
    }
    const attachedEntries = collectAttachedObjects(
        memory,
        primaryHolders,
        resolved.settingId,
        opts.targetCoord,
        opts.effectiveStoryDay,
        opts.isContinuous,
        mentionTextLower,
        referencedEntityIds,
        storyState,
        strictBefore
    );
    const attachedObjectIds = attachedEntries.map((entry) => entry.object.id);

    const allActiveEntityIds = Array.from(
        new Set<string>([
            ...placeChainIds,
            ...resolved.connectorIds.filter(isEntityVisible),
            ...attachedObjectIds,
            ...resolved.presentCharacterIds.filter(isEntityVisible),
            ...resolved.mentionedCharacterIds.filter(isEntityVisible),
            ...resolved.groupIds.filter(isEntityVisible)
        ])
    );

    const stateFacts = queryActiveSlotsAt(
        memory,
        allActiveEntityIds,
        opts.effectiveStoryDay,
        opts.isContinuous,
        opts.targetCoord,
        storyState,
        { strictBefore }
    );
    const seenStateIds = new Set(stateFacts.map((s) => s.id));

    const custodyFacts = attachedEntries.map(({ object, holderId }) => {
        const holder = memory.entities[holderId];
        return { object, holderName: holder?.canonical_name || holderId };
    });

    const activeEntitySet = new Set(allActiveEntityIds);
    const hazardScopeSet = new Set<string>([
        ...placeChainIds,
        ...resolved.connectorIds,
        ...attachedObjectIds,
        ...resolved.groupIds
    ]);
    const isOverdueFlag = (f: PinnedFlagRecord): boolean =>
        typeof f.due_day === 'number' && f.due_day < opts.effectiveStoryDay;
    const pinnedFlags = queryActivePinnedFlagsAt(
        memory,
        allActiveEntityIds,
        opts.targetCoord,
        storyState,
        { strictBefore }
    )
        .filter((f) => {
            if (f.flag_kind !== 'hazard') return true;
            const eid = followMergedEntityId(memory, f.entity_id);
            if (eid === WORLD_SINGLETON_ID) return true;
            if (hazardScopeSet.has(eid)) return true;
            return memory.entities[eid]?.primitive === 'character_ref' && resolved.presentCharacterIds.includes(eid);
        })
        .sort((a, b) => {
            const aOver = isOverdueFlag(a) ? 1 : 0;
            const bOver = isOverdueFlag(b) ? 1 : 0;
            if (aOver !== bOver) return aOver - bOver;
            const aDue = typeof a.due_day === 'number' ? 1 : 0;
            const bDue = typeof b.due_day === 'number' ? 1 : 0;
            if (aDue !== bDue) return bDue - aDue;
            const aSpec = a.entity_id !== WORLD_SINGLETON_ID && activeEntitySet.has(followMergedEntityId(memory, a.entity_id)) ? 1 : 0;
            const bSpec = b.entity_id !== WORLD_SINGLETON_ID && activeEntitySet.has(followMergedEntityId(memory, b.entity_id)) ? 1 : 0;
            if (aSpec !== bSpec) return bSpec - aSpec;
            return compareSceneCoordinates(b.created_coord, a.created_coord, storyState);
        })
        .slice(0, MEMORY_LIMITS.maxActivePinnedFlagsInPrompt);

    const directCanonEntitySet = new Set<string>([
        ...placeChainIds.filter((id) => id !== WORLD_SINGLETON_ID),
        ...resolved.groupIds,
        ...resolved.connectorIds,
        ...attachedObjectIds
    ]);
    const settingCanon = memory.canon_entries
        .filter((c) => c.status === 'active' && !isStatusQuoTopic(c.topic))
        .filter((c) => {
            const validFrom = c.valid_from_coord || c.created_coord || '0.0';
            const cmp = compareSceneCoordinates(validFrom, opts.targetCoord, storyState);
            if (strictBefore ? (validFrom !== '0.0' && cmp >= 0) : cmp > 0) return false;
            return c.entity_ids.some((id) =>
                directCanonEntitySet.has(followMergedEntityId(memory, id))
            );
        })
        .sort((a, b) => {
            if (a.authority !== b.authority) {
                return a.authority === 'user_canon' ? -1 : 1;
            }
            return (b.salience || 0) - (a.salience || 0);
        })
        .slice(0, MEMORY_LIMITS.maxCanonPerSetting);

    const settingCanonIds = new Set(settingCanon.map((c) => c.id));
    const presentCharSet = new Set(resolved.presentCharacterIds.map((id) => followMergedEntityId(memory, id)));
    const blobLower = (opts.sceneTextBlob || '').toLowerCase();
    const cueScore = (c: CanonEntry): number => {
        if (!blobLower) return 0;
        const words = `${c.topic || ''} ${c.statement}`
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length >= 5);
        const uniq = new Set(words);
        let hits = 0;
        for (const w of uniq) {
            if (blobLower.includes(w)) hits++;
        }
        return hits;
    };
    const characterCanon =
        presentCharSet.size === 0
            ? []
            : memory.canon_entries
                  .filter((c) => c.status === 'active' && !settingCanonIds.has(c.id) && !isStatusQuoTopic(c.topic))
                  .filter((c) => {
                      const validFrom = c.valid_from_coord || c.created_coord || '0.0';
                      const cmp = compareSceneCoordinates(validFrom, opts.targetCoord, storyState);
                      if (strictBefore ? (validFrom !== '0.0' && cmp >= 0) : cmp > 0) return false;
                      return c.entity_ids.some((id) => presentCharSet.has(followMergedEntityId(memory, id)));
                  })
                  .sort((a, b) => {
                      if (a.authority !== b.authority) return a.authority === 'user_canon' ? -1 : 1;
                      const cueDiff = cueScore(b) - cueScore(a);
                      if (cueDiff !== 0) return cueDiff;
                      return (b.salience || 0) - (a.salience || 0);
                  })
                  .slice(0, MEMORY_LIMITS.maxCanonPerCast);

    const seenCanonIds = new Set([...settingCanonIds, ...characterCanon.map((c) => c.id)]);

    return {
        placeChainIds,
        attachedObjectIds,
        stateFacts,
        custodyFacts,
        pinnedFlags,
        settingCanon,
        characterCanon,
        handoffBullets,
        handoffMeta,
        effectiveStoryDay: opts.effectiveStoryDay,
        seenStateIds,
        seenCanonIds
    };
}
