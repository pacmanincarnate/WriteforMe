/**
 * @module domain/continuity/sequenceContextBuilder
 * Backward-compatible wrapper delegating to `buildSequenceSharedContext`.
 */

import type { Story } from '@/types';
import { buildSequenceSharedContext, formOf, formSequenceCount } from '@/domain/story';
import type { ContinuityStoryState } from './ledger';

/** Builds cache-ordered, blind-until-reveal prompt context for Sequence planning. */
export function buildSequencePromptContext(
    storyToUse: Partial<Story> & ContinuityStoryState,
    nextRels: Record<string, Record<string, unknown>> | null | undefined,
    actsData: Array<Record<string, unknown>> | null | undefined,
    currentSeqNum = 1,
    relevantLore: unknown = null
): string {
    const form = formOf(storyToUse);
    const total = formSequenceCount(form);
    const from = Math.max(1, Math.min(total, Number(currentSeqNum) || 1));
    return buildSequenceSharedContext({
        story: storyToUse as Partial<Story> & Record<string, unknown>,
        form,
        batch: { from, to: total },
        relevantLore,
        actsOverride: actsData,
        relationshipsOverride: nextRels
    });
}
