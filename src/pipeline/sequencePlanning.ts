/**
 * @module pipeline/sequencePlanning
 * The Sequence Agent and its critic, called for the story form in hand. Runs act-by-act and
 * Midpoint-aware sub-act batching (`<= 3` sequences per batch on multi-act stories, blind-until-reveal
 * for active secrets), shares a cache-ordered prefix across batches and Generator/Reviewer/Surgical,
 * attaches role-specific `<batch_mission>` / `<review_mission>` focus blocks post-CACHE_POINT, and
 * supports per-act re-weaving via `onlyActNumber`.
 * A full run that was cut short goes on after the last finished batch (`sequenceDraft`).
 * See `docs/STORY_FORMS.md` and `docs/SECRET_KEEPING.md`.
 */
import {
    auditSequencePlanCoherence,
    buildSequenceSharedContext,
    formOf,
    formSequenceCount,
    formatSequenceBatchLabel,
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
import { buildSequenceBatchMission, buildSequenceReviewMission } from './sequenceBatchMission';
import { keepSequences, keptSequences } from './sequenceDraft';
import { auditTextAgainstContract } from './seriesPipeline';

export { formatLockedSequencesXml, formatPlannedSequencesXml } from '@/domain/story';

export interface PlanSequencesOptions {
    /** The story the reply is checked against: its form, cast and threads. */
    context: PipelineStory;
    isAutopilot: boolean;
    /** Pre-formatted `<world_primer>` and `<relevant_lore>` blocks for the sequence run. */
    loreBlocks?: string;
    /** Optional act number to re-weave in isolation while preserving earlier and later act plans. */
    onlyActNumber?: number;
    /** Optional fallback override when a caller supplies custom context directly. */
    getSequenceContext?: (batch: SequenceBatch, planned: NormalizedSequence[]) => string;
}

/** The last two `<sequence>` blocks of a sequence plan: the part an ending contract governs. */
function finalSequenceBlocks(genOutput: string): string {
    const blocks = genOutput.match(/<sequence(?:\s+[^>]*)?>[\s\S]*?<\/sequence>/gi) || [];
    return blocks.slice(-2).join('\n');
}

/** Runs the Sequence Agent for every sequence (or one act when `onlyActNumber` is set) and returns them in order. */
export async function planFormSequences(
    ctx: PipelineRuntimeContext,
    { context, isAutopilot, loreBlocks = '', onlyActNumber, getSequenceContext }: PlanSequencesOptions
): Promise<NormalizedSequence[]> {
    const liveInitial = ctx.getStory() || context;
    const initialForm = formOf(liveInitial);
    const allBatches = planSequenceBatches(
        initialForm,
        liveInitial as Partial<Story> & Record<string, unknown>
    );
    // Sequences the writer locked keep the plan they have; the model plans around them.
    const locked = lockedSequencePlans<NormalizedSequence>(liveInitial, initialForm);
    const lockedList = [...locked.values()];
    const lockedNumbers = [...locked.keys()];

    const targetAct =
        onlyActNumber !== undefined
            ? initialForm.acts.find((a) => a.number === onlyActNumber)
            : undefined;
    const actFrom = targetAct?.sequences[0]?.number;
    const actTo = targetAct?.sequences[targetAct.sequences.length - 1]?.number;
    const existingSeqs = asArray<NormalizedSequence>(liveInitial.sequences);

    const batchesToRun =
        targetAct && actFrom !== undefined && actTo !== undefined
            ? allBatches.filter((b) => b.from >= actFrom && b.to <= actTo)
            : allBatches;

    const planned: NormalizedSequence[] =
        targetAct && actFrom !== undefined
            ? existingSeqs
                  .filter((seq) => Number(seq.number) < actFrom)
                  .sort((a, b) => Number(a.number) - Number(b.number))
                  .map((seq) => locked.get(seq.number) ?? seq)
            : keptSequences(liveInitial, allBatches).map((seq) => locked.get(seq.number) ?? seq);

    const trailingExisting: NormalizedSequence[] =
        targetAct && actTo !== undefined
            ? existingSeqs
                  .filter((seq) => Number(seq.number) > actTo)
                  .sort((a, b) => Number(a.number) - Number(b.number))
                  .map((seq) => locked.get(seq.number) ?? seq)
            : [];

    const pendingBatches = targetAct
        ? batchesToRun
        : batchesToRun.filter((batch) => batch.to > planned.length);

    for (const scope of pendingBatches) {
        const batch: SequenceBatch | null = allBatches.length > 1 || Boolean(targetAct) ? scope : null;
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
            ctx.setLoadingStep(`Planning ${formatSequenceBatchLabel(scope)}`);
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

${buildSequenceBatchMission(form(), batch, liveStory())}

${sequencePlannerFormat(form(), batch, threads, castNames)}

BEGIN DEVELOPING STORY SEQUENCES`,
            systemPrompt: PROMPTS.sequenceAgent,
            reviewerSystemPrompt: PROMPTS.sequenceReview,
            reviewerPromptFn: (genOutput) => `${sharedContext()}

${buildSequenceReviewMission(form(), batch, liveStory())}

${sequenceReviewFormat(form(), batch, threads)}

<generated_sequences>
${genOutput}
</generated_sequences>

BEGIN SEQUENCE CRITIQUE REVIEW`,
            surgicalContextFn: () => `${sharedContext()}

${buildSequenceBatchMission(form(), batch, liveStory())}

${sequencePlannerFormat(form(), batch, threads, castNames)}`,
            parserFn: (text) => ({ sequences: parseSequencesXML(text, form(), batch) }),
            gateFn: async (genOutput, parsedData) => {
                const errors = auditSequencePlanCoherence(
                    (parsedData?.sequences || []) as unknown as Array<Record<string, unknown>>,
                    ctx.getStory() || context,
                    form(),
                    { plannedBefore: planned as unknown as Array<Record<string, unknown>> }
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
        if (!targetAct && scope !== allBatches[allBatches.length - 1]) {
            await keepSequences(ctx, allBatches, planned);
        }
    }
    return [...planned, ...trailingExisting];
}
