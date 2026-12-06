/**
 * @module domain/story/formPrompt
 * The story form as the planners read it: the `<story_form>` block and the two craft guides,
 * each rendered for the acts and sequences of the form in hand. See `docs/STORY_FORMS.md`.
 */
import {
    NARRATIVE_ACTS,
    NARRATIVE_SEQUENCES,
    type NarrativeActDefinition,
    type NarrativeActId,
    type NarrativeSequenceDefinition,
    type NarrativeSequenceId
} from '@/config/narrativeStructurePrompts';
import type { FormAct, StoryForm } from '@/types';
import {
    FORM_PHASES,
    formCraftSlot,
    formPhaseRanges,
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
    return `<story_form name="${form.name}" acts="${form.acts.length}" sequences="${formSequenceCount(form)}">
${acts}
</story_form>`;
}

/** The four act functions, each with the sequences of this form it covers. */
export function formatActFunctionGuideXml(form: StoryForm): string {
    const ranges = formPhaseRanges(form);
    const body = FORM_PHASES.filter((phase) => ranges[phase].to >= ranges[phase].from)
        .map((phase) => {
            const act: NarrativeActDefinition = NARRATIVE_ACTS[PHASE_ACT_ID[phase]];
            const scope = sequenceRangeLabel(ranges[phase].from, ranges[phase].to);
            return `  <act_function id="${act.id}" scope="${scope}" title="${act.title}">
    <primary_job>${act.primaryJob}</primary_job>
    <pacing_stakes_rule>${act.pacingStakesRule}</pacing_stakes_rule>
    <short_description>${act.context}</short_description>
    <craft_directives>${act.prompt}</craft_directives>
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
