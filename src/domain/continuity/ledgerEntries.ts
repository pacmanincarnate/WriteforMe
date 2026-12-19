/**
 * @module domain/continuity/ledgerEntries
 * Continuity fact persistence classification, canonical supersession slot mapping, and
 * normalized ledger entry creation.
 */

import type { CreateContinuityEntryInput } from './ledgerTypes';
import { classifyFactPersistence, canonicalizeTrackingSlot } from './ledgerPersistence';

/** Creates a normalized continuity ledger entry with canonical defaults. */
export function createContinuityEntry(
    input: CreateContinuityEntryInput
): Record<string, unknown> {
    const category = input.category || 'Fact';
    const key = input.key.trim();
    const value = input.value.trim();
    const entityId = input.entity_id || '';
    const persistence = classifyFactPersistence(category, key, value, input.persistence);
    const trackingSlot =
        input.tracking_slot || canonicalizeTrackingSlot(category, entityId, key, persistence);
    const tag =
        input.tracking_tag ||
        (entityId
            ? `entity:${entityId}:${key.toLowerCase().replace(/\s+/g, '_')}`
            : `fact:${category.toLowerCase()}:${key.toLowerCase().replace(/\s+/g, '_')}`);
    return {
        key,
        value,
        category,
        source_scene: input.source_scene || '',
        valid_from_act: input.valid_from_act || 1,
        valid_from_sequence: input.valid_from_sequence || 1,
        valid_from_scene: input.valid_from_scene || 1,
        entity_id: entityId,
        tracking_tag: tag,
        ...(trackingSlot ? { tracking_slot: trackingSlot } : {}),
        persistence,
        created_at: Date.now(),
        status: input.status || 'active'
    };
}
