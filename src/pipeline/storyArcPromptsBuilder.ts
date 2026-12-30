/**
 * @module pipeline/storyArcPromptsBuilder
 * Canonical Tier 1.1 Story Arc Planner & Reviewer prompts, shared across
 * initStory and generateStoryArc.
 */

import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import {
    buildGenreToneStyleBlocks,
    buildRelationshipFrictionBlock,
    describeTrustLevel,
    formActCount,
    formActForSequence,
    formatAudioDramaPlanningBlock,
    formatBookTypeLabel,
    formatMacroContentLimitsXml,
    formOf,
    formSecretDefaults,
    formSequenceCount,
    formatStoryFormXml,
    formatWritingModeLabel,
    formSequenceWithRole,
    humanizeCornerRoleLabel
} from '@/domain/story';
import { formatSeriesPlanningBlock } from '@/domain/series';
import type { CastMember, Story } from '@/types';
import { asRecord, asString } from './context';

export interface StoryArcPromptParams {
    concept: string;
    heartOfTheDilemma?: string;
    arcLoreBlocks?: string;
    pillarsBlock?: string;
    style?: Record<string, unknown>;
    statusQuo?: string;
    castList: Array<CastMember & Record<string, unknown>>;
    authorNoteStory?: Partial<Story> & Record<string, unknown>;
}

/**
 * Builds the identical 4-stage cache-ordered shared context prefix for Story Arc Generator
 * and Story Arc Reviewer, ending with `CACHE_POINT` (never includes story.title).
 */
export function buildStoryArcSharedContext({
    concept,
    heartOfTheDilemma = '',
    arcLoreBlocks = '',
    pillarsBlock = '',
    style = {},
    statusQuo = '',
    castList = [],
    authorNoteStory
}: StoryArcPromptParams): string {
    const arcForm = formOf(authorNoteStory);
    const storyRec = (authorNoteStory || {}) as Record<string, unknown>;
    const wordTarget = Number(storyRec.target_word_count) || 80000;
    const bookTypeLabel = formatBookTypeLabel(storyRec.book_type);
    const writingMode = asString(storyRec.writing_mode) || 'novel';
    const modeSuffix =
        writingMode === 'audio_drama' || writingMode === 'full_cast'
            ? `, ${formatWritingModeLabel(writingMode)}`
            : '';
    const scaleLine = `<story_scale>${wordTarget.toLocaleString()} words (${bookTypeLabel}${modeSuffix}) across ${formActCount(arcForm)} acts and ${formSequenceCount(arcForm)} sequences.</story_scale>`;
    const audioDramaBlock = formatAudioDramaPlanningBlock(authorNoteStory, 'arc');

    const premisePillars = asString(storyRec.premise_pillars).trim();
    const overallInfo = `<overall_story_information>
<concept>${concept}</concept>
${premisePillars ? `<premise_pillars>\n${premisePillars}\n</premise_pillars>\n` : ''}${heartOfTheDilemma ? `<heart_of_the_dilemma>${heartOfTheDilemma}</heart_of_the_dilemma>\n` : ''}<status_quo>${statusQuo}</status_quo>
${scaleLine}
</overall_story_information>`;

    const authorNote = asString(storyRec.author_note).trim();
    const macroLimits = formatMacroContentLimitsXml(storyRec.content_dial);
    const dirParts = [
        authorNote ? `<author_note>\n${authorNote}\n</author_note>` : '',
        macroLimits
    ].filter(Boolean);
    const authorDirectionBlock = dirParts.length
        ? `<author_direction>\n${dirParts.join('\n')}\n</author_direction>`
        : '';

    const seriesPlanningBlock = authorNoteStory ? formatSeriesPlanningBlock(authorNoteStory).trim() : '';
    const formXml = formatStoryFormXml(arcForm);

    const castLines = castList
        .map((c) => {
            const corner = c.corner_role
                ? ` [${humanizeCornerRoleLabel(c.corner_role)}]`
                : '';
            const details = asRecord(c.details);
            const canonicalFacts = asString(details.history).replace(/\s+/g, ' ').trim();
            const extras = [
                c.summary ? `Summary: ${asString(c.summary)}` : '',
                c.why_it_makes_sense ? `Why it makes sense: ${asString(c.why_it_makes_sense)}` : '',
                c.what_it_costs_them ? `Cost: ${asString(c.what_it_costs_them)}` : '',
                c.way_of_living ? `Way of living: ${asString(c.way_of_living)}` : '',
                c.why_it_is_appealing ? `Appeal: ${asString(c.why_it_is_appealing)}` : '',
                c.shared_outlook ? `Shared outlook: ${asString(c.shared_outlook)}` : '',
                c.why_they_are_tempting ? `Why tempting: ${asString(c.why_they_are_tempting)}` : '',
                c.the_hidden_trap ? `Hidden trap: ${asString(c.the_hidden_trap)}` : '',
                c.how_they_ended_up ? `How they ended up: ${asString(c.how_they_ended_up)}` : '',
                c.human_sympathy ? `Human sympathy: ${asString(c.human_sympathy)}` : '',
                c.the_wake_up_call ? `Wake-up call: ${asString(c.the_wake_up_call)}` : '',
                canonicalFacts ? `Canonical Facts: ${canonicalFacts}` : ''
            ]
                .filter(Boolean)
                .join(' | ');
            return `- ${c.name} (${c.role || 'Character'}${corner}): Safety Habit / Flaw: ${c.core_flaw || 'None'}, Desire: ${c.core_desire || 'None'}${extras ? ` (${extras})` : ''}`;
        })
        .join('\n');
    const castBlock = `<cast_list>\n${castLines}\n</cast_list>`;

    const rawRels = (storyRec.relationships || {}) as Record<string, Record<string, unknown>>;
    const relsBlock =
        Object.keys(rawRels).length > 0
            ? `<character_relationships>\n${buildRelationshipFrictionBlock(castList, rawRels).replace(
                  /<trust_level>([^<]+)\/10<\/trust_level>/g,
                  (_m, n) => `<trust_level>${describeTrustLevel(n)}</trust_level>`
              )}\n</character_relationships>`
            : '';

    const stageSections = [
        [
            overallInfo,
            audioDramaBlock,
            authorDirectionBlock,
            pillarsBlock.trim(),
            buildGenreToneStyleBlocks(style)
        ]
            .filter(Boolean)
            .join('\n\n'),
        [arcLoreBlocks.trim(), seriesPlanningBlock, formXml].filter(Boolean).join('\n\n'),
        [castBlock, relsBlock].filter(Boolean).join('\n\n')
    ].filter(Boolean);

    return `${stageSections.join('\n\n')}${CACHE_POINT}`;
}

/** Builds the canonical Tier 1.1 Story Arc Planner prompt shared across initStory and generateStoryArc. */
export function buildStoryArcGeneratorPrompt(params: StoryArcPromptParams): string {
    const sharedPrefix = buildStoryArcSharedContext(params);
    const arcForm = formOf(params.authorNoteStory);
    const defaults = formSecretDefaults(arcForm);
    const revealSeq = formSequenceWithRole(arcForm, 'climax') ?? defaults.revealSequence;
    const revealAct = formActForSequence(arcForm, revealSeq);
    const clueSeq1 = defaults.clueSequences[0] ?? 1;
    const clueSeq2 = defaults.clueSequences[1] ?? Math.max(clueSeq1, revealSeq - 1);
    const plainNote =
        arcForm.craft === 'plain'
            ? '\nPLAIN-CRAFT NOTE: This story uses a non-conflict form. Frame <counterforce_engine> as the contrasting perspective or unexpected outside shift rather than an antagonist, and keep <inciting_incident> as the quiet shift that sets the opening in motion.'
            : '';

    return `${sharedPrefix}

<output_format_description>
FORMATTING DIRECTIVE: Return your story arc strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.
CRITICAL RULE FOR NARRATIVE THREADS: You MUST include <narrative_threads> containing at least 3 <thread> blocks (T1 main pursuit, T2 relationship/mirror, T3 internal shift). Each <thread> MUST have <thread_id>, <name>, <description>, and <collision_tradeoff>.
CRITICAL RULE FOR CHARACTER ARCS: You MUST generate a distinct <arc> block for EVERY character listed in <cast_list>, honoring their established occupation, history, and ties in <cast_list> and <character_relationships>. Drive arcs by visceral human desires, blind spots, and moral stakes—never clinical diagnoses or detached mastermind schemes.${plainNote}

Output Schema:
<response>
  <global_arc>
    <core_thematic_argument>A compelling, debatable thematic conviction native to this genre — grounded in real human trade-offs rather than a moral platitude.</core_thematic_argument>
    <starting_value_state>The protagonist's starting belief/condition (aligned with their Default Habit).</starting_value_state>
    <ending_value_state>The protagonist's ending belief/condition (earned transformation, fulfillment, or cost calibrated to the genre).</ending_value_state>
    <inciting_incident>The specific event that disrupts the opening status quo and launches the story.</inciting_incident>
    <counterforce_engine>Who or what pushes back off-stage (or the contrasting perspective in plain forms): what it rationally wants, what key facts it lacks or misreads, and how it adapts to the protagonist's choices.</counterforce_engine>
    <major_surprises_and_twists>At least 2 major turns or reversals. For each: what is expected, the in-character choice that triggers it, what actually happens, and why it is inevitable in hindsight.</major_surprises_and_twists>
    <foundational_payoffs>Concrete promises to cash in at the climax: how an opening world or genre rule pays off in full, how an early object, skill, or bond returns transformed, and how the ending echoes the opening status quo.</foundational_payoffs>
  </global_arc>

  <narrative_threads>
    <thread>
      <thread_id>T1</thread_id>
      <name>Main Plot Thread (A-Story) Name</name>
      <description>Primary external pursuit, concrete stakes, and what drives the plot forward.</description>
      <collision_tradeoff>How advancing T1 pulls against, tests, or complicates T2 or T3.</collision_tradeoff>
    </thread>
    <thread>
      <thread_id>T2</thread_id>
      <name>Relationship / Thematic Mirror (B-Story) Name</name>
      <description>The relationship dynamic exploring and testing the central dilemma.</description>
      <collision_tradeoff>How investing in T2 complicates, redirects, or raises the personal stakes of T1 or T3.</collision_tradeoff>
    </thread>
    <thread>
      <thread_id>T3</thread_id>
      <name>Internal Arc (C-Story) Name</name>
      <description>The internal shift from opening Default Habit or blind spot to earned realization.</description>
      <collision_tradeoff>How clinging to the Default Habit complicates T1 or holds back T2.</collision_tradeoff>
    </thread>
  </narrative_threads>

  <character_arcs>
    <arc>
      <char_id>Exact Character Name (provide one arc block for every character in the cast list)</char_id>
      <corner_role>Corner role from the cast list (e.g., MAIN_CHARACTER)</corner_role>
      <lie_believed>Their Default Habit or outlook grounded in understandable human experience.</lie_believed>
      <truth_needed>The specific realization or shift in priorities needed for authentic growth.</truth_needed>
      <arc_catalyst>The specific event, discovery, or relationship pulling the character beyond their familiar lane.</arc_catalyst>
      <arc_description>Detailed journey from opening default habit to transformed realization through active, human choices.</arc_description>
      <web_pressure>How this character's choices pull, challenge, comfort, or mirror the other cast members.</web_pressure>
    </arc>
  </character_arcs>
  <secret_vault>
    <!-- Strictly 1 to 3 foundational mysteries/twists/secrets native to this story, scheduled inside <story_form> (1..${formSequenceCount(arcForm)}) -->
    <secret>
      <title>Descriptive title of secret or twist</title>
      <category>plot_mystery | dramatic_irony | character_concealment | red_herring</category>
      <truth>The absolute hidden fact.</truth>
      <public_cover_story>The plausible baseline narrative believed prior to reveal.</public_cover_story>
      <known_by>Comma-separated bare character names from &lt;cast_list&gt; who know at story start (no parenthetical notes)</known_by>
      <concealed_from>Comma-separated bare character names from &lt;cast_list&gt; who are deceived at story start (no parenthetical notes)</concealed_from>
      <introduced_at_sequence>1</introduced_at_sequence>
      <reveal_target_act>${revealAct}</reveal_target_act>
      <reveal_target_sequence>${revealSeq}</reveal_target_sequence>
      <climax_impact>How exposing this truth forces or transforms the protagonist's climactic choice.</climax_impact>
      <clue_schedule>
        <!-- Lean clue density: STRICTLY 2 clues prior to reveal -->
        <clue sequence="${clueSeq1}">
          <behavioral_directive>Concrete physical action or verbal anomaly performed without disclosing the secret.</behavioral_directive>
          <benign_reason>Plausible everyday circumstance.</benign_reason>
        </clue>
        <clue sequence="${clueSeq2}">
          <behavioral_directive>Subtle environmental friction or physical breadcrumb under pressure.</behavioral_directive>
          <benign_reason>Plausible cover explanation.</benign_reason>
        </clue>
      </clue_schedule>
    </secret>
  </secret_vault>
</response>
</output_format_description>

BEGIN DEVELOPING STORY ARC`;
}

/** Builds the canonical Tier 1.1 Story Arc Reviewer prompt sharing the identical cached prefix. */
export function buildStoryArcReviewerPrompt(
    params: StoryArcPromptParams & { genOutput: string }
): string {
    const sharedPrefix = buildStoryArcSharedContext(params);
    return `${sharedPrefix}

<output_format_description>
FORMATTING DIRECTIVE: Return your evaluation strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

CRITICAL EVALUATION DIRECTIVES:
1. Verify presence and quality of: <core_thematic_argument>, <inciting_incident>, <counterforce_engine>, <starting_value_state>, <ending_value_state>, <major_surprises_and_twists>, <foundational_payoffs>, at least 3 <thread> blocks in <narrative_threads> with <collision_tradeoff>, <arc> blocks for every cast member honoring established character facts and voice, and <secret_vault> sequences inside <story_form>.
2. Set status to PASS when the arc is structurally complete, causally tight, true to <story_form> and <author_direction>, and free of clinical/mastermind tropes. Place minor polish suggestions in <critique_analysis>.
3. Set status to FAIL when any required section or cast arc is missing, threads run without real trade-offs, secrets schedule reveals outside <story_form>, character/world canon or <author_direction> is violated, or clinical/mastermind tropes appear. Populate BOTH <issues> and <deviation_reasons>.

Output Schema:
<response>
  <critique_analysis>Evaluate form fidelity, causal direction, counter-force limits, thread collisions, payoffs, secret fair play, and character canon consistency.</critique_analysis>
  <status>PASS</status> <!-- or FAIL -->
  <issues>
    <issue>
      <severity>MAJOR</severity>
      <category>STRUCTURE | CONTINUITY | PAYOFF | COMPLEXITY | SECRET</category>
      <location>Narrative Threads / Secret Vault / Character Arcs</location>
      <description>Specific structural, continuity, or payoff defect.</description>
      <fix_suggestion>Actionable fix grounded in story canon.</fix_suggestion>
    </issue>
  </issues>
  <deviation_reasons>
    <reason>Exact issue and how to fix it.</reason>
  </deviation_reasons>
</response>
</output_format_description>

<generated_story_arc>
${params.genOutput}
</generated_story_arc>

BEGIN STORY ARC CRITIQUE REVIEW`;
}
