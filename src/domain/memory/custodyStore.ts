/**
 * @module domain/memory/custodyStore
 * Bi-temporal object custody tracking (`custody_transfers`) with cycle protection
 * and cached `TrackedEntity.attached_to` head projection.
 */

import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type { CustodyTransferRecord, UnifiedStoryMemory } from '@/types/memory';
import { followMergedEntityId } from './entityCollisionGuard';

let transferSeq = 0;
function nextTransferId(): string {
    transferSeq = (transferSeq + 1) % 1_000_000;
    return `cust_${Date.now().toString(36)}_${transferSeq.toString(36)}`;
}

export interface CommitCustodyTransferInput {
    object_id: string;
    to_holder_id: string;
    quote_evidence?: string;
}

export interface CommitCustodyTransferResult {
    ok: boolean;
    record?: CustodyTransferRecord;
    reason?: string;
}

function wouldCreateContainmentCycle(
    memory: UnifiedStoryMemory,
    objectId: string,
    toHolderId: string
): boolean {
    if (objectId === toHolderId) return true;
    const seen = new Set<string>([objectId]);
    let cur: string | null | undefined = toHolderId;
    while (cur && !seen.has(cur)) {
        seen.add(cur);
        const ent = memory.entities[cur];
        if (!ent || !ent.attached_to) return false;
        const next = followMergedEntityId(memory, ent.attached_to);
        if (next === objectId) return true;
        cur = next;
    }
    return Boolean(cur && cur === objectId);
}

/**
 * Rebuilds cached `TrackedEntity.attached_to` heads from currently open `custody_transfers`
 * spans. Objects that have never had a transfer record retain their legacy/initial `attached_to`.
 */
export function rebuildAttachedToHeads(memory: UnifiedStoryMemory): void {
    const transfers = memory.custody_transfers;
    if (!Array.isArray(transfers) || transfers.length === 0) return;

    const latestByObject = new Map<string, CustodyTransferRecord>();
    for (const tr of transfers) {
        if (!tr || tr.valid_until_coord !== null) continue;
        const oid = followMergedEntityId(memory, tr.object_id);
        latestByObject.set(oid, tr);
    }
    for (const [objectId, tr] of latestByObject.entries()) {
        const ent = memory.entities[objectId];
        if (ent && ent.primitive === 'object') {
            ent.attached_to = followMergedEntityId(memory, tr.to_holder_id);
        }
    }
}

/**
 * Non-destructively transfers an object's custody at `coord`, closing any prior open span
 * and updating `entity.attached_to`. Rejects self/container cycles and missing entities.
 */
export function commitCustodyTransfer(
    memory: UnifiedStoryMemory,
    input: CommitCustodyTransferInput,
    coord: string
): CommitCustodyTransferResult {
    const objectId = followMergedEntityId(memory, input.object_id);
    const toHolderId = followMergedEntityId(memory, input.to_holder_id);
    const objEnt = memory.entities[objectId];
    if (!objEnt || objEnt.primitive !== 'object') {
        return { ok: false, reason: `Object "${input.object_id}" not found or not an object entity.` };
    }
    const holderEnt = memory.entities[toHolderId];
    if (!holderEnt) {
        return { ok: false, reason: `Target holder "${input.to_holder_id}" not found.` };
    }
    if (wouldCreateContainmentCycle(memory, objectId, toHolderId)) {
        return { ok: false, reason: `Custody transfer ${objectId} -> ${toHolderId} would create a cycle.` };
    }

    const fromHolderId = objEnt.attached_to ? followMergedEntityId(memory, objEnt.attached_to) : null;
    if (fromHolderId === toHolderId && (memory.custody_transfers || []).some((t) => t.valid_until_coord === null && followMergedEntityId(memory, t.object_id) === objectId)) {
        return { ok: true };
    }

    if (!Array.isArray(memory.custody_transfers)) memory.custody_transfers = [];
    for (const tr of memory.custody_transfers) {
        if (tr.valid_until_coord === null && followMergedEntityId(memory, tr.object_id) === objectId) {
            tr.valid_until_coord = coord;
        }
    }

    const record: CustodyTransferRecord = {
        id: nextTransferId(),
        object_id: objectId,
        from_holder_id: fromHolderId,
        to_holder_id: toHolderId,
        created_coord: coord,
        valid_from_coord: coord,
        valid_until_coord: null,
        ...(input.quote_evidence?.trim() ? { quote_evidence: input.quote_evidence.trim() } : {})
    };
    memory.custody_transfers.push(record);
    objEnt.attached_to = toHolderId;
    return { ok: true, record };
}

/**
 * Resolves who held `objectId` at `targetCoord` for flashbacks and historical queries.
 * Falls back to `entity.attached_to` when no transfer history spans `targetCoord`.
 */
export function queryCustodyHolderAt(
    memory: UnifiedStoryMemory,
    objectId: string,
    targetCoord: string,
    storyState: ContinuityStoryState = {}
): string | null {
    const oid = followMergedEntityId(memory, objectId);
    const transfers = memory.custody_transfers;
    if (Array.isArray(transfers) && transfers.length > 0) {
        let best: CustodyTransferRecord | null = null;
        for (const tr of transfers) {
            if (followMergedEntityId(memory, tr.object_id) !== oid) continue;
            if (compareSceneCoordinates(tr.valid_from_coord, targetCoord, storyState) > 0) continue;
            if (
                tr.valid_until_coord !== null &&
                compareSceneCoordinates(tr.valid_until_coord, targetCoord, storyState) <= 0
            ) {
                continue;
            }
            if (
                !best ||
                compareSceneCoordinates(tr.valid_from_coord, best.valid_from_coord, storyState) >= 0
            ) {
                best = tr;
            }
        }
        if (best) return followMergedEntityId(memory, best.to_holder_id);

        // If the object has transfer history strictly after targetCoord, use its earliest `from_holder_id`.
        const futureForObj = transfers
            .filter(
                (tr) =>
                    followMergedEntityId(memory, tr.object_id) === oid &&
                    compareSceneCoordinates(tr.valid_from_coord, targetCoord, storyState) > 0
            )
            .sort((a, b) => compareSceneCoordinates(a.valid_from_coord, b.valid_from_coord, storyState));
        if (futureForObj.length > 0) {
            return futureForObj[0].from_holder_id
                ? followMergedEntityId(memory, futureForObj[0].from_holder_id)
                : null;
        }
    }

    const ent = memory.entities[oid];
    return ent?.attached_to ? followMergedEntityId(memory, ent.attached_to) : null;
}
