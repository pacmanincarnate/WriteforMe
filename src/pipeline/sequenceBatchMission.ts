/**
 * @module pipeline/sequenceBatchMission
 * Dynamic, role-and-sub-act-aware `<batch_mission>` (Generator/Surgical) and
 * `<review_mission>` (Reviewer) builders placed strictly post-CACHE_POINT.
 * Focuses each sequence batch on its exact dramatic job without flushing cross-act
 * KV/prompt caches or contradicting non-standard story forms.
 */

import {
    formPhaseForSequence,
    formSequenceCount,
    formSequences,
    formatSequenceBatchLabel,
    type SequenceBatch
} from '@/domain/story';
import type { FormAct, FormSequence, StoryForm } from '@/types';
import { escapeXml } from '@/utils';
import { asArray, asString, type PipelineStory } from './context';

interface BatchMissionMeta {
    scopeLabel: string;
    partAttr: string;
    actAttr: string;
    activeAct: FormAct | null;
    actTitle: string;
    actLastSeq: number | null;
    isWholeForm: boolean;
    isSubAct: boolean;
    isFinalSubAct: boolean;
    landsActPnr: boolean;
    isPlainForm: boolean;
    batchSeqs: FormSequence[];
    nextSeqInAct: FormSequence | null;
    hasCompletedActs: boolean;
    hasHorizonActs: boolean;
}

function resolveBatchMeta(
    form: StoryForm,
    batch: SequenceBatch | null | undefined,
    story?: PipelineStory | null
): BatchMissionMeta {
    const total = formSequenceCount(form);
    const from = batch?.from ?? 1;
    const to = batch?.to ?? total;
    const isWholeForm = !batch || (from === 1 && to === total);
    const batchSeqs = formSequences(form).filter((s) => s.number >= from && s.number <= to);

    const activeAct =
        batch?.actNumber !== undefined
            ? form.acts.find((a) => a.number === batch.actNumber) || null
            : form.acts.find(
                  (a) =>
                      a.sequences.length > 0 &&
                      from >= a.sequences[0].number &&
                      to <= a.sequences[a.sequences.length - 1].number
              ) || null;

    const actLastSeq =
        activeAct && activeAct.sequences.length > 0
            ? activeAct.sequences[activeAct.sequences.length - 1].number
            : null;
    const isSubAct = Boolean(batch?.subActCount && batch.subActCount > 1 && batch.subActIndex);
    const isFinalSubAct = isSubAct ? batch!.subActIndex === batch!.subActCount : true;
    const landsActPnr = activeAct && actLastSeq !== null ? to === actLastSeq : isWholeForm;

    const storyActs = asArray<Record<string, unknown>>(story?.acts);
    const storyAct = activeAct
        ? storyActs.find((a) => Number(a.number) === activeAct.number)
        : undefined;
    const actTitle = asString(storyAct?.title).trim() || activeAct?.title || form.name;

    const nextSeqInAct =
        isSubAct && !isFinalSubAct && activeAct
            ? activeAct.sequences.find((s) => s.number === to + 1) || null
            : null;

    const scopeLabel = isWholeForm
        ? `All ${total} sequences (${form.name})`
        : formatSequenceBatchLabel({
              from,
              to,
              ...(activeAct ? { actNumber: activeAct.number } : {}),
              ...(isSubAct
                  ? { subActIndex: batch!.subActIndex, subActCount: batch!.subActCount }
                  : {})
          });

    return {
        scopeLabel,
        partAttr: isSubAct ? ` part="${batch!.subActIndex} of ${batch!.subActCount}"` : '',
        actAttr: activeAct ? ` act="${activeAct.number}"` : '',
        activeAct,
        actTitle,
        actLastSeq,
        isWholeForm,
        isSubAct,
        isFinalSubAct,
        landsActPnr,
        isPlainForm: form.craft === 'plain',
        batchSeqs,
        nextSeqInAct,
        hasCompletedActs: Boolean(activeAct && activeAct.number > 1),
        hasHorizonActs: Boolean(activeAct && activeAct.number < form.acts.length)
    };
}

function describeBatchDramaticFocus(meta: BatchMissionMeta, form: StoryForm): string {
    if (meta.isWholeForm) {
        return meta.isPlainForm
            ? `Complete non-conflict arc across "${meta.actTitle}": build warmth, sensory contrast, an unexpected recasting element, and quiet recognition across all sequences without forcing antagonism.`
            : `Complete arc across "${meta.actTitle}": connect every sequence causally from baseline through escalation, turning pivot, reckoning, and transformed aftermath.`;
    }
    const roles = new Set(meta.batchSeqs.map((s) => s.role).filter(Boolean));
    const position = !meta.isSubAct
        ? `Full Act ${meta.activeAct?.number ?? ''}`
        : meta.batchSeqs[0] &&
            meta.activeAct &&
            meta.batchSeqs[0].number === meta.activeAct.sequences[0].number
          ? `Opening part of Act ${meta.activeAct.number}`
          : meta.isFinalSubAct
            ? `Closing part of Act ${meta.activeAct?.number ?? ''}`
            : `Middle part of Act ${meta.activeAct?.number ?? ''}`;
    const roleHints: string[] = [];
    if (roles.has('status_quo')) roleHints.push('establish the lived-in baseline');
    if (roles.has('inciting')) roleHints.push('land the undeniable disruption');
    if (roles.has('lock_in')) roleHints.push('earn the costly threshold commitment');
    if (roles.has('midpoint')) {
        roleHints.push(
            meta.isPlainForm
                ? 'deliver the unexpected recasting shift'
                : 'pivot sharply on the Midpoint shift'
        );
    }
    if (roles.has('low_point')) {
        roleHints.push('bring earlier choices and opposition pressure due in a defining impasse');
    }
    if (roles.has('climax')) {
        roleHints.push('pay off planted setups in the decisive confrontation');
    }
    if (roles.has('resolution')) {
        roleHints.push('register the transformed equilibrium and human cost');
    }
    if (roleHints.length === 0) {
        const phase = meta.batchSeqs[0]
            ? formPhaseForSequence(form, meta.batchSeqs[0].number)
            : 'rising';
        roleHints.push(
            meta.isPlainForm
                ? 'deepen lived-in texture, relationships, and quiet contrast'
                : phase === 'falling'
                  ? 'tighten adaptive counter-pressure and raise personal costs'
                  : 'escalate active pursuit, deepen thread braiding, and widen the new arena'
        );
    }
    return `${position.trim()} ("${meta.actTitle}"): ${roleHints.join(', ')}.`;
}

function sequenceFocusLine(
    seq: FormSequence,
    form: StoryForm,
    isPlainForm: boolean,
    isGenerator: boolean
): string {
    const label = `Sequence ${seq.number} (${seq.title})`;
    if (isPlainForm) {
        if (seq.role === 'status_quo') {
            return isGenerator
                ? `- ${label}: Introduce people, place, and ordinary rhythms through sensory specificity and quiet warmth—no invented villain or ticking clock.`
                : `- Verify ${label} grounds people, place, and ordinary textures without inventing artificial antagonism.`;
        }
        if (seq.role === 'midpoint') {
            return isGenerator
                ? `- ${label}: Bring in an unexpected element or perspective that gently recasts earlier patterns through contrast and juxtaposition.`
                : `- Verify ${label} recasts earlier patterns through surprising contrast rather than melodrama.`;
        }
        if (seq.role === 'resolution') {
            return isGenerator
                ? `- ${label}: Reconcile opening routines and the unexpected element into understated recognition without explanatory speeches.`
                : `- Verify ${label} reconciles earlier motifs cleanly into quiet, image-driven recognition.`;
        }
        return isGenerator
            ? `- ${label}: Deepen patterns, bonds, and small discoveries along the established line with unhurried precision.`
            : `- Verify ${label} deepens established motifs and relationships naturally without artificial urgency.`;
    }

    switch (seq.role) {
        case 'status_quo':
            return isGenerator
                ? `- ${label}: Craft a self-contained opening mini-arc with a concrete everyday pursuit, live bonds across available cast (including supporting characters), a visible hairline crack, and grounded setup pointing toward the coming turn—keeping the inciting disruption out of this sequence unless no separate inciting sequence exists.`
                : `- Verify ${label} plays as an active lived-in opening mini-arc with a visible hairline crack and live human interaction (not solitary brooding or preempting the inciting incident).`;
        case 'inciting':
            return isGenerator
                ? `- ${label}: Deliver the undeniable disruption aimed straight at what the lead protects, forcing active resistance and ending on an urgent, concrete dilemma.`
                : `- Verify ${label} lands a material disruption and ends on an urgent choice rather than passive drift.`;
        case 'lock_in':
            return isGenerator
                ? `- ${label}: Escalate smart attempts to preserve normalcy until options genuinely narrow and the lead makes an earned, costly threshold commitment.`
                : `- Verify ${label} closes easy retreats through active choices and earns the threshold commitment.`;
        case 'midpoint':
            return isGenerator
                ? `- ${label}: Land a transformative discovery, reversal, or commitment tying external plot directly to personal vulnerability so earlier details click into a new light and shift the pursuit's direction.`
                : `- Verify ${label} delivers a genuine Midpoint shift that recontextualizes earlier events and changes the direction or meaning of the pursuit.`;
        case 'low_point':
            return isGenerator
                ? `- ${label}: Bring adaptive opposition and the lead's own blind spot due at once; strip away safety nets through specific, earned losses calibrated to the story's genre (no unearned melodrama).`
                : `- Verify ${label} roots the defining setback or impasse in prior choices and the lead's blind spot rather than coincidence.`;
        case 'climax':
            return isGenerator
                ? `- ${label}: Converge active threads into the decisive confrontation using strictly established tools, bonds, and planted setups—requiring a costly final choice aligned with the core thematic argument.`
                : `- Verify ${label} resolves active threads through costly, earned agency built on planted setups rather than last-minute coincidence.`;
        case 'resolution':
            return isGenerator
                ? `- ${label}: Register the real human aftermath and echo an opening routine, location, or dynamic in a transformed light—trust concrete action and image over summary speeches.`
                : `- Verify ${label} settles remaining threads cleanly and echoes the opening world in a changed state.`;
        default: {
            const phase = formPhaseForSequence(form, seq.number);
            if (phase === 'falling') {
                return isGenerator
                    ? `- ${label}: Pit proactive effort against observant, adaptive counter-pressure so every partial win incurs a sharper personal, relational, or tactical trade-off in weaving_interaction.`
                    : `- Verify ${label} shows credible, adaptive counter-pressure and forces real cross-thread trade-offs rather than easy wins or static stalling.`;
            }
            if (phase === 'closing') {
                return isGenerator
                    ? `- ${label}: Tighten toward the final confrontation using earned momentum, fresh clarity, and established alliances; keep climax payoffs reserved if the climax sequence follows.`
                    : `- Verify ${label} builds earned final momentum strictly from established tools and bonds without resolving the climax early.`;
            }
            return isGenerator
                ? `- ${label}: Drive "Therefore / But" momentum through unfamiliar rules, independent ally agendas, and partial traction that braids A-story and B-story pressure inside weaving_interaction.`
                : `- Verify ${label} escalates beyond prior sequences with genuine cross-thread friction and independent ally agendas rather than repetitive filler.`;
        }
    }
}

function buildSeamDirective(
    form: StoryForm,
    batch: SequenceBatch | null | undefined,
    meta: BatchMissionMeta,
    isGenerator: boolean
): string {
    const from = batch?.from ?? 1;
    if (from <= 1) return '';
    const prevSeqNum = from - 1;
    const isActOpening = Boolean(
        meta.activeAct &&
            meta.activeAct.sequences.length > 0 &&
            meta.activeAct.sequences[0].number === from
    );
    const prevActClause =
        isActOpening && meta.activeAct && meta.activeAct.number > 1
            ? ` (closing Act ${meta.activeAct.number - 1}'s Point of No Return)`
            : '';
    void form;
    return isGenerator
        ? `Open Sequence ${from}'s starting_state in exact spatial, temporal, and causal continuity with Sequence ${prevSeqNum}'s ending_hook in sequences_already_planned${prevActClause}.`
        : `Verify Sequence ${from}'s starting_state picks up spatially, temporally, and causally from Sequence ${prevSeqNum}'s ending_hook in sequences_already_planned${prevActClause} without resetting location, cast state, or prior turns.`;
}

/** Builds the focused `<batch_mission>` block placed strictly after `CACHE_POINT` for Generator & Surgical Editor. */
export function buildSequenceBatchMission(
    form: StoryForm,
    batch: SequenceBatch | null | undefined,
    story?: PipelineStory | null
): string {
    const meta = resolveBatchMeta(form, batch, story);
    const from = batch?.from ?? 1;
    const to = batch?.to ?? formSequenceCount(form);
    const priorities = meta.batchSeqs.map((seq) =>
        sequenceFocusLine(seq, form, meta.isPlainForm, true)
    );

    if (meta.isSubAct && !meta.isFinalSubAct && meta.activeAct) {
        const remainingRange =
            meta.nextSeqInAct && meta.actLastSeq && meta.nextSeqInAct.number < meta.actLastSeq
                ? `Sequences ${meta.nextSeqInAct.number}–${meta.actLastSeq}`
                : meta.actLastSeq
                  ? `Sequence ${meta.actLastSeq}`
                  : `the remaining part of Act ${meta.activeAct.number}`;
        priorities.push(
            `- Sub-Act Boundary (Part ${batch!.subActIndex} of ${batch!.subActCount}): Deliver this stretch's share of Act ${meta.activeAct.number}'s knots, plants, and relationship movement. Reserve Act ${meta.activeAct.number}'s closing Point of No Return strictly for ${remainingRange}.`
        );
    } else if (meta.isSubAct && meta.isFinalSubAct && meta.activeAct) {
        priorities.push(
            `- Final Sub-Act Completion (Part ${batch!.subActIndex} of ${batch!.subActCount}): Check sequences_already_planned and fulfill every remaining Act ${meta.activeAct.number} knot, setup/payoff, and relationship shift not yet landed; land Sequence ${to}'s ending_hook squarely on Act ${meta.activeAct.number}'s Point of No Return.`
        );
    } else if (meta.landsActPnr && meta.activeAct && !meta.isWholeForm) {
        priorities.push(
            `- Act ${meta.activeAct.number} Closing Anchor: Fulfill Act ${meta.activeAct.number}'s knots, setups/payoffs, and target relationship shifts across Sequences ${from}–${to}, landing Sequence ${to}'s ending_hook squarely on Act ${meta.activeAct.number}'s Point of No Return.`
        );
    }

    if (meta.hasCompletedActs) {
        priorities.push(
            `- Earlier-Act Continuity: Check focus="completed" acts for earlier Plant items and honor their established consequences and thread positions.`
        );
    }
    if (meta.hasHorizonActs) {
        priorities.push(
            `- Horizon Seeding: Check focus="horizon" acts for upcoming Payoff targets and plant natural, innocent surface setups now while holding upcoming act turns strictly for later.`
        );
    }

    const seamLine = buildSeamDirective(form, batch, meta, true);
    const focus = describeBatchDramaticFocus(meta, form);

    return `<batch_mission scope="${escapeXml(meta.scopeLabel)}"${meta.partAttr}${meta.actAttr}>
  <dramatic_focus>${escapeXml(focus)}</dramatic_focus>${seamLine ? `\n  <seam_handoff>${escapeXml(seamLine)}</seam_handoff>` : ''}
  <phase_priorities>
${priorities.map((line) => `    ${line}`).join('\n')}
  </phase_priorities>
</batch_mission>`;
}

/** Builds the matching `<review_mission>` block placed strictly after `CACHE_POINT` for Sequence Review. */
export function buildSequenceReviewMission(
    form: StoryForm,
    batch: SequenceBatch | null | undefined,
    story?: PipelineStory | null
): string {
    const meta = resolveBatchMeta(form, batch, story);
    const from = batch?.from ?? 1;
    const to = batch?.to ?? formSequenceCount(form);
    const checks = meta.batchSeqs.map((seq) =>
        sequenceFocusLine(seq, form, meta.isPlainForm, false)
    );

    let subActGuard = '';
    if (meta.isSubAct && !meta.isFinalSubAct && meta.activeAct) {
        const remainingRange =
            meta.nextSeqInAct && meta.actLastSeq && meta.nextSeqInAct.number < meta.actLastSeq
                ? `Sequences ${meta.nextSeqInAct.number}–${meta.actLastSeq}`
                : meta.actLastSeq
                  ? `Sequence ${meta.actLastSeq}`
                  : `the final part of Act ${meta.activeAct.number}`;
        subActGuard = `Part ${batch!.subActIndex} of ${batch!.subActCount} for Act ${meta.activeAct.number}. Audit proportional progression across ${from === to ? `Sequence ${from}` : `Sequences ${from}–${to}`} ONLY; reserve Act ${meta.activeAct.number}'s closing Point of No Return and remaining unplaced knots/shifts for ${remainingRange} without failing this batch for leaving them unspent.`;
    } else if (meta.isSubAct && meta.isFinalSubAct && meta.activeAct) {
        subActGuard = `Final part (${batch!.subActIndex} of ${batch!.subActCount}) for Act ${meta.activeAct.number}. Verify that earlier Act ${meta.activeAct.number} sequences in sequences_already_planned combined with this batch fulfill every Act ${meta.activeAct.number} knot, setup/payoff, and relationship shift, and that Sequence ${to}'s ending_hook lands on Act ${meta.activeAct.number}'s Point of No Return.`;
    } else if (meta.landsActPnr && meta.activeAct && !meta.isWholeForm) {
        subActGuard = `Complete Act ${meta.activeAct.number}. Verify every Act ${meta.activeAct.number} knot, setup/payoff, and relationship shift is placed across ${from === to ? `Sequence ${from}` : `Sequences ${from}–${to}`} and Sequence ${to}'s ending_hook lands on Act ${meta.activeAct.number}'s Point of No Return.`;
    }

    if (meta.hasHorizonActs) {
        checks.push(
            '- Verify zero premature staging of upcoming focus="horizon" act events or payoffs.'
        );
    }

    const seamLine = buildSeamDirective(form, batch, meta, false);

    return `<review_mission scope="${escapeXml(meta.scopeLabel)}"${meta.partAttr}${meta.actAttr}>${subActGuard ? `\n  <sub_act_review_guard>${escapeXml(subActGuard)}</sub_act_review_guard>` : ''}${seamLine ? `\n  <seam_check>${escapeXml(seamLine)}</seam_check>` : ''}
  <phase_checks>
${checks.map((line) => `    ${line}`).join('\n')}
  </phase_checks>
</review_mission>`;
}
