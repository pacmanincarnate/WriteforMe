/**
 * @module domain/continuity/worldUpdates
 * Pure post-scene continuity synchronization helpers for cast profiles, relationships,
 * living character states, and cast timeline rollback.
 */

import { rollbackCastTimelineToCoord, type CastTimelineStoryState } from '@/domain/cast';
import type { WorldUpdateStoryState } from './worldUpdateTypes';

export * from './worldUpdateTypes';
export { syncWorldUpdateCast } from './worldUpdateCastSync';
export { syncWorldUpdateCharacterStates } from './worldUpdateStates';
export { syncWorldUpdateRelationships } from './worldUpdateRelationships';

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
