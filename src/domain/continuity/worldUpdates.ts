/**
 * @module domain/continuity/worldUpdates
 * Pure post-scene continuity synchronization across cast profiles, world lore, relationships,
 * hard continuity ledger, and living character states.
 */

import { rollbackCastTimelineToCoord, type CastTimelineStoryState } from '@/domain/cast';
import { parseSceneCoordinates, type ContinuityStoryState } from './ledger';
import { syncWorldUpdateCast } from './worldUpdateCastSync';
import { syncWorldUpdateLore } from './worldUpdateLoreRels';
import { syncWorldUpdateRelationships } from './worldUpdateRelationships';
import { syncWorldUpdateLedger } from './worldUpdateLedgerSync';
import { syncWorldUpdateCharacterStates } from './worldUpdateStates';
import type { WorldUpdatesPayload, WorldUpdateStoryState } from './worldUpdateTypes';

export * from './worldUpdateTypes';
export { areNearDuplicateLedgerKeys } from './worldUpdateLedgerSync';
export { syncWorldUpdateCast } from './worldUpdateCastSync';
export { syncWorldUpdateCharacterStates } from './worldUpdateStates';
export { syncWorldUpdateRelationships } from './worldUpdateRelationships';

/** Applies post-scene Archivist world updates immutably onto a story snapshot. */
export function applyWorldUpdates<TStory extends WorldUpdateStoryState>(
    baseStory: TStory,
    updates: WorldUpdatesPayload | null | undefined,
    processedLoreStart: ReadonlyArray<import('./worldUpdateTypes').ProcessedLoreEntry> = [],
    activeActNum: number | string = 1,
    activeSceneNum: number | string = 1
): TStory {
    if (!baseStory || !updates) return baseStory;

    const coords = parseSceneCoordinates(
        activeSceneNum,
        baseStory as unknown as ContinuityStoryState
    );
    const parsedAct = Number(activeActNum);
    const validAct = Number.isFinite(parsedAct) && parsedAct > 0 ? parsedAct : coords.act || 1;
    const validSeq = coords.sequence || 1;
    const validScn = coords.scene || 1;
    const sceneCoord =
        typeof activeSceneNum === 'string' && activeSceneNum.includes('.')
            ? activeSceneNum.trim()
            : `${validAct}.${validScn}`;

    const newCast = syncWorldUpdateCast(baseStory, updates, sceneCoord);
    const newLore = syncWorldUpdateLore(baseStory, processedLoreStart);
    const newRels = syncWorldUpdateRelationships(
        baseStory,
        updates.relationship_updates,
        newCast,
        activeActNum,
        activeSceneNum
    );
    const sceneRef =
        typeof activeSceneNum === 'string' && activeSceneNum.includes('.')
            ? `Scene ${activeSceneNum}`
            : `Act ${validAct}, Scene ${validScn}`;
    const newLedger = syncWorldUpdateLedger(
        baseStory.continuity_ledger || [],
        updates,
        sceneRef,
        validAct,
        validSeq,
        validScn
    );
    const newCharStates = syncWorldUpdateCharacterStates(
        baseStory,
        updates,
        newCast,
        activeSceneNum
    );

    return {
        ...baseStory,
        cast: newCast,
        lore: newLore,
        character_states: newCharStates,
        relationships: newRels,
        continuity_ledger: newLedger
    };
}

/** Rolls back every cast member's timeline history/story_events to `targetCoord` (inclusive). */
export function rollbackCastHistoryForScene<TStory extends WorldUpdateStoryState>(
    story: TStory,
    targetCoord: unknown
): TStory {
    if (!story || !Array.isArray(story.cast)) return story;
    return {
        ...story,
        cast: story.cast.map((char) => {
            if (!char || !char.details) return char;
            const rolled = rollbackCastTimelineToCoord(
                { ...char, name: char.name || '' },
                targetCoord,
                story as CastTimelineStoryState
            );
            return { ...char, details: rolled.details };
        })
    };
}
