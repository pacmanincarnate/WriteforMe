/**
 * @module pipeline/sequencePlanning
 * The Sequence Agent and its critic, called for the story form in hand. Runs blind-until-reveal
 * batching via `planSequenceBatches`, shares a cache-ordered 5-stage prefix across Generator,
 * Reviewer, and Surgical Editor, and routes failed drafts through surgical repair.
 * A run that was cut short goes on after the last finished batch (`sequenceDraft`).
 * See `docs/STORY_FORMS.md` and `docs/SECRET_KEEPING.md`.
 */
import {
    auditSequencePlanCoherence,
    buildSequenceSharedContext,
    formOf,
    formSequenceCount,
    lockedSequencePlans,
    parseSequencesXML,
    planSequenceBatches,
    type NormalizedSequence,
    type SequenceBatch
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { CastMember, Story } from '@/types';
import {
    asArray,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runAgentWithEscalation } from './escalation';
import { sequencePlannerFormat, sequenceReviewFormat } from './plannerFormats';
import { keepSequences, keptSequences } from './sequenceDraft';
import { auditTextAgainstContract } from './seriesPipeline';

export { formatLockedSequencesXml, formatPlannedSequencesXml } from '@/domain/story';

export interface PlanSequencesOptions {
    /** The story the reply is checked against: its form, cast and threads. */
    context: PipelineStory;
    isAutopilot: boolean;
    /** Pre-formatted `<world_primer>` and `<relevant_lore>` blocks for the sequence run. */
    loreBlocks?: string;
    /** Optional fallback override when a caller supplies custom context directly. */
    getSequenceContext?: (batch: SequenceBatch, planned: NormalizedSequence[]) => string;
}

/** The last two `<sequence>` blocks of a sequence plan: the part an ending contract governs. */
function finalSequenceBlocks(genOutput: string): string {
    const blocks = genOutput.match(/<sequence(?:\s+[^>]*)?>[\s\S]*?<\/sequence>/gi) || [];
    return blocks.slice(-2).join('\n');
}

/** Runs the Sequence Agent for every sequence of the story's form and returns them in order. */
export async function planFormSequences(
    ctx: PipelineRuntimeContext,
    { context, isAutopilot, loreBlocks = '', getSequenceContext }: PlanSequencesOptions
): Promise<NormalizedSequence[]> {
    const liveInitial = ctx.getStory() || context;
    const batches = planSequenceBatches(
        formOf(liveInitial),
        liveInitial as Partial<Story> & Record<string, unknown>
    );
    // Sequences the writer locked keep the plan they have; the model plans around them.
    const locked = lockedSequencePlans<NormalizedSequence>(liveInitial, formOf(liveInitial));
    const lockedList = [...locked.values()];
    const lockedNumbers = [...locked.keys()];
    const planned = keptSequences(liveInitial, batches).map((seq) => locked.get(seq.number) ?? seq);

    for (const scope of batches.filter((batch) => batch.to > planned.length)) {
        const batch: SequenceBatch | null = batches.length > 1 ? scope : null;
        const form = () => formOf(ctx.getStory() || context);
        const liveStory = () => (ctx.getStory() || context) as Partial<Story> & Record<string, unknown>;
        const threads = asArray<Record<string, unknown>>(liveStory().threads).map((t) => ({
            id: asString(t.id),
            name: asString(t.name)
        }));
        const castNames = asArray<CastMember>(liveStory().cast)
            .map((c) => asString(c.name))
            .filter(Boolean);

        const sharedContext = () =>
            getSequenceContext
                ? getSequenceContext(scope, planned)
                : buildSequenceSharedContext({
                      story: liveStory(),
                      form: form(),
                      batch: scope,
                      plannedBefore: planned,
                      lockedSequences: lockedList,
                      loreBlocks
                  });

        if (batch) {
            ctx.setLoadingStep(`Sequences ${batch.from} to ${batch.to}`);
        }

        const result = await runAgentWithEscalation<{ sequences: NormalizedSequence[] }>(ctx, {
            tierName: 'Sequence Agent',
            isAutopilot,
            context: {
                ...context,
                ...(batch ? { sequence_batch: batch } : {}),
                enforceRichSequenceSchema: true,
                locked_sequence_numbers: lockedNumbers
            },
            generatorPromptFn: () => `${sharedContext()}

${sequencePlannerFormat(form(), batch, threads, castNames)}

BEGIN DEVELOPING STORY SEQUENCES`,
            systemPrompt: PROMPTS.sequenceAgent,
            reviewerSystemPrompt: PROMPTS.sequenceReview,
            reviewerPromptFn: (genOutput) => `${sharedContext()}

${sequenceReviewFormat(form(), batch, threads)}

<generated_sequences>
${genOutput}
</generated_sequences>

BEGIN SEQUENCE CRITIQUE REVIEW`,
            surgicalContextFn: () => `${sharedContext()}

${sequencePlannerFormat(form(), batch, threads, castNames)}`,
            parserFn: (text) => ({ sequences: parseSequencesXML(text, form(), batch) }),
            gateFn: async (genOutput, parsedData) => {
                const errors = auditSequencePlanCoherence(
                    (parsedData?.sequences || []) as unknown as Array<Record<string, unknown>>,
                    ctx.getStory() || context,
                    form()
                );
                if (scope.to === formSequenceCount(form())) {
                    const contractErrors = await auditTextAgainstContract(
                        ctx,
                        ctx.getStory(),
                        finalSequenceBlocks(genOutput),
                        'plan'
                    );
                    errors.push(...contractErrors);
                }
                return errors;
            },
            modelSize: 'dev',
            spawningContext: 'Novel Sequence Architecture',
            parentTierFailFn: async (reasons) => {
                ctx.setFeedbackLedger((prev) => ({
                    ...prev,
                    'Act Agent': reasons
                }));
            }
        });
        planned.push(
            ...result.parsedData.sequences.map((seq) => locked.get(seq.number) ?? seq)
        );
        if (scope !== batches[batches.length - 1]) await keepSequences(ctx, batches, planned);
    }
    return planned;
}
