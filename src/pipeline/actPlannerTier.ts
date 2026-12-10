/**
 * @module pipeline/actPlannerTier
 * TIER 2.1: Act Planner agent — generation, review, and parse of the 3-act structure.
 */

import {
    actPlannerBookendsBlock,
    buildGenreToneBlocks,
    formOf,
    formatActFunctionGuideXml,
    formatStoryFormXml,
    getAuthorNoteXml,
    resolveCharacter
} from '@/domain/story';
import { formatSeriesPlanningBlock } from '@/domain/series';
import { PROMPTS } from '@/prompts';
import type { CastMember, Story } from '@/types';
import { formatObjectToXml } from '@/utils';
import {
    asArray,
    asRecord,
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
    const form = formOf(storyToUse);
    const actResult = await runAgentWithEscalation<ParsedActsPayload>(ctx, {
        tierName: 'Act Agent',
        isAutopilot,
        context: storyToUse,
        generatorPromptFn: () => `
${buildGenreToneBlocks(asRecord(storyToUse.style))}

${actLoreBlocks ? `${actLoreBlocks}\n\n` : ''}<overall_story_information>
<concept>${asString(storyToUse.concept)}</concept>
<status_quo>${asString(storyToUse.status_quo)}</status_quo>
</overall_story_information>

${formatSeriesPlanningBlock(storyToUse)}<story_arc>
<core_thematic_argument>${asString(storyToUse.core_thematic_argument)}</core_thematic_argument>
<starting_value_state>${asString(storyToUse.starting_value_state)}</starting_value_state>
<ending_value_state>${asString(storyToUse.ending_value_state)}</ending_value_state>
<inciting_incident>${asString(storyToUse.inciting_incident)}</inciting_incident>
<major_surprises_and_twists>${asString(storyToUse.major_surprises_and_twists)}</major_surprises_and_twists>
<character_psychological_arcs>
${asArray<Record<string, unknown>>(storyToUse.character_arcs)
    .map((ca, idx) => {
        const charObj = resolveCharacter(asString(ca.char_id), cast) || cast[idx];
        const charName = charObj ? charObj.name : asString(ca.char_id) || `Character ${idx + 1}`;
        const rawCorner = asString(ca.corner_role) || asString(charObj?.corner_role);
        const cornerRole = rawCorner ? ` [${rawCorner}]` : '';
        const webDynamic = ca.web_pressure
            ? `\n  Four-Corner Dynamic: ${asString(ca.web_pressure)}`
            : '';
        return `- ${charName}${cornerRole}: ${asString(ca.description)}${ca.lie_believed ? `\n  Safety Habit / Outlook: ${asString(ca.lie_believed)}` : ''}${ca.truth_needed ? `\n  Realization / Truth: ${asString(ca.truth_needed)}` : ''}${ca.arc_catalyst ? `\n  Arc Catalyst: ${asString(ca.arc_catalyst)}` : ''}${webDynamic}`;
    })
    .join('\n')}
</character_psychological_arcs>
</story_arc>

<narrative_threads>
${threads.map((t) => `<thread><thread_id>${asString(t.id)}</thread_id><name>${asString(t.name)}</name><description>${asString(t.description)}</description></thread>`).join('\n')}
</narrative_threads>

<cast_list>
${cast.map((c) => `- ${c.name} (${c.role})`).join('\n')}
</cast_list>

${formatStoryFormXml(form)}

${formatActFunctionGuideXml(form)}

${actPlannerBookendsBlock(ctx.getStory())}${actPlannerFormat(
    form,
    threads.map((t) => ({ id: asString(t.id), name: asString(t.name) })),
    cast.map((c) => c.name)
)}
${getAuthorNoteXml(storyToUse as Partial<Story> & Record<string, unknown>)}

BEGIN STRUCTURING ACTS
`,
        systemPrompt: PROMPTS.actAgent,
        reviewerSystemPrompt: PROMPTS.actReview,
        reviewerPromptFn: (genOutput) => `
${buildGenreToneBlocks(asRecord(storyToUse.style))}

<overall_story_information>
<concept>${asString(storyToUse.concept)}</concept>
<status_quo>${asString(storyToUse.status_quo)}</status_quo>
</overall_story_information>

<story_arc>
Core Thematic Argument: ${asString(storyToUse.core_thematic_argument)}
Starting Value State: ${asString(storyToUse.starting_value_state)}
Ending Value State: ${asString(storyToUse.ending_value_state)}
Inciting Incident: ${asString(storyToUse.inciting_incident)}
Major Surprises and Twists: ${asString(storyToUse.major_surprises_and_twists)}
Character Arcs:
${formatObjectToXml(asArray(storyToUse.character_arcs))}
</story_arc>

<narrative_threads>
${formatObjectToXml(threads)}
</narrative_threads>

<cast_list>
${cast.map((c) => `- ${c.name} (${c.role})`).join('\n')}
</cast_list>

${formatStoryFormXml(form)}

${formatActFunctionGuideXml(form)}

${actPlannerBookendsBlock(ctx.getStory())}${actReviewFormat(
    form,
    threads.map((t) => ({ id: asString(t.id), name: asString(t.name) }))
)}

<generated_acts>
${genOutput}
</generated_acts>

BEGIN ACT CRITIQUE REVIEW
`,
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
