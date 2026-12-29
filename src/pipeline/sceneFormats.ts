/**
 * @module pipeline/sceneFormats
 * The output formats for the Scene Agent and unified Scene Reviewer.
 */
import { sceneCountRange } from '@/domain/story';
import type { PlannerThread } from './plannerFormats';

/** The Scene Agent's output format for one sequence. */
export function scenePlannerFormat(params: {
    seqNumber: number;
    idealScenes: number;
    floor: number;
    rangeMin: number;
    rangeMax: number;
    threads: PlannerThread[];
    castNames: string[];
    hasRevealsDue?: boolean;
}): string {
    const {
        seqNumber,
        idealScenes,
        floor,
        rangeMin,
        rangeMax,
        threads,
        castNames,
        hasRevealsDue = false
    } = params;
    const firstThread = threads[0]?.id || 'T1';
    const leadName = castNames[0] || 'Lead Character';
    const secondName = castNames[1] || 'Counterpart';
    const prevSeq = Math.max(1, seqNumber - 1);
    const revealHint = hasRevealsDue
        ? ' Reveal due in this sequence: place change="LEARNS" on the earned turning/climax scene where the secret is exposed.'
        : ' Pre-reveal secrets: use change="SUSPECTS" or change="DOUBTS" only (never LEARNS).';

    return `<output_format_description>
FORMATTING DIRECTIVE: Return your scene blueprints strictly as XML tags. Do not use YAML or markdown code fences.
CRITICAL XML RULE: Enclose the entire response in <response><scenes>...</scenes></response>.

SCENE COUNT DIRECTIVE: Plan approximately ${sceneCountRange(idealScenes, idealScenes)} for Sequence ${seqNumber} (acceptable range ${sceneCountRange(rangeMin, rangeMax)}; strictly NEVER fewer than ${sceneCountRange(floor, floor)}).

Output Schema:
<response>
  <scenes>
    <scene>
      <scene_id>${seqNumber}.1</scene_id>
      <title>Compelling scene title</title>
      <scene_type>PROACTIVE | REACTIVE</scene_type>
      <scene_style>EXACT_STYLE_ID</scene_style>
      <pov_character>${leadName}</pov_character>
      <characters_present>${leadName}, ${secondName}</characters_present>
      <setting>Canonical location and time grounding (reuse established place names)</setting>
      <setting_id><!-- Optional: canonical place ID when known (e.g. place_harbor) --></setting_id>
      <opening_bridge>Explicit time/place/cast bridge from the prior scene or Sequence ${prevSeq} ending</opening_bridge>
      <transition_from_prev><!-- Optional short clock cue: e.g. "moments later", "next morning", "three days later", "meanwhile" --></transition_from_prev>
      <fact_requests>
        <!-- Optional: 0-4 short world-bible questions to verify before drafting -->
        <request entities="Place or Faction">Short factual lookup</request>
      </fact_requests>
      <opening_state>Exact physical positions, held items, injuries, and prior-interaction awareness as the scene opens</opening_state>
      <staging_and_atmosphere>One concise paragraph (3–5 sentences) grounding spatial layout, usable props/obstacles, ambient life, and mood.</staging_and_atmosphere>
      <goal>What the POV character enters wanting</goal>
      <immediate_friction>What resists, complicates, puzzles, or sparks against that goal right away in the room</immediate_friction>
      <physical_activity>Concrete everyday or genre-native physical task characters are actively doing</physical_activity>
      <scene_events>One focused paragraph (100–160 words) mapping 3–4 milestones: opening circumstance, central encounter or discovery, decisive turn, and closing state—summarizing what happens without scripting dialogue lines or blow-by-blow choreography.</scene_events>
      <pov_inner_tension>What the POV character is quietly protecting, yearning for, curious about, or reluctant to admit</pov_inner_tension>
      <counterpart_pressure>What the counterpart visibly pushes for, offers, tests, teases, or guards in the room (observable agenda)</counterpart_pressure>
      <turning_point>The grounded gesture, slip, discovery, or choice where the balance shifts</turning_point>
      <stakes_shift>Start State -> End State</stakes_shift>
      <scene_dynamics>1–2 contrasting dynamics from the palette (e.g., Shared Discovery, Subtextual Evasion, Playful Banter, Environmental Friction)</scene_dynamics>
      <active_threads>
        <thread id="${firstThread}">What specifically advances or complicates for this thread here</thread>
      </active_threads>
      <thread_collision>How competing threads or loyalties cross-pressure one another in this scene (omit if single-thread)</thread_collision>
      <story_commitments>
        <commitment kind="plant | payoff | turn | reveal" target="secret or thread ID" cover="ordinary surface explanation (for plants)">Concrete clue, promise, debt, or payoff that must land on the page</commitment>
      </story_commitments>
      <relationship_shift>
        <!-- Optional: include only when a bond meaningfully shifts in this scene -->
        <shift from="${leadName}" to="${secondName}" feeling="New dynamic or tension" trigger="Concrete moment that shifted it" />
      </relationship_shift>
      <secret_tension>NONE | LOW | MODERATE | HIGH</secret_tension>
      <knowledge_shifts>
        <!-- Optional: include only when a character's awareness changes on-page via a concrete trigger.${revealHint} -->
        <shift character="${leadName}" about="Target fact or secret ID" change="SUSPECTS | LEARNS | DOUBTS" trigger="Concrete observable detail or slip" />
      </knowledge_shifts>
      <exit_hook>Lingering action, revelation, or terminal location launching the next scene (on the final scene, landing cleanly on Sequence ${seqNumber + 1}'s threshold)</exit_hook>
    </scene>
    <!-- Repeat <scene>...</scene> for all scenes in Sequence ${seqNumber} (at least ${floor} scenes) -->
  </scenes>
</response>
</output_format_description>`;
}

/** The Scene Reviewer's output format. */
export function sceneReviewFormat(params: {
    seqNumber: number;
    floor: number;
    rangeMax: number;
    threads: PlannerThread[];
}): string {
    const { seqNumber, floor, rangeMax, threads } = params;
    const threadList = threads.map((t) => t.id).filter(Boolean).join(', ') || 'T1';
    return `<output_format_description>
FORMATTING DIRECTIVE: Return your evaluation strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

EVALUATION DIRECTIVE:
1. Verify at least ${sceneCountRange(floor, floor)} (and at most ${rangeMax}, or ${rangeMax + 1} with a continuity bridge) are present in order for Sequence ${seqNumber}.
2. Verify all <sequence_assignment> obligations, active threads (${threadList}), <secret_briefing> discipline, balanced Writer brief landmarks, and seamless entry/exit handoffs.
3. For continuity issues, prefer in-place fixes (category CONTINUITY on a specific Scene ${seqNumber}.k). Use CONTINUITY_BRIDGE (location "Before Scene ${seqNumber}.1" or "After Scene ${seqNumber}.k") ONLY when an in-place fix would distort a scene's dramatic core.
4. If setting status to FAIL, populate BOTH <issues> and <deviation_reasons> so the Surgical Editor can repair only the affected scene(s).

Output Schema:
<response>
  <critique_analysis>Evaluate sequence fulfillment, continuity boundaries, secret discipline, thread cross-pressures, style/dynamic variety, and Writer readiness across Sequence ${seqNumber}.</critique_analysis>
  <status>PASS</status> <!-- or FAIL -->
  <issues>
    <issue>
      <severity>MAJOR</severity>
      <category>STRUCTURE | CONTINUITY | CONTINUITY_BRIDGE | PAYOFF | COMPLEXITY | SECRET | OVERDIRECTION</category>
      <location>Scene ${seqNumber}.1</location>
      <description>Specific structural, continuity, secret-keeping, or over-direction defect.</description>
      <fix_suggestion>Actionable fix grounded in story canon (for CONTINUITY_BRIDGE: state POINT A, POINT B, and bridge purpose).</fix_suggestion>
    </issue>
  </issues>
  <deviation_reasons>
    <reason>Exact issue and how to fix it. If fewer than ${floor} scenes are generated, FAIL and demand at least ${floor} scenes.</reason>
  </deviation_reasons>
</response>
</output_format_description>

MANDATORY CRITERION: Count the <scene> tags. If fewer than ${floor} scenes are present, status MUST be FAIL with deviation reason "Incomplete structure: at least ${floor} scenes are required for Sequence ${seqNumber}."`;
}
