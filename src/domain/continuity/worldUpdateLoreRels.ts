/**
 * @module domain/continuity/worldUpdateLoreRels
 * Lore topic merge with intentional-change overrides and pairwise relationship endpoint
 * updates with trust clamping and hidden-tension lifecycle.
 */

import { resolveRelationshipEndpoints } from './entityIds';
import type {
    ProcessedLoreEntry,
    RelationshipRecord,
    RelationshipUpdateDelta,
    WorldUpdateStoryState
} from './worldUpdateTypes';

export function syncWorldUpdateLore(
    baseStory: WorldUpdateStoryState,
    processedLoreStart: ReadonlyArray<ProcessedLoreEntry>
): ProcessedLoreEntry[] {
    const newLore: ProcessedLoreEntry[] = [...(baseStory.lore || [])];
if (processedLoreStart && processedLoreStart.length > 0) {
    processedLoreStart.forEach((pItem) => {
        const targetTopic = String(pItem.merged_from_topic || pItem.topic || '')
            .trim()
            .toLowerCase();
        const existingIdx = newLore.findIndex((l) => {
            const lTopic = String(l.topic || '')
                .trim()
                .toLowerCase();
            return (
                (Boolean(pItem.is_merged) &&
                    Boolean(pItem.merged_from_topic) &&
                    l.topic === pItem.merged_from_topic) ||
                (Boolean(targetTopic) && lTopic === targetTopic)
            );
        });

        if (existingIdx !== -1) {
            const existing = newLore[existingIdx];
            const hasExistingDetail =
                typeof existing.detail === 'string' && existing.detail.trim().length > 0;
            if (hasExistingDetail && pItem.is_intentional_change !== true) {
                return;
            }
            newLore[existingIdx] = { ...existing, ...pItem };
        } else {
            newLore.push(pItem);
        }
    });
}
    return newLore;
}

export function syncWorldUpdateRelationships<TStory extends WorldUpdateStoryState>(
    baseStory: TStory,
    relationshipUpdates: RelationshipUpdateDelta[] | undefined,
    newCast: Array<{ name?: string }>,
    activeActNum: number | string,
    activeSceneNum: number | string
): Record<string, RelationshipRecord> {
    const newRels: Record<string, RelationshipRecord> = { ...(baseStory.relationships || {}) };
if (relationshipUpdates) {
    relationshipUpdates.forEach((up) => {
        const { from: resolvedFroms, to: resolvedTos } = resolveRelationshipEndpoints(
            up.from,
            up.to,
            newCast
        );
        if (resolvedFroms.length === 0 || resolvedTos.length === 0) return;
        for (const fromName of resolvedFroms) {
            for (const toName of resolvedTos) {
                if (fromName === toName) continue;
                const key = `${fromName}->${toName}`;
                if (!newRels[key]) {
                    newRels[key] = { current: '', history: [] };
                } else {
                    newRels[key] = {
                        ...newRels[key],
                        history: [...(newRels[key].history || [])]
                    };
                }
                newRels[key].current = up.new_feeling || '';
                if (up.trust_level !== undefined && up.trust_level !== null) {
                    const trimmedTrust =
                        typeof up.trust_level === 'string' ? up.trust_level.trim() : '';
                    const parsedTrust =
                        typeof up.trust_level === 'number'
                            ? up.trust_level
                            : typeof up.trust_level === 'string' && trimmedTrust.length > 0
                              ? Number(trimmedTrust)
                              : NaN;
                    if (Number.isFinite(parsedTrust)) {
                        newRels[key].trust_level = Math.max(1, Math.min(10, Math.round(parsedTrust)));
                    }
                }
                if (up.hidden_tension !== undefined) {
                    const trimmedTension =
                        typeof up.hidden_tension === 'string' ? up.hidden_tension.trim() : '';
                    if (
                        up.hidden_tension === null ||
                        trimmedTension.length === 0 ||
                        /^(?:none|null|n\/a|resolved)$/i.test(trimmedTension)
                    ) {
                        delete newRels[key].hidden_tension;
                    } else {
                        newRels[key].hidden_tension = trimmedTension;
                    }
                }
                newRels[key].history.push({
                    chapter: `Act ${activeActNum}, Scene ${activeSceneNum}`,
                    change: `${up.new_feeling || ''} (${up.trigger || ''})`
                });
            }
        }
    });
}
    return newRels;
}
