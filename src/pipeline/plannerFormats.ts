/**
 * @module pipeline/plannerFormats
 * The output formats the act and sequence planners and their critics are given, written for the
 * story form in hand: how many acts, which sequences each holds, and what each must do.
 * See `docs/STORY_FORMS.md`.
 */
import {
    actSequenceRange,
    formatSequenceBatchLabel,
    formSequenceCount,
    type SequenceBatch
} from '@/domain/story';
import type { FormAct, StoryForm } from '@/types';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const roman = (n: number): string => ROMAN[n - 1] || String(n);

/** "1, 2, and 3" */
function listNumbers(numbers: number[]): string {
    if (numbers.length <= 1) return numbers.join('');
    if (numbers.length === 2) return numbers.join(' and ');
    return `${numbers.slice(0, -1).join(', ')}, and ${numbers[numbers.length - 1]}`;
}

/** "(Seq 1: Setup; Seq 2: Lock-In)" */
const sequenceList = (act: FormAct): string =>
    act.sequences.map((seq) => `Seq ${seq.number}: ${seq.function}`).join('; ');

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

const MANDATE_HEADINGS = `   - **THEMATIC & STRUCTURAL FUNCTION:**
   - **DRAMATIC ARC & PACING CURVES:**
   - **THREAD PROGRESSION & CONVERGENCE:**
   - **CHARACTER & PSYCHOLOGICAL JOURNEY:**
   - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:**`;

/** The example act the planner is shown for one act of the form, by where the act sits. */
function actSchemaBlock(
    form: StoryForm,
    act: FormAct,
    threads: PlannerThread[],
    castNames: string[]
): string {
    const isLast = act.number === form.acts.length;
    const isFirst = act.number === 1 && !isLast;
    const isPlain = form.craft === 'plain';
    const range = actSequenceRange(act);
    const label = `Act ${roman(act.number)}`;
    const next = `Act ${roman(act.number + 1)}`;
    const map = act.sequences.map((seq) => `${seq.function} (Seq ${seq.number})`).join(', ');
    const threadPair =
        threads.length >= 2 ? `${threads[0].id}, ${threads[1].id}` : threads[0]?.id || 'T1';
    const secondThread = threads[1]?.id || threads[0]?.id || 'T1';

    const lines = isFirst
        ? {
              thematic: `Opening focus of ${label}: establish the protagonist's lived-in world, core dilemma, and the disruption that launches the central pursuit.`,
              dramatic: `Concrete turns across ${range} (${map}), ending on the irreversible choice or shift that opens ${next}.`,
              threads: `How active threads originate, plant early seeds, and create initial friction across ${label}.`,
              character: `How the protagonist's safety habit meets early friction and why their opening choices make human sense.`,
              issues: `Concrete continuity, secret-withholding, or pacing guardrails for ${range}.`,
              opposition: isPlain
                  ? 'Contrasting perspective, social current, or quiet external shift shaping the opening.'
                  : 'What opposing forces or rivals are doing off-screen based on what they know.',
              world: 'Canonical locations, customs, and world rules established here.',
              knot1: 'First intersection where pursuing one thread complicates or reshapes another.',
              cost1: 'Lasting commitment, trade-off, or newly exposed stake.',
              knot2: 'Escalating entanglement leading toward the act break.',
              cost2: 'What familiar fallback, assumption, or easy exit closes for good.',
              plant: 'Concrete clue, cover detail, object, or promise seeded here.',
              payoff: 'Early setup paid off or inverted before the act closes.',
              expectation: 'What characters expect vs. what actually lands.',
              pnr: `Concrete one-way turning event closing ${label} that makes returning to the opening equilibrium impossible.`
          }
        : isLast
          ? {
                thematic: `Convergence and payoff in ${label}: answer the thematic question and establish the transformed aftermath in the genre's native tone.`,
                dramatic: `Climactic momentum across ${range} (${map}) to the final resolution.`,
                threads: `How remaining threads converge, pay off planted setups, and reach closure or intentional resonance.`,
                character: `Behavioral proof of how the protagonist's choices resolve their opening default habit and dilemma.`,
                issues: `Guard against rushed payoffs, unmotivated turns, or dropped setups in ${range}.`,
                opposition: isPlain
                    ? 'How the contrasting element or perspective reconciles with what came before.'
                    : 'How the opposing force or external pressure commits fully in response to the protagonist\'s final move.',
                world: 'How the world, institutions, or community stand transformed after the climax.',
                knot1: 'Penultimate intersection requiring a decisive choice across threads.',
                cost1: 'What must be risked, let go, or committed to reach the climax.',
                knot2: 'Climactic confluence where main plot, relationship, and internal arc resolve as one.',
                cost2: 'Lasting commitment, transformation, or price matched to the genre for the final outcome.',
                plant: 'Final threshold detail or callback seeded for the closing image.',
                payoff: 'Major earlier clue, promise, or secret paid off with hindsight inevitability.',
                expectation: 'What the cast/reader expected vs. why the actual outcome is inevitable.',
                pnr: `Concrete closing event or transformed equilibrium that settles ${label}.`
            }
          : {
                thematic: `Sustained progression across ${label}: deepen the central dilemma and reframe what is at stake across ${plural(act.sequences.length, 'sequence')}.`,
                dramatic: `Cause-and-effect progression across ${range} (${map}) leading to the shift into ${next}.`,
                threads: `How active threads braid, cross-pressure each other, and raise the stakes of success in ${label}.`,
                character: `How mounting momentum tests the protagonist's default habit through living relationships and consequential wins.`,
                issues: `Guard against parallel non-colliding subplots, premature secret reveals, or repetitive beats in ${range}.`,
                opposition: isPlain
                    ? 'Unexpected shift, outside element, or reframing perspective entering the story.'
                    : 'How opposing forces or external pressures adapt off-screen to the protagonist\'s moves.',
                world: 'How the setting widens and canonical world dynamics deepen.',
                knot1: 'Mid-act intersection where progress in one thread forces a real choice or adjustment in another.',
                cost1: 'Relational trade-off, commitment, or newly raised personal stake.',
                knot2: 'Act-turning shift that reframes what is at stake entering the next act.',
                cost2: 'One-way consequence, shifted loyalty, or closed fallback.',
                plant: 'Scheduled mid-story clue or benign cover detail planted under pressure.',
                payoff: 'Earlier Act setup cashed in or reframed.',
                expectation: 'What seemed true in Act I vs. the deeper reality revealed here.',
                pnr: `Concrete turning event closing ${label} that propels the cast into ${next}.`
            };

    const threadPosLines = (threads.length > 0 ? threads : [{ id: 'T1', name: 'Main' }])
        .map(
            (t) =>
                `          <thread_position><thread_id>${t.id}</thread_id><state>Concrete state of ${t.id} ("${t.name}") entering ${isLast ? 'resolution' : next}.</state></thread_position>`
        )
        .join('\n');

    return `    <act>
      <number>${act.number}</number>
      <title>${label}: a title of your own for this act</title>
      <act_mandate>
        - **THEMATIC & STRUCTURAL FUNCTION:** ${lines.thematic}
        - **DRAMATIC ARC & PACING CURVES:** ${lines.dramatic}
        - **THREAD PROGRESSION & CONVERGENCE:** ${lines.threads}
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** ${lines.character}
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** ${lines.issues}
      </act_mandate>
      <opposition_and_counterpressure>${lines.opposition}</opposition_and_counterpressure>
      <world_building_developments>${lines.world}</world_building_developments>
      <knots>
        <knot>
          <threads_involved>${threadPair}</threads_involved>
          <collision>${lines.knot1}</collision>
          <irreversible_cost>${lines.cost1}</irreversible_cost>
        </knot>
        <knot>
          <threads_involved>${secondThread}</threads_involved>
          <collision>${lines.knot2}</collision>
          <irreversible_cost>${lines.cost2}</irreversible_cost>
        </knot>
      </knots>
      <setups_and_payoffs>
        <plant>
          <target_id>secret_id or thread_id</target_id>
          <detail>${lines.plant}</detail>
        </plant>
        <payoff>
          <target_id>secret_id or thread_id</target_id>
          <detail>${lines.payoff}</detail>
          <expectation_vs_reality>${lines.expectation}</expectation_vs_reality>
        </payoff>
      </setups_and_payoffs>
      <relationship_shifts>
        <shift>
          <source_id>${castNames[0] || 'Character A'}</source_id>
          <target_id>${castNames[1] || 'Character B'}</target_id>
          <target_dynamic>Where their bond stands by the end of ${label}.</target_dynamic>
          <catalyst>Concrete event in ${label} that shifts this bond.</catalyst>
        </shift>
      </relationship_shifts>
      <act_end_handoff>
        <point_of_no_return>${lines.pnr}</point_of_no_return>
        <thread_positions>
${threadPosLines}
        </thread_positions>
      </act_end_handoff>
    </act>`;
}

export interface PlannerThread {
    id: string;
    name: string;
}

/** The act planner's output format: every act of the form, and the sequences each must house. */
export function actPlannerFormat(
    form: StoryForm,
    threads: PlannerThread[],
    castNames: string[]
): string {
    const actCount = form.acts.length;
    const actTags = form.acts
        .map((act) => `<act><number>${act.number}</number>...</act>`)
        .join(', ');
    const distribution = form.acts
        .map(
            (act) =>
                `   - Act ${roman(act.number)} houses ${plural(act.sequences.length, 'Sequence')} (${sequenceList(act)}).`
        )
        .join('\n');

    return `<output_format_description>
FORMATTING DIRECTIVE: Return your act structure strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

STRUCTURAL INTEGRITY REQUIREMENTS:
1. You MUST generate all ${plural(actCount, 'act')} (${actTags}).
2. MANDATORY MANDATE HEADINGS: Every single act's <act_mandate> MUST contain all five bold markdown headings:
${MANDATE_HEADINGS}
   Do not omit, truncate, or combine any heading in ANY act.
3. SEQUENCE DISTRIBUTION (${plural(formSequenceCount(form), 'sequence')}, from <story_form>):
${distribution}
4. PER-ACT COMPLETENESS: Every act MUST include <opposition_and_counterpressure>, <world_building_developments>, 2-3 <knot> blocks inside <knots>, <setups_and_payoffs>, <relationship_shifts>, and <act_end_handoff> with <thread_positions> covering EVERY active thread (${threads.map((t) => t.id).join(', ') || 'T1'}).

Output Schema:
<response>
  <acts>
${form.acts.map((act) => actSchemaBlock(form, act, threads, castNames)).join('\n')}
  </acts>
</response>
</output_format_description>`;
}

/** The act critic's output format. */
export function actReviewFormat(form: StoryForm, threads: PlannerThread[]): string {
    const actCount = form.acts.length;
    const middle = Math.min(actCount, 2);
    return `<output_format_description>
FORMATTING DIRECTIVE: Return your evaluation strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

EVALUATION DIRECTIVE:
1. Verify each of the ${plural(actCount, 'Act')} individually contains all 5 required mandate headings:
${MANDATE_HEADINGS}
2. Verify each act includes <opposition_and_counterpressure>, <world_building_developments>, <knots>, <setups_and_payoffs>, <relationship_shifts>, and <act_end_handoff> covering all active thread IDs (${threads.map((t) => t.id).join(', ') || 'T1'}).
3. Verify no unrevealed <secret_vault> truth is disclosed before its scheduled reveal act, and every act turn is causally earned.
4. If setting status to FAIL, populate BOTH <issues> (citing exact Act locations such as "Act ${middle}") and <deviation_reasons> so the Surgical Editor can repair only the weak acts.

Output Schema:
<response>
  <critique_analysis>Evaluate each Act's causal hinges, secret discipline, opposition agency, knot collisions, setups/payoffs, relationship progression, and canon/tone fidelity.</critique_analysis>
  <status>PASS</status> <!-- or FAIL -->
  <issues>
    <issue>
      <severity>MAJOR</severity>
      <category>STRUCTURE | CONTINUITY | PAYOFF | COMPLEXITY</category>
      <location>Act ${middle}</location>
      <description>Specific structural or continuity defect in this act.</description>
      <fix_suggestion>Actionable fix grounded in story canon.</fix_suggestion>
    </issue>
  </issues>
  <deviation_reasons>
    <reason>Exact issue and how to fix it.</reason>
  </deviation_reasons>
</response>
</output_format_description>`;
}

/** "Acts 1, 2, and 3" */
const actsPhrase = (form: StoryForm): string =>
    `${form.acts.length === 1 ? 'Act' : 'Acts'} ${listNumbers(form.acts.map((act) => act.number))}`;

/** The sequence planner's output format: every sequence of the form (or active batch), by act. */
export function sequencePlannerFormat(
    form: StoryForm,
    batch?: SequenceBatch | null,
    threads: PlannerThread[] = [],
    castNames: string[] = []
): string {
    const total = formSequenceCount(form);
    const from = batch?.from ?? 1;
    const to = batch?.to ?? total;
    const inBatch = (n: number) => n >= from && n <= to;
    const acts = form.acts
        .map((act) => ({ ...act, sequences: act.sequences.filter((seq) => inBatch(seq.number)) }))
        .filter((act) => act.sequences.length > 0);
    const count = to - from + 1;
    const all = batch ? `Sequences ${from} to ${to}` : `all ${plural(count, 'sequence')}`;
    const firstSeq = acts[0].sequences[0];
    const first = { act: acts[0].number, fn: firstSeq.function };
    const actNumbers = listNumbers(acts.map((act) => act.number)).replace(' and ', ' or ');
    const actRanges = acts
        .map((act) => {
            const a = act.sequences[0].number;
            const b = act.sequences[act.sequences.length - 1].number;
            return `Act ${act.number}: ${a === b ? a : `${a}-${b}`}`;
        })
        .join(', ');
    const architecture = acts
        .map(
            (act) =>
                `- Act ${act.number}: ${act.sequences.map((seq) => `Sequence ${seq.number} (${seq.function})`).join(', ')}`
        )
        .join('\n');
    const across = batch
        ? `, numbered ${from} to ${to}`
        : ` across all ${plural(form.acts.length, 'Act')}`;
    const span = batch ? plural(acts.length, 'act') : actsPhrase(form);
    const batchLabel = batch ? formatSequenceBatchLabel(batch) : '';
    const isSubAct = Boolean(batch?.subActCount && batch.subActCount > 1 && batch.subActIndex);
    const isFinalSubAct = isSubAct ? batch!.subActIndex === batch!.subActCount : true;
    const subActNote =
        isSubAct && !isFinalSubAct && batch?.actNumber !== undefined
            ? ` Sub-Act Scope: Part ${batch.subActIndex} of ${batch.subActCount} for Act ${batch.actNumber} — deliver this stretch's share of Act ${batch.actNumber}'s architecture and reserve Act ${batch.actNumber}'s closing Point of No Return for the final part of Act ${batch.actNumber}.`
            : isSubAct && isFinalSubAct && batch?.actNumber !== undefined
              ? ` Sub-Act Scope: Final part (Part ${batch.subActIndex} of ${batch.subActCount}) for Act ${batch.actNumber} — finish every remaining Act ${batch.actNumber} obligation not yet landed in <sequences_already_planned> and land Sequence ${to}'s <ending_hook> on Act ${batch.actNumber}'s Point of No Return.`
              : '';
    const batchNote = batch
        ? `\nBATCH DIRECTIVE: This story has ${total} sequences and is planned in focused stretches. This reply holds ${batchLabel} ONLY.${from > 1 ? ` Sequences 1 to ${from - 1} are already planned in <sequences_already_planned>: continue directly from where Sequence ${from - 1} ends without returning them again.` : ''}${to < total ? ` Sequences ${to + 1} to ${total} are planned next: leave their events to them.` : ''}${subActNote}\n`
        : '';
    const firstThread = threads[0]?.id || 'T1';
    const leadName = castNames[0] || 'Lead Character';
    const secondName = castNames[1] || 'Counterpart';

    return `<output_format_description>
FORMATTING DIRECTIVE: Return your sequences strictly as XML tags. Do not use YAML or markdown code fences.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

MANDATORY ARCHITECTURE DIRECTIVE: You MUST generate EXACTLY ${count} SEQUENCES${across}:
${architecture}
${batchNote}
COMPLETENESS & CONCISENESS DIRECTIVE: Complete ${all} across ${span} in this single response without truncation. Keep each sequence tight, concrete, and ready for scene planning: write 3 to 5 crisp, vivid sentences in <description> (clear narrative prose, no academic headings).

Output Schema:
<response>
  <sequences>
    <sequence>
      <number>${from}</number>
      <parent_act>${first.act}</parent_act> <!-- ${actNumbers} -->
      <title>Sequence ${from} Title</title>
      <sequence_function>${first.fn}</sequence_function> <!-- From <story_form> -->
      <dramatic_question>The immediate, uncertain question pulling the reader through this sequence.</dramatic_question>
      <sequence_objective>The concrete pursuit or approach the characters test here.</sequence_objective>
      <starting_state>Exact starting physical location(s), cast placement, and direct causal pickup from the prior ending hook (or opening status quo for Sequence 1).</starting_state>
      <canonical_locations>
        <location>Named location from world primer or relevant lore</location>
      </canonical_locations>
      <description>A concise 3–5 sentence narrative overview mapping how this sequence opens, builds through discoveries, complications, and character dynamics, and pivots at its climax.</description>
      <thread_storylines>
        <thread_storyline>
          <thread_id>${firstThread}</thread_id>
          <storyline_advancement>What specifically develops, complicates, or changes for this thread here.</storyline_advancement>
          <weaving_interaction>Concrete cross-pressure or trade-off where this thread complicates or intersects with another active thread.</weaving_interaction>
        </thread_storyline>
      </thread_storylines>
      <opposition_move>What rivals, institutions, or external pressures do off-stage based strictly on what they know (or the contrasting shift in a non-conflict form).</opposition_move>
      <setups_and_payoffs>
        <plant>
          <target_id>secret_id or thread_id</target_id>
          <detail>Concrete detail, clue, promise, or debt planted here.</detail>
          <benign_cover>Ordinary surface explanation characters believe right now.</benign_cover>
        </plant>
        <payoff>
          <target_id>secret_id or thread_id</target_id>
          <detail>Earlier setup paid off or inverted here (omit if none lands in this sequence).</detail>
          <expectation_vs_reality>What characters expected vs. what actually lands.</expectation_vs_reality>
        </payoff>
      </setups_and_payoffs>
      <relationship_shifts>
        <shift>
          <source_id>${leadName}</source_id>
          <target_id>${secondName}</target_id>
          <target_dynamic>Where their bond stands by the close of this sequence.</target_dynamic>
          <catalyst>Concrete moment in this sequence that shifts their dynamic.</catalyst>
        </shift>
      </relationship_shifts>
      <characters_in_focus>
        <character>${leadName}</character>
      </characters_in_focus>
      <four_corner_movement>How events test or stretch the lead's default habit through challenge, shared comfort, or an honest mirror.</four_corner_movement>
      <sequence_climax>The decisive turn or reversal resolving this sequence's dramatic question.</sequence_climax>
      <ending_hook>Exact terminal location, cast state, and causal launch into the next sequence (landing on the Act's Point of No Return on an Act's final sequence).</ending_hook>
      <next_sequence_boundary_guard>Specific upcoming turns, arrivals, or first-time introductions reserved strictly for Sequence N+1 (or final sequence resolution for Sequence ${total}).</next_sequence_boundary_guard>
    </sequence>
    <!-- Include ALL ${count} <sequence> blocks (number ${from} through ${to}) with their respective parent_act (${actRanges}) -->
  </sequences>
</response>
</output_format_description>`;
}

/** The sequence critic's output format, and the count it must enforce. */
export function sequenceReviewFormat(
    form: StoryForm,
    batch?: SequenceBatch | null,
    threads: PlannerThread[] = []
): string {
    const from = batch?.from ?? 1;
    const to = batch?.to ?? formSequenceCount(form);
    const count = to - from + 1;
    const required = batch
        ? `exactly ${count} sequences, numbered ${from} to ${to}, are required in this batch.`
        : `exactly ${count} sequences across ${actsPhrase(form)} are required.`;
    const threadList = threads.map((t) => t.id).filter(Boolean).join(', ') || 'T1';
    const batchLabel = batch ? formatSequenceBatchLabel(batch) : '';
    const isSubAct = Boolean(batch?.subActCount && batch.subActCount > 1 && batch.subActIndex);
    const isFinalSubAct = isSubAct ? batch!.subActIndex === batch!.subActCount : true;
    const subActReviewNote =
        isSubAct && !isFinalSubAct && batch?.actNumber !== undefined
            ? ` Part ${batch.subActIndex} of ${batch.subActCount} for Act ${batch.actNumber}: do NOT fail this batch for reserving Act ${batch.actNumber}'s closing Point of No Return or remaining knots/shifts for later parts of Act ${batch.actNumber}.`
            : isSubAct && isFinalSubAct && batch?.actNumber !== undefined
              ? ` Final part (Part ${batch.subActIndex} of ${batch.subActCount}) for Act ${batch.actNumber}: verify earlier Act ${batch.actNumber} sequences plus this batch together fulfill Act ${batch.actNumber} and land its Point of No Return.`
              : '';
    const batchNote = batch
        ? `\n\nBATCH NOTE: Only ${batchLabel} is under review here; other sequences of the story are absent on purpose.${from > 1 ? ` Check that Sequence ${from} picks up cleanly from Sequence ${from - 1} in <sequences_already_planned>.` : ''}${subActReviewNote}`
        : '';
    return `<output_format_description>
FORMATTING DIRECTIVE: Return your evaluation strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

EVALUATION DIRECTIVE:
1. Verify all ${count} sequences (Sequences ${from} through ${to}) are present in order inside their parent acts from <story_form>.
2. Verify Parent Act knots, setups/payoffs, relationship shifts, opposition pressure, and end-of-act Points of No Return are distributed across their sequences, and active threads (${threadList}) weave with real cross-pressure.
3. Verify <secret_briefing> discipline: scheduled seeds are planted innocently with benign cover explanations, zero unrevealed truths leak early, and due reveals pay off planted seeds.
4. If setting status to FAIL, populate BOTH <issues> (citing exact Sequence locations such as "Sequence ${from}") and <deviation_reasons> so the Surgical Editor can repair only the weak sequences.

Output Schema:
<response>
  <critique_analysis>Evaluate causal hinges, parent act fulfillment, secret discipline, thread cross-pressures, grounded locations, scale calibration, and spatial/causal handoffs across Sequences ${from} through ${to}.</critique_analysis>
  <status>PASS</status> <!-- or FAIL -->
  <issues>
    <issue>
      <severity>MAJOR</severity>
      <category>STRUCTURE | CONTINUITY | PAYOFF | COMPLEXITY | SECRET</category>
      <location>Sequence ${from}</location>
      <description>Specific structural, continuity, payoff, or secret-keeping defect in this sequence.</description>
      <fix_suggestion>Actionable fix grounded in story canon.</fix_suggestion>
    </issue>
  </issues>
  <deviation_reasons>
    <reason>Exact issue and how to fix it. If fewer than ${count} sequences are generated, FAIL and explicitly demand all ${count} sequences.</reason>
  </deviation_reasons>
</response>
</output_format_description>

MANDATORY CRITERION: Count the <sequence> tags. If fewer than ${count} sequences are present (e.g. only 1 or 2 sequences generated), status MUST be FAIL with deviation reason "Incomplete structure: ${required}"${batchNote}`;
}

export { scenePlannerFormat, sceneReviewFormat } from './sceneFormats';
