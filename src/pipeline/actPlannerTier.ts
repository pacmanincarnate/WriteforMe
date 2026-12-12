/**
 * @module pipeline/actPlannerTier
 * TIER 2.1: Act Planner agent — generation, review, and parse of the story's act structure.
 */

import {
    buildActSharedContext,
    formOf
} from '@/domain/story';
import { formatSeriesPlanningBlock } from '@/domain/series';
import { PROMPTS } from '@/prompts';
import type { CastMember, Story } from '@/types';
import {
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { parseActsXmlFromResponse, type ParsedActsPayload } from './actsXmlParser';
import { type EscalationResult, runAgentWithEscalation } from './escalation';
import { actPlannerFormat, actReviewFormat } from './plannerFormats';

/** Runs the Tier 2.1 Act Planner agent and returns its parsed act payload. */
export async function runActPlannerTier(
    ctx: PipelineRuntimeContext,
    storyToUse: PipelineStory,
    actLoreBlocks: string,
    threads: Array<Record<string, unknown>>,
    cast: Array<CastMember & Record<string, unknown>>,
    isAutopilot: boolean
): Promise<EscalationResult<ParsedActsPayload>> {
    const plannerThreads = threads.map((t) => ({
        id: asString(t.id),
        name: asString(t.name)
    }));
    const castNames = cast.map((c) => c.name);
    const getSharedContext = () => {
        const liveStory = ctx.getStory() || storyToUse;
        const liveForm = formOf(liveStory);
        return buildActSharedContext({
            story: liveStory as Partial<Story> & Record<string, unknown>,
            form: liveForm,
            actLoreBlocks,
            seriesBlock: formatSeriesPlanningBlock(
                liveStory as Partial<Story>,
                'act'
            ).trim()
        });
    };

    const actResult = await runAgentWithEscalation<ParsedActsPayload>(ctx, {
        tierName: 'Act Agent',
        isAutopilot,
        context: { ...storyToUse, enforceRichActSchema: true },
        generatorPromptFn: () => `${getSharedContext()}

${actPlannerFormat(formOf(ctx.getStory() || storyToUse), plannerThreads, castNames)}

BEGIN STRUCTURING ACTS
`,
        systemPrompt: PROMPTS.actAgent,
        reviewerSystemPrompt: PROMPTS.actReview,
        reviewerPromptFn: (genOutput) => `${getSharedContext()}

${actReviewFormat(formOf(ctx.getStory() || storyToUse), plannerThreads)}

<generated_acts>
${genOutput}
</generated_acts>

BEGIN ACT CRITIQUE REVIEW
`,
        surgicalContextFn: () => `${getSharedContext()}

${actPlannerFormat(formOf(ctx.getStory() || storyToUse), plannerThreads, castNames)}`,
        parserFn: (text) => parseActsXmlFromResponse(text, threads),
        modelSize: 'dev',
        spawningContext: 'Act division and pacing',
        parentTierFailFn: async (reasons) => {
            ctx.setFeedbackLedger((prev) => ({
                ...prev,
                'Story Arc Agent': reasons
            }));
        }
    });
    return actResult;
}
