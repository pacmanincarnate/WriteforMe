/**
 * @module domain/continuity/worldUpdateLoreRels
 * Lore topic merge with intentional-change overrides and pairwise relationship endpoint
 * updates with trust clamping and hidden-tension lifecycle.
 */

export { syncWorldUpdateRelationships } from './worldUpdateRelationships';

import type {
    ProcessedLoreEntry,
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
