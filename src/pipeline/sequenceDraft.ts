/**
 * @module pipeline/sequenceDraft
 * Keeps the sequences that are planned while the rest are still to come. They are planned a few
 * per call, so without this a stop or a lost connection in the last call would lose them all.
 */

import type { NormalizedSequence, SequenceBatch } from '@/domain/story';
import { storyStore } from '@/services/storage';
import { hashText } from '@/utils';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';

/** What the sequences were planned from. When it changes, the kept ones no longer fit. */
function basisOf(story: PipelineStory, batches: SequenceBatch[]): string {
    const acts = asArray<Record<string, unknown>>(story.acts).map((act) => [act.title, act.description]);
    return hashText(JSON.stringify([batches, acts]));
}

/** The sequences of every finished call of an earlier run that was cut short, in order. */
export function keptSequences(story: PipelineStory, batches: SequenceBatch[]): NormalizedSequence[] {
    const draft = story.sequence_draft as { basis: string; sequences: NormalizedSequence[] } | undefined;
    return draft?.basis === basisOf(story, batches) ? asArray<NormalizedSequence>(draft.sequences) : [];
}

export async function keepSequences(
    ctx: PipelineRuntimeContext,
    batches: SequenceBatch[],
    sequences: NormalizedSequence[]
): Promise<void> {
    const saved = ctx.setStory((prev) => ({
        ...prev,
        sequence_draft: { basis: basisOf(prev, batches), sequences: [...sequences] }
    }));
    const id = asString(saved.id);
    if (id) await storyStore.saveStory(id, saved);
}
