/**
 * @module domain/cast/desires
 * What someone wants. Each scene stores what they are after by its end in the same field, so the
 * wish they came into the story with is kept beside it.
 */

import type { CastMember } from '@/types';
import { isCastFieldLocked } from './castFieldLocks';
import { knownCastFact } from './castText';

export interface Desires {
    /** What they want from the story: the author's own words, or how they came into it. */
    lasting: string;
    /** What the last scenes have made of it. Empty while that is the same thing. */
    now: string;
}

export function desiresOf(
    story: { user_edited?: Record<string, boolean | undefined> } | null | undefined,
    member: Pick<CastMember, 'id'> & { name?: string; core_desire?: unknown; initial_core_desire?: unknown },
    index?: number
): Desires {
    const latest = knownCastFact(member.core_desire);
    const first = isCastFieldLocked(story, member, 'core_desire', index)
        ? ''
        : knownCastFact(member.initial_core_desire);
    return { lasting: first || latest, now: first && first !== latest ? latest : '' };
}
