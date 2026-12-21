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
import { queryCustodyHolderAt } from './custodyStore';
import { followMergedEntityId } from './entityCollisionGuard';
import type { ResolvedSceneEntities } from './settingResolver';
import { queryActivePinnedFlagsAt, queryActiveSlotsAt } from './stateStore';

export interface DeterministicPullOptions {
    targetCoord: string;
    effectiveStoryDay: number;
    isContinuous: boolean;
    prevCoord?: string | null;
    storyState?: ContinuityStoryState;
}

export interface DeterministicPullResult {
    placeChainIds: string[];
    attachedObjectIds: string[];
    stateFacts: TemporalSlotRecord[];
    custodyFacts: Array<{ object: TrackedEntity; holderName: string }>;
    pinnedFlags: PinnedFlagRecord[];
    settingCanon: CanonEntry[];
    handoffBullets: string[];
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

/** Collects `object` entities attached to active holders/places at `targetCoord`, plus 1-hop contained objects. */
function collectAttachedObjects(
    memory: UnifiedStoryMemory,
    holderIds: ReadonlySet<string>,
    targetCoord: string,
    storyState: ContinuityStoryState
): Array<{ object: TrackedEntity; holderId: string }> {
    const objects = Object.values(memory.entities).filter(
        (e) => !e.merged_into_id && e.primitive === 'object'
    );
    const direct = new Map<string, { object: TrackedEntity; holderId: string }>();
    for (const obj of objects) {
        const holder = queryCustodyHolderAt(memory, obj.id, targetCoord, storyState);
        if (holder && holderIds.has(holder)) {
            direct.set(obj.id, { object: obj, holderId: holder });
        }
    }
    // 1-hop container expansion (e.g. key inside a bag held by a present character).
    const containerIds = new Set(direct.keys());
    for (const obj of objects) {
        if (direct.has(obj.id)) continue;
        const holder = queryCustodyHolderAt(memory, obj.id, targetCoord, storyState);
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
    const placeChainIds = walkPlaceParentChain(memory, resolved.settingId);
    const primaryHolders = new Set<string>([
        ...resolved.presentCharacterIds,
        ...placeChainIds,
        ...resolved.connectorIds
    ]);
    const attachedEntries = collectAttachedObjects(memory, primaryHolders, opts.targetCoord, storyState);
    const attachedObjectIds = attachedEntries.map((entry) => entry.object.id);

    const allActiveEntityIds = Array.from(
        new Set<string>([
            ...placeChainIds,
            ...resolved.connectorIds,
            ...attachedObjectIds,
            ...resolved.presentCharacterIds,
            ...resolved.mentionedCharacterIds,
            ...resolved.groupIds
        ])
    );

    const stateFacts = queryActiveSlotsAt(
        memory,
        allActiveEntityIds,
        opts.effectiveStoryDay,
        opts.isContinuous,
        opts.targetCoord,
        storyState
    );
    const seenStateIds = new Set(stateFacts.map((s) => s.id));

    const custodyFacts = attachedEntries.map(({ object, holderId }) => {
        const holder = memory.entities[holderId];
        return { object, holderName: holder?.canonical_name || holderId };
    });

    const pinnedFlags = queryActivePinnedFlagsAt(
        memory,
        allActiveEntityIds,
        opts.targetCoord,
        storyState
    );

    const directCanonEntitySet = new Set<string>([
        ...placeChainIds.filter((id) => id !== WORLD_SINGLETON_ID),
        ...resolved.groupIds,
        ...resolved.connectorIds,
        ...attachedObjectIds
    ]);
    const settingCanon = memory.canon_entries
        .filter((c) => c.status === 'active')
        .filter((c) => {
            const validFrom = c.valid_from_coord || c.created_coord || '0.0';
            if (compareSceneCoordinates(validFrom, opts.targetCoord, storyState) > 0) return false;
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

    const seenCanonIds = new Set(settingCanon.map((c) => c.id));

    let handoffBullets: string[] = [];
    if (opts.isContinuous && memory.scene_handoffs.length > 0) {
        const earlier = memory.scene_handoffs
            .filter((h) => compareSceneCoordinates(h.coord, opts.targetCoord, storyState) < 0)
            .sort((a, b) => compareSceneCoordinates(b.coord, a.coord, storyState));
        const chosen = opts.prevCoord
            ? earlier.find((h) => compareSceneCoordinates(h.coord, opts.prevCoord, storyState) === 0) || earlier[0]
            : earlier[0];
        if (chosen) {
            handoffBullets = chosen.bullets.slice(0, MEMORY_LIMITS.maxHandoffBullets);
        }
    }

    return {
        placeChainIds,
        attachedObjectIds,
        stateFacts,
        custodyFacts,
        pinnedFlags,
        settingCanon,
        handoffBullets,
        seenStateIds,
        seenCanonIds
    };
}
