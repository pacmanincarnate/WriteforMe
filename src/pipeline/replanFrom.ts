/**
 * @module pipeline/replanFrom
 * Planning the acts or the sequences a second time. Whatever was built on the old plan no longer
 * fits the new one, so it goes with it: History keeps the story as it was. The story itself stays
 * whole until the new plan is there, so a step that fails or is stopped costs nothing.
 */

import { buildRolledBackStoryState, type RollbackStoryState } from '@/domain/lifecycle';
import { formOf, lockedSequencePlans } from '@/domain/story';
import { clearSceneMemoryVectors } from '@/services/rag';
import { asArray, asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { markRestorePoint } from './restorePoint';

const LABELS = {
    acts: 'Before re-weaving the acts and sequences',
    sequences: 'Before re-weaving the sequences'
} as const;

export interface Replan {
    /** What the planner reads: the story as if the old plan and all that came of it were not there. */
    ctx: PipelineRuntimeContext;
    /** The story without the old plan, for the moment the new one is accepted. */
    clear: (story: PipelineStory) => PipelineStory;
    /** Forgets what scene recall knew of the old scenes. Call it once the new plan is saved. */
    forget: () => Promise<void>;
}

/** The story without its acts or its sequences, and without what was made from them. */
function withoutPlan(
    story: PipelineStory,
    stage: keyof typeof LABELS,
    castBefore: ReadonlySet<string>
): PipelineStory {
    // Whoever the new plan brought in while it was being made belongs to it and stays.
    const isNew = (member: Record<string, unknown>) => !castBefore.has(asString(member.id));
    const added = new Map(
        asArray<Record<string, unknown>>(story.cast)
            .filter(isNew)
            .map((member) => [asString(member.id), member])
    );
    const { nextStory } = buildRolledBackStoryState(
        {
            ...story,
            cast: asArray<Record<string, unknown>>(story.cast).map((member) =>
                isNew(member) ? { ...member, is_initial_cast: true } : member
            )
        } as unknown as RollbackStoryState,
        stage
    );
    const cleared = nextStory as unknown as PipelineStory;
    const hasLocked = lockedSequencePlans(story, formOf(story)).size > 0;
    return {
        ...cleared,
        cast: asArray<Record<string, unknown>>(cleared.cast).map(
            (member) => added.get(asString(member.id)) ?? member
        ),
        // The ends were fixed for the new plan just now, and a run that was cut short goes on.
        bookends: story.bookends,
        sequence_draft: story.sequence_draft,
        // A locked sequence keeps the plan it has.
        sequences: hasLocked ? story.sequences : []
    };
}

/** Whether something was built that a new plan at this stage would leave without a base. */
function hasWorkBelow(story: PipelineStory, stage: keyof typeof LABELS): boolean {
    const hasScenes = Object.values(asRecord(story.scenes)).some((list) => asArray(list).length > 0);
    const hasText = Object.keys(asRecord(story.prose)).length > 0;
    return hasScenes || hasText || (stage === 'acts' && asArray(story.sequences).length > 0);
}

export async function replanFrom(
    ctx: PipelineRuntimeContext,
    stage: keyof typeof LABELS
): Promise<Replan> {
    const before = ctx.getStory();
    if (asArray(before?.[stage]).length > 0) await markRestorePoint(ctx, LABELS[stage], before);
    if (!before || !hasWorkBelow(before, stage)) {
        return { ctx, clear: (story) => story, forget: async () => {} };
    }
    const castBefore = new Set(
        asArray<Record<string, unknown>>(before.cast).map((member) => asString(member.id))
    );
    const clear = (story: PipelineStory) => withoutPlan(story, stage, castBefore);
    let seen: PipelineStory | null = null;
    let cleared: PipelineStory = before;
    const getStory = () => {
        const live = ctx.getStory();
        if (live !== seen) {
            seen = live;
            cleared = clear(live);
        }
        return cleared;
    };
    return {
        ctx: { ...ctx, getStory },
        clear,
        forget: () =>
            clearSceneMemoryVectors(asString(before.id)).catch((err) =>
                console.warn('Scene recall cleanup skipped:', err)
            )
    };
}
