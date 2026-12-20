/**
 * @module domain/story/outlineExpansion
 * Expand / collapse state for sequences in the outline, and removal of a lore item.
 */

import { actForSequence, parseActNumber } from './storySequenceReindex';
import { formOf } from './form';

export type ExpandedSequences = Record<string, boolean>;

interface OutlineStory {
    acts?: Array<{ number?: unknown } | null | undefined>;
    sequences?: Array<{ number?: number | string | null; parent_act?: unknown }>;
}

/** Indices of the sequences that belong to the act at `actIdx` (by `parent_act`, else by position). */
export function sequenceIndicesForAct(story: OutlineStory, actIdx: number): number[] {
    const act = story.acts?.[actIdx];
    const actNumber = (act && parseActNumber(act.number, actIdx + 1)) || actIdx + 1;
    const indices: number[] = [];
    (story.sequences || []).forEach((seq, sIdx) => {
        const seqNum = Number(seq.number != null ? seq.number : sIdx + 1);
        const fallbackAct = actForSequence(seqNum, formOf(story));
        if (parseActNumber(seq.parent_act != null ? seq.parent_act : fallbackAct, fallbackAct) === actNumber) {
            indices.push(sIdx);
        }
    });
    return indices;
}

/** Sets the given sequences to expanded or collapsed. */
export function setSequencesExpanded(
    expanded: ExpandedSequences,
    seqIndices: ReadonlyArray<number | string>,
    expand: boolean
): ExpandedSequences {
    const next = { ...expanded };
    seqIndices.forEach((sIdx) => {
        next[sIdx] = expand;
    });
    return next;
}

export function toggleSequenceExpanded(expanded: ExpandedSequences, sequenceIndex: number | string): ExpandedSequences {
    return { ...expanded, [sequenceIndex]: !expanded[sequenceIndex] };
}

/** Removes a canon entry by ID (or legacy lore index when `idOrIndex` is a number). */
export function removeLoreAt<
    T extends { lore?: unknown[]; memory?: import('@/types').UnifiedStoryMemory }
>(story: T, index: number): T {
    const lore = [...(story.lore || [])];
    lore.splice(index, 1);
    return { ...story, lore };
}

/** Removes a canon entry by ID from `story.memory.canon_entries`. */
export function removeCanonEntryById<
    T extends { memory?: import('@/types').UnifiedStoryMemory }
>(story: T, canonId: string): T {
    if (!story.memory || story.memory.version !== 1) return story;
    return {
        ...story,
        memory: {
            ...story.memory,
            canon_entries: story.memory.canon_entries.filter((c) => c.id !== canonId)
        }
    };
}
