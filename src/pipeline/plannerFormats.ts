/**
 * @module pipeline/plannerFormats
 * The output formats the act and sequence planners and their critics are given, written for the
 * story form in hand: how many acts, which sequences each holds, and what each must do.
 * See `docs/STORY_FORMS.md`.
 */
import {
    actSequenceRange,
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
function actSchemaBlock(form: StoryForm, act: FormAct): string {
    const isLast = act.number === form.acts.length;
    const isFirst = act.number === 1 && !isLast;
    const range = actSequenceRange(act);
    const label = `Act ${roman(act.number)}`;
    const next = `Act ${roman(act.number + 1)}`;
    const map = act.sequences.map((seq) => `${seq.function} (Seq ${seq.number})`).join(', ');

    const lines = isFirst
        ? {
              thematic: `Deep thematic and emotional exploration of ${label}. Establish status quo equilibrium, introduce core thematic argument, and disrupt equilibrium.`,
              dramatic: `Narrative movement across ${range}: ${map}. Detail starting emotional/value state, rising action, sequence division, and Point of No Return climax crossing into ${next}.`,
              threads: `How active plot threads originate, interweave, and create initial friction in ${label}.`,
              character: `Protagonist flaw confrontation. Ground in defined "Lie Believed" and what triggers the disruption.`,
              issues: `Structural problems or pacing pitfalls for downstream ${range} planners.`,
              world: 'How setting and lore rules are introduced here.',
              knot: 'Irreversible event collision...',
              interaction: 'Plot thread event forces character crisis.'
          }
        : isLast
          ? {
                thematic:
                    'Narrative synthesis and catharsis. Resolve the core thematic argument and establish a transformed Todorov equilibrium.',
                dramatic: `High-tension pacing through ${range}: ${map}.`,
                threads:
                    'Definitively converge all remaining narrative threads to ultimate closure or intentional resonant lingering hooks.',
                character:
                    'Character embraces the "Truth Needed," achieving synthesis and profound internal/external transformation.',
                issues: 'Guard against anti-climactic resolution, rushed denouement, or dropped character payoffs.',
                world: 'How the world state is permanently transformed post-climax.',
                knot: 'Climactic confluence...',
                interaction: 'All lingering threads converge at the point of maximum consequence.'
            }
          : {
                thematic: `Exploration of sustained narrative disequilibrium. Test the thematic argument through escalating crises, irreversible trials, and devastating reversals across ${plural(act.sequences.length, 'sequence')}.`,
                dramatic: `Movement across ${range}. Map ${map}, and the Point of No Return crossing into ${next}.`,
                threads: `Collide primary and secondary plot threads at the central knot and at the climax of ${label}.`,
                character:
                    'Push character defenses toward collapse. Strain and strip away the "Lie Believed" before the truth can take root.',
                issues: `Pacing pitfalls, saggy middle prevention, and constraints for ${range}.`,
                world: 'How the world expands and hidden rules/consequences are unveiled.',
                knot: 'Mid-story collision...',
                interaction: 'Primary thread crisis forces secondary thread explosion.'
            };

    return `    <act>
      <number>${act.number}</number>
      <title>${label}: a title of your own for this act of this story</title>
      <act_mandate>
        - **THEMATIC & STRUCTURAL FUNCTION:** ${lines.thematic}
        - **DRAMATIC ARC & PACING CURVES:** ${lines.dramatic}
        - **THREAD PROGRESSION & CONVERGENCE:** ${lines.threads}
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** ${lines.character}
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** ${lines.issues}
      </act_mandate>
      <world_building_developments>${lines.world}</world_building_developments>
      <knots>
        <knot>
          <description>${lines.knot}</description>
          <interaction>${lines.interaction}</interaction>
        </knot>
      </knots>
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
    const threadStatuses =
        threads.length > 0
            ? threads
                  .map(
                      (t) =>
                          `    <thread_status>\n      <thread_id>${t.id}</thread_id>\n      <status>Definitive status and trajectory for thread "${t.name}" across the act structure.</status>\n    </thread_status>`
                  )
                  .join('\n')
            : `    <thread_status>\n      <thread_id>T1</thread_id>\n      <status>Exact status of primary plot thread.</status>\n    </thread_status>`;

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
4. MANDATORY THREAD COVERAGE: You MUST declare a <thread_status> block inside <thread_statuses_at_end> for EVERY active thread listed in <narrative_threads> (${threads.map((t) => t.id).join(', ') || 'T1'}).

Output Schema:
<response>
  <acts>
${form.acts.map((act) => actSchemaBlock(form, act)).join('\n')}
  </acts>

  <thread_statuses_at_end>
${threadStatuses}
  </thread_statuses_at_end>

  <relationship_shifts>
    <shift>
      <source_id>${castNames[0] || 'Character Name'}</source_id>
      <target_id>${castNames[1] || 'Character Name'}</target_id>
      <new_dynamic>How their relationship fundamentally evolved across the acts.</new_dynamic>
    </shift>
  </relationship_shifts>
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
2. Verify all active thread IDs (${threads.map((t) => t.id).join(', ') || 'T1'}) have a declared status in <thread_statuses_at_end>.
3. If the outline is structurally sound and narrative developments are logical and earned, set status to PASS.
4. If setting status to FAIL, you MUST list specific, actionable reasons in <deviation_reasons> (e.g. "Act ${middle} is missing ANTICIPATED ISSUES & CRITICAL CONSTRAINTS heading", "Thread T2 missing from thread_statuses_at_end", or "Act ${middle} turning point lacks dramatic reversal") so the Act Agent can surgically address them on revision.

Output Schema:
<response>
  <critique_analysis>Critically analyze each Act's mandate, structural points, and thread statuses. Specifically verify that all five mandate sections are present and robustly addressed in EACH act. Verify every thread ID from the input is accounted for in thread_statuses_at_end.</critique_analysis>
  <status>PASS</status> <!-- or FAIL -->
  <deviation_reasons>
    <reason>Explain the exact issue and how to fix it.</reason>
  </deviation_reasons>
</response>
</output_format_description>`;
}

/** "Acts 1, 2, and 3" */
const actsPhrase = (form: StoryForm): string =>
    `${form.acts.length === 1 ? 'Act' : 'Acts'} ${listNumbers(form.acts.map((act) => act.number))}`;

/** The sequence planner's output format: every sequence of the form, by act. */
export function sequencePlannerFormat(form: StoryForm, batch?: SequenceBatch | null): string {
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
    const batchNote = batch
        ? `\nBATCH DIRECTIVE: This story has ${total} sequences and is planned one act at a time. This reply holds Sequences ${from} to ${to} ONLY.${from > 1 ? ` Sequences 1 to ${from - 1} are already planned and are given in <sequences_already_planned>: continue from where Sequence ${from - 1} ends and do not return them again.` : ''}${to < total ? ` Sequences ${to + 1} to ${total} are planned next: leave their events to them.` : ''}\n`
        : '';

    return `<output_format_description>
FORMATTING DIRECTIVE: Return your sequences strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

MANDATORY ARCHITECTURE DIRECTIVE: You MUST generate EXACTLY ${count} SEQUENCES${across}:
${architecture}
${batchNote}
DO NOT stop early. You MUST include all ${count} <sequence> blocks in your response.

COMPLETENESS & CONCISENESS DIRECTIVE: You MUST complete ${all} across ${span} in this single response without truncation. To fit ${all} comfortably within output token limits, maintain high narrative density: write 1 to 2 focused, punchy sentences for EACH of the 5 required headings in <description>. Do not write multi-paragraph essays per heading. Ensure every sequence has all 5 bold headings populated concisely so ${all} are generated completely.

Output Schema:
<response>
  <sequences>
    <sequence>
      <number>${from}</number>
      <parent_act>${first.act}</parent_act> <!-- ${actNumbers} -->
      <title>Sequence ${from} Title</title>
      <sequence_function>${first.fn}</sequence_function> <!-- From <story_form> -->
      <dramatic_question>The localized dramatic question driving this sequence.</dramatic_question>
      <starting_state>Exact starting physical location(s), characters present, and causal pickup from the previous sequence's ending_hook (or status quo baseline for Sequence 1).</starting_state>
      <description>
        - **THEMATIC & STRUCTURAL FUNCTION:** Deep thematic and emotional exploration of this sequence. Explain its role in the global value shift.
        - **DRAMATIC ARC & PACING CURVES:** Map the sequence-level narrative movement. Detail the starting state, rising action, and dramatic climax.
        - **THREAD PROGRESSION & CONVERGENCE:** Describe how active plot threads evolve and intersect within this sequence.
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** Focus on internal struggles, character tests, and shifting motivations. (MID-STORY MANDATE: At least one sequence between the opening act and the final act must explicitly incorporate a strong counterpoint to the protagonist's core lie that challenges their worldview and adds psychological complexity).
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Identify potential structural problems for downstream scene planners to navigate.
      </description>
      <sequence_objective>The single most important narrative goal this sequence accomplishes.</sequence_objective>
      <threads_advanced>
        <thread>T1</thread>
      </threads_advanced>
      <thread_storylines>
        <thread_storyline>
          <thread_id>T1</thread_id>
          <storyline_advancement>Detailed description of what develops, complicates, or changes for this thread during this sequence.</storyline_advancement>
          <weaving_interaction>How this thread weaves into, clashes with, or impacts the main plot or other active threads in this sequence.</weaving_interaction>
        </thread_storyline>
      </thread_storylines>
      <characters_in_focus>
        <character>Character Name</character>
      </characters_in_focus>
      <four_corner_movement>How this sequence's events test the Main Character's Safety Habit via Challenger friction, Comforter temptation, or Warning mirror</four_corner_movement>
      <sequence_climax>The specific moment of resolution or reversal for this sequence's dramatic question.</sequence_climax>
      <ending_hook>How the sequence ends — including the exact terminal location and state that propel characters directly into the next sequence's starting_state.</ending_hook>
      <next_sequence_boundary_guard>Explicitly name what upcoming plot turns, location arrivals, or first-time primary character introductions belong strictly to Sequence N+1 and MUST NOT be preempted in this sequence (or state final sequence resolution for Sequence ${total}).</next_sequence_boundary_guard>
    </sequence>
    <!-- Include ALL ${count} <sequence> blocks (number ${from} through ${to}) with their respective parent_act (${actRanges}) -->
  </sequences>
</response>
</output_format_description>`;
}

/** The sequence critic's output format, and the count it must enforce. */
export function sequenceReviewFormat(form: StoryForm, batch?: SequenceBatch | null): string {
    const from = batch?.from ?? 1;
    const to = batch?.to ?? formSequenceCount(form);
    const count = to - from + 1;
    const required = batch
        ? `exactly ${count} sequences, numbered ${from} to ${to}, are required in this batch.`
        : `exactly ${count} sequences across ${actsPhrase(form)} are required.`;
    const batchNote = batch
        ? `\n\nBATCH NOTE: This story is planned one act at a time. Only Sequences ${from} to ${to} are under review here; the other sequences of the story are absent on purpose and that is not a fault.${from > 1 ? ` Check that Sequence ${from} picks up from the end of Sequence ${from - 1} in <sequences_already_planned>.` : ''}`
        : '';
    return `<output_format_description>
FORMATTING DIRECTIVE: Return your evaluation strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <critique_analysis>Analyze each sequence's dramatic question, dramatic purpose, pacing contribution, causal linkage, spatial/state alignment between Sequence N's ending_hook and Sequence N+1's starting_state, and anti-preemption boundaries (no duplicate character introductions or encroaching events). VERIFY that EXACTLY ${count} sequences (Sequences ${from} through ${to}) are present.</critique_analysis>
  <status>PASS</status> <!-- or FAIL -->
  <deviation_reasons>
    <reason>Explain the exact issue and how to fix it. If fewer than ${count} sequences are generated, FAIL and explicitly demand all ${count} sequences.</reason>
  </deviation_reasons>
</response>
</output_format_description>

MANDATORY CRITERION: Count the <sequence> tags. If fewer than ${count} sequences are present (e.g. only 1 or 2 sequences generated), status MUST be FAIL with deviation reason "Incomplete structure: ${required}"${batchNote}`;
}
