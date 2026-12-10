/**
 * @module pipeline/sequencePlanning
 * The Sequence Agent and its critic, called for the story form in hand. A form short enough is
 * planned in one reply. A longer one is planned one act per call, each call shown the sequences
 * already planned, so no reply has to hold more than a model can finish.
 * See `docs/STORY_FORMS.md`.
 */
import {
    formOf,
    formSequenceBatches,
    formSequenceCount,
    lockedSequencePlans,
    parseSequencesXML,
    sequencePlannerBookendsBlock,
    type NormalizedSequence,
    type SequenceBatch
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { escapeXml } from '@/utils';
import type { PipelineRuntimeContext, PipelineStory } from './context';
import { runAgentWithEscalation } from './escalation';
import { sequencePlannerFormat, sequenceReviewFormat } from './plannerFormats';
import { auditTextAgainstContract } from './seriesPipeline';

export interface PlanSequencesOptions {
    /** The story the reply is checked against: its form, cast and threads. */
    context: PipelineStory;
    isAutopilot: boolean;
    /** Everything the planner reads before the format: acts, cast, lore, the form. */
    getSequenceContext: () => string;
}

/** The last two `<sequence>` blocks of a sequence plan: the part an ending contract governs. */
function finalSequenceBlocks(genOutput: string): string {
    const blocks = genOutput.match(/<sequence(?:\s+[^>]*)?>[\s\S]*?<\/sequence>/gi) || [];
    return blocks.slice(-2).join('\n');
}

/** What a later batch needs of the sequences before it: where each one goes and how it ends. */
export function formatPlannedSequencesXml(sequences: NormalizedSequence[]): string {
    if (sequences.length === 0) return '';
    const body = sequences
        .map((seq) => {
            const line = (tag: string, value: unknown) =>
                value ? `\n    <${tag}>${escapeXml(String(value))}</${tag}>` : '';
            return `  <sequence number="${seq.number}" act="${seq.parent_act}">${line('title', seq.title)}${line('dramatic_question', seq.dramatic_question)}${line('sequence_objective', seq.sequence_objective)}${line('sequence_climax', seq.sequence_climax)}${line('ending_hook', seq.ending_hook)}${line('next_sequence_boundary_guard', seq.next_sequence_boundary_guard)}
  </sequence>`;
        })
        .join('\n');
    return `<sequences_already_planned>
${body}
</sequences_already_planned>

`;
}

/** The plans of the locked sequences, in full, and what the planner is to do about them. */
export function formatLockedSequencesXml(sequences: NormalizedSequence[]): string {
    if (sequences.length === 0) return '';
    const body = sequences
        .map((seq) => {
            const line = (tag: string, value: unknown) =>
                value ? `\n    <${tag}>${escapeXml(String(value))}</${tag}>` : '';
            return `  <sequence number="${seq.number}" act="${seq.parent_act}">${line('title', seq.title)}${line('dramatic_question', seq.dramatic_question)}${line('starting_state', seq.starting_state)}${line('description', seq.description)}${line('sequence_objective', seq.sequence_objective)}${line('sequence_climax', seq.sequence_climax)}${line('ending_hook', seq.ending_hook)}
  </sequence>`;
        })
        .join('\n');
    return `<sequences_locked_by_author>
<!-- The author locked these sequences. Their plan stands exactly as given and is restored after your reply. Plan every other sequence so that it leads into and out of them. For a locked sequence return its <number>, <parent_act> and <title> only; anything more you write for it is discarded. A locked sequence is never a fault to report. -->
${body}
</sequences_locked_by_author>

`;
}

/** Runs the Sequence Agent for every sequence of the story's form and returns them in order. */
export async function planFormSequences(
    ctx: PipelineRuntimeContext,
    { context, isAutopilot, getSequenceContext }: PlanSequencesOptions
): Promise<NormalizedSequence[]> {
    const batches = formSequenceBatches(formOf(ctx.getStory()));
    const planned: NormalizedSequence[] = [];
    // Sequences the writer locked keep the plan they have; the model plans around them.
    const locked = lockedSequencePlans<NormalizedSequence>(ctx.getStory(), formOf(ctx.getStory()));
    const lockedBlock = formatLockedSequencesXml([...locked.values()]);

    for (const scope of batches) {
        // One call for the whole form is not a batch: nothing about it is limited.
        const batch: SequenceBatch | null = batches.length > 1 ? scope : null;
        const form = () => formOf(ctx.getStory());
        const before = () => formatPlannedSequencesXml(planned);
        if (batch) {
            ctx.setLoadingStep(`Weaving Sequences ${batch.from} to ${batch.to}...`);
        }

        const result = await runAgentWithEscalation<{ sequences: NormalizedSequence[] }>(ctx, {
            tierName: 'Sequence Agent',
            isAutopilot,
            context: batch ? { ...context, sequence_batch: batch } : context,
            generatorPromptFn: () => `
${getSequenceContext()}

${before()}${lockedBlock}${sequencePlannerBookendsBlock(ctx.getStory())}${sequencePlannerFormat(form(), batch)}

BEGIN DEVELOPING STORY SEQUENCES
`,
            systemPrompt: PROMPTS.sequenceAgent,
            reviewerSystemPrompt: PROMPTS.sequenceReview,
            reviewerPromptFn: (genOutput) => `
${getSequenceContext()}

${before()}${lockedBlock}${sequencePlannerBookendsBlock(ctx.getStory())}${sequenceReviewFormat(form(), batch)}

<generated_sequences>
${genOutput}
</generated_sequences>

BEGIN SEQUENCE CRITIQUE REVIEW
`,
            parserFn: (text) => ({ sequences: parseSequencesXML(text, form(), batch) }),
            // Series only: the plan for the last sequences must respect the ending contract.
            gateFn:
                scope.to === formSequenceCount(form())
                    ? (genOutput) =>
                          auditTextAgainstContract(
                              ctx,
                              ctx.getStory(),
                              finalSequenceBlocks(genOutput),
                              'plan'
                          )
                    : undefined,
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
    }
    return planned;
}
