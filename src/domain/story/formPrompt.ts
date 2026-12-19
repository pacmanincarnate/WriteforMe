/**
 * @module domain/story/formPrompt
 * The story form as the planners read it: the `<story_form>` block and the two craft guides,
 * each rendered for the acts and sequences of the form in hand. See `docs/STORY_FORMS.md`.
 */
import {
    NARRATIVE_ACTS,
    NARRATIVE_SEQUENCES,
    formatActiveActAndSequenceXml,
    formatScenePlannerActAndSequenceXml,
    resolveNarrativeActForSequence,
    resolveNarrativeSequenceForIndex,
    type NarrativeActDefinition,
    type NarrativeActId,
    type NarrativeSequenceDefinition,
    type NarrativeSequenceId
} from '@/config/narrativeStructurePrompts';
import type { FormAct, StoryForm } from '@/types';
import {
    FORM_PHASES,
    formCraftSlot,
    formPhaseForSequence,
    formPhaseRanges,
    formSequence,
    formSequenceCount,
    type FormPhase
} from './form';

const PHASE_ACT_ID: Record<FormPhase, NarrativeActId> = {
    setup: 'ACT_1',
    rising: 'ACT_2A',
    falling: 'ACT_2B',
    closing: 'ACT_3'
};

/** "Sequence 3", "Sequences 3–6", or "none" for an empty range. */
export function sequenceRangeLabel(from: number, to: number): string {
    if (to < from) return 'none';
    return from === to ? `Sequence ${from}` : `Sequences ${from}–${to}`;
}

/** The numbers of an act's sequences, as "Sequence 3" or "Sequences 3–6". */
export function actSequenceRange(act: FormAct): string {
    return sequenceRangeLabel(
        act.sequences[0].number,
        act.sequences[act.sequences.length - 1].number
    );
}

/** The craft guide entry a sequence of the form takes. */
export function formSequenceCraft(form: StoryForm, seqNumber: number): NarrativeSequenceDefinition {
    return NARRATIVE_SEQUENCES[`SEQUENCE_${formCraftSlot(form, seqNumber)}` as NarrativeSequenceId];
}

/** "Sequence 3", "Sequences 3 and 7", "Sequences 2, 3 and 7". */
function sequenceNumbersLabel(numbers: number[]): string {
    if (numbers.length === 1) return `Sequence ${numbers[0]}`;
    return `Sequences ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
}

/** What a planner and its critic are told when the author has fixed beats in their own words. */
function formatFixedByAuthorRule(form: StoryForm): string {
    const pinned = form.acts
        .flatMap((act) => act.sequences)
        .filter((seq) => seq.pinned)
        .map((seq) => seq.number);
    if (pinned.length === 0) return '';
    const one = pinned.length === 1;
    return `\n  <author_fixed_points>${sequenceNumbersLabel(pinned)} ${one ? 'carries' : 'carry'} <fixed_by_author>: ${one ? 'an event' : 'events'} the author wrote. ${one ? 'It' : 'Each'} must happen in ${one ? 'that' : 'its'} sequence as written. Do not move it to another sequence, soften it or replace it; plan what comes before so that it is earned and what comes after so that it matters. A plan that leaves ${one ? 'it' : 'one'} out is wrong and must be rejected.</author_fixed_points>`;
}

/** The form itself: every act, the sequences in it, and what each one must do. */
export function formatStoryFormXml(form: StoryForm): string {
    const acts = form.acts
        .map((act) => {
            const sequences = act.sequences
                .map((seq) => {
                    const role = seq.role ? ` role="${seq.role}"` : '';
                    const guidance = seq.guidance
                        ? `\n      <deliver>${seq.guidance}</deliver>`
                        : '';
                    const pinned = seq.pinned
                        ? `\n      <fixed_by_author>${seq.pinned}</fixed_by_author>`
                        : '';
                    return `    <sequence number="${seq.number}" act="${act.number}"${role}>
      <function>${seq.function}</function>${guidance}${pinned}
    </sequence>`;
                })
                .join('\n');
            return `  <act number="${act.number}" holds="${actSequenceRange(act)}">
    <act_function>${act.title}. ${act.function}</act_function>
${sequences}
  </act>`;
        })
        .join('\n');
    const note = form.planner_note ? `\n  <form_note>${form.planner_note}</form_note>` : '';
    return `<story_form name="${form.name}" acts="${form.acts.length}" sequences="${formSequenceCount(form)}">${note}${formatFixedByAuthorRule(form)}
${acts}
</story_form>`;
}

/** The four act functions, each with the sequences of this form it covers. */
export function formatActFunctionGuideXml(
    form: StoryForm,
    options: { macroOnly?: boolean } = {}
): string {
    if (form.craft === 'plain') return '';
    const { macroOnly = false } = options;
    const ranges = formPhaseRanges(form);
    const body = FORM_PHASES.filter((phase) => ranges[phase].to >= ranges[phase].from)
        .map((phase) => {
            const act: NarrativeActDefinition = NARRATIVE_ACTS[PHASE_ACT_ID[phase]];
            const scope = sequenceRangeLabel(ranges[phase].from, ranges[phase].to);
            const craftLine = macroOnly
                ? ''
                : `\n    <craft_directives>${act.prompt}</craft_directives>`;
            return `  <act_function id="${act.id}" scope="${scope}" title="${act.title}">
    <primary_job>${act.primaryJob}</primary_job>
    <pacing_stakes_rule>${act.pacingStakesRule}</pacing_stakes_rule>
    <short_description>${act.context}</short_description>${craftLine}
  </act_function>`;
        })
        .join('\n');
    const mapping = form.acts
        .map((act) => `Act ${act.number} = ${actSequenceRange(act)}`)
        .join('; ');

    return `<act_function_craft_guide>
  <!-- Acts of this story: ${mapping} -->
${body}
</act_function_craft_guide>`;
}

/** The craft elevation entry for every sequence of the form, by its number. */
export function formatSequenceCraftGuideXml(form: StoryForm): string {
    if (form.craft === 'plain') return '';
    const body = form.acts
        .flatMap((act) =>
            act.sequences.map((seq) => {
                const craft = formSequenceCraft(form, seq.number);
                return `  <sequence_craft number="${seq.number}" act="${act.number}" parent_act="${craft.parentActId}" title="${craft.title}">
    <ai_pitfall_addressed>${craft.aiPitfallAddressed}</ai_pitfall_addressed>
    <key_craft_elevation>${craft.keyCraftElevation}</key_craft_elevation>
    <short_description>${craft.context}</short_description>
    <craft_directives>${craft.prompt}</craft_directives>
  </sequence_craft>`;
            })
        )
        .join('\n');

    return `<sequence_craft_elevation_guide>
${body}
</sequence_craft_elevation_guide>`;
}

type SequenceRecord = Record<string, unknown>;

export interface SceneCraft {
    act: NarrativeActDefinition;
    sequence: NarrativeSequenceDefinition;
}

/**
 * The act function and sequence craft for the sequence a scene sits in. A sequence keeps an
 * override it carries (`narrative_act_id`, `narrative_sequence_id`). A story whose sequences no
 * longer match its form, after one was inserted by hand, is read by position instead.
 */
export function sceneCraftFor(
    form: StoryForm,
    seqIdx: number,
    sequences?: ReadonlyArray<SequenceRecord> | null,
    sequence?: SequenceRecord | null
): SceneCraft {
    const list = Array.isArray(sequences) ? sequences : [];
    const seqObj = sequence || list[seqIdx] || null;
    const offForm = list.length > 0 && list.length !== formSequenceCount(form);
    const has = (key: string) => typeof seqObj?.[key] === 'string' && Boolean(seqObj[key]);
    const number = Math.min(
        formSequenceCount(form),
        Math.max(1, Math.trunc(Number(seqObj?.number || seqIdx + 1)) || 1)
    );

    let act: NarrativeActDefinition;
    if (offForm || has('narrative_act_id')) {
        act = resolveNarrativeActForSequence(seqIdx, list, seqObj);
    } else {
        const phase = formPhaseForSequence(form, number);
        const range = formPhaseRanges(form)[phase];
        act = {
            ...NARRATIVE_ACTS[PHASE_ACT_ID[phase]],
            sequenceScope: sequenceRangeLabel(range.from, range.to)
        };
    }
    const craft =
        offForm || has('narrative_sequence_id')
            ? resolveNarrativeSequenceForIndex(seqIdx, list, seqObj)
            : formSequenceCraft(form, number);
    return { act, sequence: craft };
}

/** For a form without conflict craft: the beat's own function, and the form's note. */
function formatPlainSceneCraftXml(
    form: StoryForm,
    seqIdx: number,
    sequence?: SequenceRecord | null,
    scenePos?: { sceneIndex: number; totalScenes: number }
): string {
    const count = formSequenceCount(form);
    const number = Math.min(
        count,
        Math.max(1, Math.trunc(Number(sequence?.number || seqIdx + 1)) || 1)
    );
    const beat = formSequence(form, number);
    const lines = [
        `- Story Form: ${form.name}`,
        `- Sequence ${number} of ${count}: ${beat?.title || ''}`,
        scenePos && scenePos.totalScenes > 0
            ? `- Scene Position in Sequence: Scene ${scenePos.sceneIndex + 1} of ${scenePos.totalScenes}`
            : '',
        beat ? `- What This Sequence Does: ${[beat.function, beat.guidance].filter(Boolean).join('. ')}` : '',
        form.planner_note ? `- Form Note: ${form.planner_note}` : ''
    ].filter(Boolean);
    return `<active_sequence_function>\n${lines.join('\n')}\n</active_sequence_function>`;
}

/** `<active_act_function>` and `<active_sequence_craft>` for the scene in hand. */
export function formatSceneCraftXml(
    form: StoryForm,
    seqIdx: number,
    sequences?: ReadonlyArray<SequenceRecord> | null,
    sequence?: SequenceRecord | null,
    scenePos?: { sceneIndex: number; totalScenes: number }
): string {
    if (form.craft === 'plain') return formatPlainSceneCraftXml(form, seqIdx, sequence, scenePos);
    const craft = sceneCraftFor(form, seqIdx, sequences, sequence);
    return formatActiveActAndSequenceXml(craft.act, craft.sequence, scenePos);
}

/** Concise `<active_act_function>` and `<active_sequence_craft>` (or `<active_sequence_function>` for plain forms) for Scene Agent. */
export function formatScenePlannerCraftXml(
    form: StoryForm,
    seqIdx: number,
    sequences?: ReadonlyArray<SequenceRecord> | null,
    sequence?: SequenceRecord | null
): string {
    if (form.craft === 'plain') return formatPlainSceneCraftXml(form, seqIdx, sequence);
    const craft = sceneCraftFor(form, seqIdx, sequences, sequence);
    return formatScenePlannerActAndSequenceXml(craft.act, craft.sequence);
}

/** Returns `<author_fixed_point>` when a sequence has an author-pinned event, or empty string. */
export function formatSequenceFixedPointXml(form: StoryForm, seqNumber: number): string {
    const pinned = formSequence(form, seqNumber)?.pinned?.trim();
    if (!pinned) return '';
    return `<author_fixed_point>
The author pinned this specific event for Sequence ${seqNumber}: ${pinned}
Stage it directly in one of this sequence's scenes as written, with earlier scenes earning its setup and later scenes honoring its fallout.
</author_fixed_point>`;
}
