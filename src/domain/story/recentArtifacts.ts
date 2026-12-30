/**
 * @module domain/story/recentArtifacts
 * The newest text and the newest character of a story, for Live Progress.
 */

import type { CastMember, Story } from '@/types';
import { proseEntryText } from './sceneEditing';

export interface RecentStoryArtifacts {
    /** The last scene in reading order that has text. */
    latestProse: {
        seqIdx: number;
        sceneIdx: number;
        seqNumber: number | string;
        sceneTitle: string;
        text: string;
    } | null;
    latestCharacter: CastMember | null;
}

export function getRecentStoryArtifacts(
    story: (Partial<Story> & Record<string, unknown>) | null | undefined
): RecentStoryArtifacts {
    const latestCharacter = story?.cast?.at(-1) || null;
    const sequences = story?.sequences || [];
    for (let seqIdx = sequences.length - 1; seqIdx >= 0; seqIdx--) {
        const scenes = story?.scenes?.[seqIdx] || [];
        for (let sceneIdx = scenes.length - 1; sceneIdx >= 0; sceneIdx--) {
            const text = proseEntryText(story?.prose?.[`${seqIdx}-${sceneIdx}`]).trim();
            if (!text) continue;
            const latestProse = {
                seqIdx,
                sceneIdx,
                seqNumber: sequences[seqIdx]?.number || seqIdx + 1,
                sceneTitle: String(scenes[sceneIdx]?.title || `Scene ${sceneIdx + 1}`),
                text
            };
            return { latestProse, latestCharacter };
        }
    }
    return { latestProse: null, latestCharacter };
}
