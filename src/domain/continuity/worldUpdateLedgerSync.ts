/**
 * @module domain/continuity/worldUpdateLedgerSync
 * Hard continuity ledger synchronization: legacy valence pruning, resolved-fact marking,
 * and permanent/transient supersession with earliest-fact-wins protection.
 */

import { isLegacyValenceEntry } from '@/domain/story';
import { STOPWORDS } from '@/utils';
import { canonicalizeTrackingSlot, classifyFactPersistence } from './ledger';
import type { WorldUpdatesPayload } from './worldUpdateTypes';

function normalizedLedgerKeyTokens(key: string, entityId = ''): string[] {
    const entTokens = new Set(
        String(entityId || '')
            .toLowerCase()
            .replace(/^char_/, '')
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length >= 2)
    );
    return String(key || '')
        .toLowerCase()
        .replace(/['’]s\b/g, '')
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !entTokens.has(t));
}

/**
 * True when two continuity keys in the same category refer to the same underlying fact
 * despite wording order differences (e.g. "Darren Desk Photo of Kayla" vs "Kayla Photo at Eight on Desk").
 */
export function areNearDuplicateLedgerKeys(
    keyA: string,
    keyB: string,
    entityA = '',
    entityB = ''
): boolean {
    const a = normalizedLedgerKeyTokens(keyA, entityA);
    const b = normalizedLedgerKeyTokens(keyB, entityB);
    if (a.length === 0 || b.length === 0) return false;
    const setA = new Set(a);
    const setB = new Set(b);
    let intersection = 0;
    for (const tok of setA) {
        if (setB.has(tok)) intersection++;
    }
    if (intersection === 0) return false;
    const union = setA.size + setB.size - intersection;
    const jaccard = union > 0 ? intersection / union : 0;
    if (jaccard >= 0.6) return true;
    const minSize = Math.min(setA.size, setB.size);
    return minSize >= 2 && intersection === minSize;
}

export function syncWorldUpdateLedger(
    baseLedger: Array<Record<string, unknown>>,
    updates: WorldUpdatesPayload,
    sceneRef: string,
    validAct: number,
    validSeq: number,
    validScn: number
): Array<Record<string, unknown>> {
    const newLedger = (baseLedger || [])
        .filter((e) => e && !isLegacyValenceEntry(e))
        .map((e) => ({ ...e }));

if (Array.isArray(updates.resolved_facts) && updates.resolved_facts.length > 0) {
    const resolvedTokens = new Set(
        updates.resolved_facts
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
    );
    if (resolvedTokens.size > 0) {
        for (let i = 0; i < newLedger.length; i++) {
            const entry = newLedger[i];
            if (entry.status === 'resolved' || entry.resolved_at_scene) continue;
            const tag = String(entry.tracking_tag || '').trim().toLowerCase();
            const key = String(entry.key || '').trim().toLowerCase();
            if ((tag && resolvedTokens.has(tag)) || (key && resolvedTokens.has(key))) {
                newLedger[i] = {
                    ...entry,
                    status: 'resolved',
                    resolved_at_scene: sceneRef
                };
            }
        }
    }
}

const cFacts =
    updates.continuity_facts || updates.continuity_updates || updates.hard_facts || [];
if (Array.isArray(cFacts) && cFacts.length > 0) {
    cFacts.forEach((cf) => {
        const category = cf.category || 'Fact';
        if (category.trim().toLowerCase() === 'opinion') return;
        const key = (cf.key || cf.subject || cf.name || 'Fact').trim();
        const value = (cf.detail || cf.fact || cf.value || cf.description || '').trim();
        if (!key || !value) return;

        const entityId = (cf.character || cf.entity_id || cf.character_id || '').trim();
        const persistence = classifyFactPersistence(
            category,
            key,
            value,
            typeof cf.persistence === 'string' ? cf.persistence : undefined
        );
        const trackingSlot = canonicalizeTrackingSlot(category, entityId, key, persistence);
        const tag =
            cf.tracking_tag ||
            (entityId
                ? `entity:${entityId}:${key.toLowerCase().replace(/\s+/g, '_')}`
                : `fact:${category.toLowerCase()}:${key.toLowerCase().replace(/\s+/g, '_')}`);
        const src = cf.source_scene || sceneRef;

        if (persistence === 'permanent') {
            const existingPermIdx = newLedger.findIndex(
                (e) =>
                    e.status !== 'resolved' &&
                    !e.resolved_at_scene &&
                    (e.persistence === 'permanent' || !e.persistence) &&
                    ((e.tracking_tag && e.tracking_tag === tag) ||
                        (typeof e.key === 'string' &&
                            String(e.category || '').toLowerCase() === category.toLowerCase() &&
                            (e.key.toLowerCase() === key.toLowerCase() ||
                                areNearDuplicateLedgerKeys(
                                    e.key,
                                    key,
                                    String(e.entity_id || ''),
                                    entityId
                                ))))
            );
            if (existingPermIdx !== -1 && cf.is_intentional_change !== true) {
                // Earliest-established-fact wins unless explicitly marked as an intentional change
                return;
            }
            if (existingPermIdx !== -1) {
                newLedger.splice(existingPermIdx, 1);
            }
        } else {
            // Transient fact: supersede any prior active transient entry in the same slot or matching tag/key
            for (let i = 0; i < newLedger.length; i++) {
                const e = newLedger[i];
                if (e.status === 'resolved' || e.resolved_at_scene) continue;
                const ePersistence =
                    typeof e.persistence === 'string' && e.persistence.trim()
                        ? e.persistence.trim().toLowerCase()
                        : 'permanent';
                if (ePersistence === 'permanent') continue;

                const sameSlot =
                    Boolean(trackingSlot) &&
                    (e.tracking_slot === trackingSlot || e.tracking_tag === trackingSlot);
                const sameTag = Boolean(e.tracking_tag && e.tracking_tag === tag);
                const sameKey =
                    typeof e.key === 'string' &&
                    String(e.category || '').toLowerCase() === category.toLowerCase() &&
                    (e.key.toLowerCase() === key.toLowerCase() ||
                        areNearDuplicateLedgerKeys(
                            e.key,
                            key,
                            String(e.entity_id || ''),
                            entityId
                        )) &&
                    (!entityId ||
                        !e.entity_id ||
                        String(e.entity_id || '').toLowerCase() === entityId.toLowerCase());

                if (sameSlot || sameTag || sameKey) {
                    newLedger[i] = {
                        ...e,
                        status: 'resolved',
                        resolved_at_scene: sceneRef
                    };
                }
            }
        }

        const entry: Record<string, unknown> = {
            key,
            value,
            category,
            source_scene: src,
            valid_from_act: cf.valid_from_act || validAct,
            valid_from_sequence: cf.valid_from_sequence || validSeq,
            valid_from_scene: cf.valid_from_scene || validScn,
            entity_id: entityId,
            tracking_tag: tag,
            ...(trackingSlot ? { tracking_slot: trackingSlot } : {}),
            persistence,
            created_at: Date.now(),
            status: 'active'
        };

        newLedger.push(entry);
    });
}
    return newLedger;
}
