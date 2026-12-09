/**
 * @module pipeline/actPlannerTier
 * TIER 2.1: Act Planner agent — generation, review, and parse of the 3-act structure.
 */

import { formatActFunctionGuideXml } from '@/config';
import {
    actPlannerBookendsBlock,
    buildGenreToneBlocks,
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

/** Runs the Tier 2.1 Act Planner agent and returns its parsed 3-act payload. */
export async function runActPlannerTier(
    ctx: PipelineRuntimeContext,
    storyToUse: PipelineStory,
    actLoreBlocks: string,
    threads: Array<Record<string, unknown>>,
    cast: Array<CastMember & Record<string, unknown>>,
    isAutopilot: boolean
): Promise<EscalationResult<ParsedActsPayload>> {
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

${formatActFunctionGuideXml()}

${actPlannerBookendsBlock(ctx.getStory())}<output_format_description>
FORMATTING DIRECTIVE: Return your act structure strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

STRUCTURAL INTEGRITY REQUIREMENTS:
1. You MUST generate all 3 acts (<act><number>1</number>...</act>, <act><number>2</number>...</act>, <act><number>3</number>...</act>).
2. MANDATORY MANDATE HEADINGS: Every single act's <act_mandate> MUST contain all five bold markdown headings:
   - **THEMATIC & STRUCTURAL FUNCTION:**
   - **DRAMATIC ARC & PACING CURVES:**
   - **THREAD PROGRESSION & CONVERGENCE:**
   - **CHARACTER & PSYCHOLOGICAL JOURNEY:**
   - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:**
   Do not omit, truncate, or combine any heading in ANY act.
3. 8-SEQUENCE MATH:
   - Act I houses 2 Sequences (Seq 1: Setup; Seq 2: Inciting Incident & Lock-In).
   - Act II houses 4 Sequences (Seq 3: New World; Seq 4: Midpoint Climax; Seq 5: Fallout; Seq 6: Dark Night).
   - Act III houses 2 Sequences (Seq 7: Climax; Seq 8: Resolution).
4. MANDATORY THREAD COVERAGE: You MUST declare a <thread_status> block inside <thread_statuses_at_end> for EVERY active thread listed in <narrative_threads> (${threads.map((t) => asString(t.id)).join(', ') || 'T1'}).

Output Schema:
<response>
  <acts>
    <act>
      <number>1</number>
      <title>Act I: Setup & The Inciting Shift</title>
      <act_mandate>
        - **THEMATIC & STRUCTURAL FUNCTION:** Deep thematic and emotional exploration of Act I. Establish status quo equilibrium, introduce core thematic argument, and disrupt equilibrium.
        - **DRAMATIC ARC & PACING CURVES:** Narrative movement across Sequences 1 and 2. Detail starting emotional/value state, rising action, sequence division, and Point of No Return climax crossing into Act II.
        - **THREAD PROGRESSION & CONVERGENCE:** How active plot threads originate, interweave, and create initial friction in Act I.
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** Protagonist flaw confrontation. Ground in defined "Lie Believed" and what triggers the disruption.
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Structural problems or pacing pitfalls for downstream Sequence 1 & 2 planners.
      </act_mandate>
      <world_building_developments>How setting and lore rules are introduced here.</world_building_developments>
      <knots>
        <knot>
          <description>Irreversible event collision...</description>
          <interaction>Plot thread event forces character crisis.</interaction>
        </knot>
      </knots>
    </act>
    <act>
      <number>2</number>
      <title>Act II: Confrontation, The Midpoint Shift & Dark Night</title>
      <act_mandate>
        - **THEMATIC & STRUCTURAL FUNCTION:** Exploration of sustained narrative disequilibrium. Test the thematic argument through escalating crises, irreversible trials, and devastating reversals across 4 sequences.
        - **DRAMATIC ARC & PACING CURVES:** Movement across Sequences 3, 4, 5, and 6. Map the New World escalation (Seq 3), the major Midpoint shift/revelation (Seq 4), the cascading fallout (Seq 5), and the descent into the Dark Night of the Soul (Seq 6).
        - **THREAD PROGRESSION & CONVERGENCE:** Collide all primary and secondary plot threads at the Midpoint knot and climax of Act II.
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** Push character defenses to catastrophic collapse. Strip away the "Lie Believed" before the truth can take root.
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Pacing pitfalls, saggy middle prevention, and constraints for Sequences 3 through 6.
      </act_mandate>
      <world_building_developments>How the world expands and hidden rules/consequences are unveiled.</world_building_developments>
      <knots>
        <knot>
          <description>Midpoint collision...</description>
          <interaction>Primary thread crisis forces secondary thread explosion.</interaction>
        </knot>
      </knots>
    </act>
    <act>
      <number>3</number>
      <title>Act III: Climax, Synthesis & Transformed Equilibrium</title>
      <act_mandate>
        - **THEMATIC & STRUCTURAL FUNCTION:** Narrative synthesis and catharsis. Resolve the core thematic argument and establish a transformed Todorov equilibrium.
        - **DRAMATIC ARC & PACING CURVES:** High-tension pacing through Sequence 7 (Climactic Confrontation) and Sequence 8 (Denouement & Resolution).
        - **THREAD PROGRESSION & CONVERGENCE:** Definitively converge all remaining narrative threads to ultimate closure or intentional resonant lingering hooks.
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** Character embraces the "Truth Needed," achieving synthesis and profound internal/external transformation.
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Guard against anti-climactic resolution, rushed denouement, or dropped character payoffs.
      </act_mandate>
      <world_building_developments>How the world state is permanently transformed post-climax.</world_building_developments>
      <knots>
        <knot>
          <description>Climactic confluence...</description>
          <interaction>All lingering threads converge at the point of maximum consequence.</interaction>
        </knot>
      </knots>
    </act>
  </acts>

  <thread_statuses_at_end>
${
    threads.length > 0
        ? threads
              .map(
                  (t) =>
                      `    <thread_status>\n      <thread_id>${asString(t.id)}</thread_id>\n      <status>Definitive status and trajectory for thread "${asString(t.name)}" across the act structure.</status>\n    </thread_status>`
              )
              .join('\n')
        : `    <thread_status>\n      <thread_id>T1</thread_id>\n      <status>Exact status of primary plot thread.</status>\n    </thread_status>`
}
  </thread_statuses_at_end>

  <relationship_shifts>
    <shift>
      <source_id>${cast[0] ? cast[0].name : 'Character Name'}</source_id>
      <target_id>${cast[1] ? cast[1].name : 'Character Name'}</target_id>
      <new_dynamic>How their relationship fundamentally evolved across the acts.</new_dynamic>
    </shift>
  </relationship_shifts>
</response>
</output_format_description>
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

${formatActFunctionGuideXml()}

${actPlannerBookendsBlock(ctx.getStory())}<output_format_description>
FORMATTING DIRECTIVE: Return your evaluation strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

EVALUATION DIRECTIVE:
1. Verify each of the 3 Acts individually contains all 5 required mandate headings:
   - **THEMATIC & STRUCTURAL FUNCTION:**
   - **DRAMATIC ARC & PACING CURVES:**
   - **THREAD PROGRESSION & CONVERGENCE:**
   - **CHARACTER & PSYCHOLOGICAL JOURNEY:**
   - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:**
2. Verify all active thread IDs (${threads.map((t) => asString(t.id)).join(', ') || 'T1'}) have a declared status in <thread_statuses_at_end>.
3. If the outline is structurally sound and narrative developments are logical and earned, set status to PASS.
4. If setting status to FAIL, you MUST list specific, actionable reasons in <deviation_reasons> (e.g. "Act 2 is missing ANTICIPATED ISSUES & CRITICAL CONSTRAINTS heading", "Thread T2 missing from thread_statuses_at_end", or "Act 2 Midpoint shift lacks dramatic reversal") so the Act Agent can surgically address them on revision.

Output Schema:
<response>
  <critique_analysis>Critically analyze each Act's mandate, structural points, and thread statuses. Specifically verify that all five mandate sections are present and robustly addressed in EACH act. Verify every thread ID from the input is accounted for in thread_statuses_at_end.</critique_analysis>
  <status>PASS</status> <!-- or FAIL -->
  <deviation_reasons>
    <reason>Explain the exact issue and how to fix it.</reason>
  </deviation_reasons>
</response>
</output_format_description>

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
