/**
 * @module domain/story/sequencePromptSections
 * Section formatters for Sequence Agent context: blind-until-reveal secret briefings,
 * scrubbed act summaries, cross-batch planned sequences, locked sequence anchors, and cast masks.
 */

import { scrubSecretFromText, type ScrubbableSecret } from '@/domain/continuity/secretScrub';
import { fairPlayLedgerForVaultSecret, isHiddenThisBook } from '@/domain/series';
import type {
    ActKnot,
    ActRelationshipShift,
    ActSetupPayoffItem,
    ActThreadPosition,
    CastMember,
    Sequence,
    Story,
    StoryForm
} from '@/types';
import { escapeXml } from '@/utils';
import { formSequenceCount, type SequenceBatch } from './form';
import { actSequenceRange } from './formPrompt';

const str = (val: unknown): string =>
    typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();

export function getRevealSeq(sec: Record<string, unknown>, form: StoryForm): number {
    const anchor = sec.reveal_anchor as Record<string, unknown> | undefined;
    const raw = Number(anchor?.sequence_number || sec.reveal_target_sequence || 0);
    const total = formSequenceCount(form);
    if (Number.isFinite(raw) && raw >= 1) return Math.min(total, Math.trunc(raw));
    return Math.max(1, total - 1);
}

export function activeBookSecrets(
    story: Partial<Story> & Record<string, unknown>
): Array<Record<string, unknown>> {
    const vault = Array.isArray(story.secret_vault)
        ? (story.secret_vault as Array<Record<string, unknown>>)
        : [];
    return vault.filter(
        (sec) =>
            sec &&
            str(sec.status).toLowerCase() !== 'revealed' &&
            !isHiddenThisBook(sec as Parameters<typeof isHiddenThisBook>[0], story as Partial<Story>)
    );
}

/** Scrubs telling sentences of unrevealed secrets cleanly without bracketed pink-elephant markers. */
export function scrubSecretCleanly(
    text: string,
    secrets: ReadonlyArray<ScrubbableSecret>,
    ignoreWords: readonly string[] = []
): string {
    let out = String(text || '');
    for (const sec of secrets) {
        out = scrubSecretFromText(out, sec, {
            placeholder: '',
            titlePlaceholder: '',
            ignoreWords
        });
    }
    return out
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\s+([,.;:!?])/g, '$1')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Renders `<secret_briefing>` for the active batch:
 * - Pre-reveal batches see ONLY cover reality, who is in the dark, and seeds due in that batch.
 * - The reveal batch sees `<hidden_truth>`, who learns it, and every seed already planted earlier.
 */
export function formatSecretBriefingForSequenceBatch(
    story: Partial<Story> & Record<string, unknown>,
    form: StoryForm,
    batch: SequenceBatch,
    plannedBefore: ReadonlyArray<Partial<Sequence> & Record<string, unknown>> = []
): string {
    const secrets = activeBookSecrets(story);
    if (secrets.length === 0) return '';

    const coverBlocks: string[] = [];
    const revealBlocks: string[] = [];

    for (const sec of secrets) {
        const secId = str(sec.id || sec.title);
        const revealSeq = getRevealSeq(sec, form);
        const coverObj = (sec.cover_story as Record<string, unknown> | undefined) || {};
        const publicCover = str(
            sec.public_cover_story ||
                coverObj.public_belief ||
                coverObj.public_story ||
                (typeof sec.cover_story === 'string' ? sec.cover_story : '')
        );
        const rawConcealedFrom = sec.concealed_from_characters ?? sec.concealed_from;
        const concealedFrom = Array.isArray(rawConcealedFrom)
            ? rawConcealedFrom.map(str).filter(Boolean).join(', ')
            : str(rawConcealedFrom);
        const rawKnownBy = sec.known_by_characters ?? sec.known_by;
        const knownBy = Array.isArray(rawKnownBy)
            ? rawKnownBy.map(str).filter(Boolean).join(', ')
            : str(rawKnownBy);
        const clues = Array.isArray(sec.clue_schedule)
            ? (sec.clue_schedule as Array<Record<string, unknown>>)
            : [];

        if (batch.to < revealSeq) {
            const dueSeeds = clues
                .filter((cl) => {
                    const sn = Number(cl.sequence_number || cl.sequence || 0);
                    return sn >= batch.from && sn <= batch.to && Boolean(str(cl.behavioral_directive));
                })
                .map((cl) => {
                    const sn = Number(cl.sequence_number || cl.sequence || batch.from);
                    const obs = str(cl.behavioral_directive);
                    const benign = str(cl.benign_reason);
                    return `      <seed_to_plant sequence="${sn}">
        <observable_moment>${escapeXml(obs)}</observable_moment>${benign ? `\n        <ordinary_explanation>${escapeXml(benign)}</ordinary_explanation>` : ''}
      </seed_to_plant>`;
                })
                .join('\n');

            coverBlocks.push(`  <cover_story id="${escapeXml(secId)}">
    <cover_reality>${escapeXml(publicCover || 'Characters operate under everyday surface assumptions.')}</cover_reality>${concealedFrom ? `\n    <who_believes_this>${escapeXml(concealedFrom)}</who_believes_this>` : ''}${dueSeeds ? `\n    <seeds_due_in_this_batch>\n${dueSeeds}\n    </seeds_due_in_this_batch>` : ''}
  </cover_story>`);
        } else if (batch.from <= revealSeq && revealSeq <= batch.to) {
            const plantedFromPrev = plannedBefore
                .flatMap((prev) => {
                    const items = Array.isArray(prev.setups_and_payoffs)
                        ? (prev.setups_and_payoffs as ActSetupPayoffItem[])
                        : [];
                    return items
                        .filter(
                            (sp) =>
                                sp &&
                                sp.kind === 'plant' &&
                                (!sp.target_id ||
                                    sp.target_id.toLowerCase() === secId.toLowerCase() ||
                                    sp.target_id.toLowerCase() === str(sec.title).toLowerCase())
                        )
                        .map(
                            (sp) =>
                                `      <planted_seed sequence="${prev.number ?? '?'}">${escapeXml(sp.detail)}${sp.benign_cover ? ` (Cover believed: ${escapeXml(sp.benign_cover)})` : ''}</planted_seed>`
                        );
                })
                .join('\n');

            const scheduledPriorClues = clues
                .filter((cl) => Number(cl.sequence_number || cl.sequence || 0) < revealSeq && str(cl.behavioral_directive))
                .map(
                    (cl) =>
                        `      <scheduled_clue sequence="${cl.sequence_number || cl.sequence || '?'}">${escapeXml(str(cl.behavioral_directive))}</scheduled_clue>`
                )
                .join('\n');

            const priorBookLedger = fairPlayLedgerForVaultSecret(
                story as Partial<Story>,
                sec as Parameters<typeof fairPlayLedgerForVaultSecret>[1]
            );
            const priorBookClues = priorBookLedger
                ? `      <prior_book_clues>${escapeXml(priorBookLedger)}</prior_book_clues>`
                : '';

            const plantedSeedsBody = [priorBookClues, plantedFromPrev, scheduledPriorClues]
                .filter(Boolean)
                .join('\n');

            revealBlocks.push(`  <scheduled_reveal id="${escapeXml(secId)}" reveal_in_sequence="${revealSeq}">
    <title>${escapeXml(str(sec.title))}</title>
    <hidden_truth>${escapeXml(str(sec.truth))}</hidden_truth>${publicCover ? `\n    <cover_story_overturned>${escapeXml(publicCover)}</cover_story_overturned>` : ''}${knownBy ? `\n    <who_knew>${escapeXml(knownBy)}</who_knew>` : ''}${concealedFrom ? `\n    <who_learns>${escapeXml(concealedFrom)}</who_learns>` : ''}${str(sec.climax_impact) ? `\n    <climax_impact>${escapeXml(str(sec.climax_impact))}</climax_impact>` : ''}${plantedSeedsBody ? `\n    <seeds_already_planted>\n${plantedSeedsBody}\n    </seeds_already_planted>` : ''}
  </scheduled_reveal>`);
        }
    }

    if (coverBlocks.length === 0 && revealBlocks.length === 0) return '';
    return `<secret_briefing>
${coverBlocks.length > 0 ? `<active_cover_realities>\n${coverBlocks.join('\n')}\n</active_cover_realities>\n` : ''}${revealBlocks.length > 0 ? `<reveals_due_now>\n${revealBlocks.join('\n')}\n</reveals_due_now>` : ''}
</secret_briefing>`;
}

export type ActFocusRole = 'active' | 'completed' | 'horizon';

export interface FormatActOptions {
    focus?: ActFocusRole;
    batch?: SequenceBatch | null;
}

function summarizeMandateGist(mandate: string, maxChars = 240): string {
    const clean = mandate.replace(/\s+/g, ' ').trim();
    if (!clean || clean.length <= maxChars) return clean;
    const cut = clean.slice(0, maxChars);
    const sentenceEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (sentenceEnd >= 80) return cut.slice(0, sentenceEnd + 1).trim();
    const space = cut.lastIndexOf(' ');
    return `${(space > 80 ? cut.slice(0, space) : cut).trim()}…`;
}

/**
 * Formats one Act cleanly for the Sequence Agent, scrubbing future-batch secrets and
 * focusing detail by batch role (`active` full, `completed` handoff+plants, `horizon` payoffs+PNR).
 */
export function formatActForSequencePlanner(
    act: Record<string, unknown>,
    form: StoryForm,
    futureSecrets: ReadonlyArray<ScrubbableSecret> = [],
    castNames: readonly string[] = [],
    options: FormatActOptions = {}
): string {
    const scrub = (s: string) =>
        futureSecrets.length > 0 ? scrubSecretCleanly(s, futureSecrets, castNames) : s;
    const num = Number(act.number || 1);
    const formAct = form.acts.find((a) => a.number === num);
    const seqRange = formAct ? actSequenceRange(formAct) : `Act ${num}`;
    const title = scrub(str(act.title || `Act ${num}`));
    const focus = options.focus;
    const focusAttr = focus ? ` focus="${focus}"` : '';
    const lines: string[] = [
        `<act number="${num}" sequences="${seqRange}" title="${escapeXml(title)}"${focusAttr}>`
    ];

    const handoff = act.act_end_handoff as
        | { point_of_no_return?: string; thread_positions?: ActThreadPosition[] }
        | undefined;
    const setups = Array.isArray(act.setups_and_payoffs)
        ? (act.setups_and_payoffs as ActSetupPayoffItem[])
        : [];

    if (focus === 'completed') {
        const plantLines = setups
            .filter((sp) => sp && sp.kind !== 'payoff')
            .map((sp) => {
                const target = str(sp.target_id) ? ` (${str(sp.target_id)})` : '';
                const detail = scrub(str(sp.detail));
                return detail ? `  - Plant${target}: ${detail}` : '';
            })
            .filter(Boolean);
        if (plantLines.length > 0) lines.push(`  Earlier Plants:\n${plantLines.join('\n')}`);
        if (handoff) {
            const pnr = scrub(str(handoff.point_of_no_return));
            const tPos = Array.isArray(handoff.thread_positions) ? handoff.thread_positions : [];
            const posText = tPos
                .map((tp) => `${str(tp.thread_id)}: ${scrub(str(tp.state))}`)
                .filter(Boolean)
                .join(' | ');
            if (pnr || posText) {
                lines.push(
                    `  End-of-Act Handoff:${pnr ? `\n  - Point of No Return: ${pnr}` : ''}${posText ? `\n  - Thread Positions: ${posText}` : ''}`
                );
            }
        }
        lines.push('</act>');
        return lines.join('\n');
    }

    if (focus === 'horizon') {
        const gist = summarizeMandateGist(scrub(str(act.act_mandate || act.description)));
        if (gist) lines.push(`  Upcoming Arc Gist: ${gist}`);
        const payoffLines = setups
            .filter((sp) => sp && sp.kind === 'payoff')
            .map((sp) => {
                const target = str(sp.target_id) ? ` (${str(sp.target_id)})` : '';
                const detail = scrub(str(sp.detail));
                return detail ? `  - Future Payoff${target}: ${detail}` : '';
            })
            .filter(Boolean);
        if (payoffLines.length > 0) lines.push(`  Upcoming Payoffs to Seed Early:\n${payoffLines.join('\n')}`);
        if (handoff) {
            const pnr = scrub(str(handoff.point_of_no_return));
            if (pnr) lines.push(`  Future Point of No Return: ${pnr}`);
        }
        lines.push('  Horizon Guard: Upcoming act — plant subtle setups now while holding these events strictly for later.');
        lines.push('</act>');
        return lines.join('\n');
    }

    const batch = options.batch;
    if (batch && batch.subActCount && batch.subActCount > 1 && batch.subActIndex) {
        const isFinalPart = batch.subActIndex === batch.subActCount;
        const partRange =
            batch.from === batch.to ? `Sequence ${batch.from}` : `Sequences ${batch.from}–${batch.to}`;
        lines.push(
            isFinalPart
                ? `  Sub-Act Scope: Final part (Part ${batch.subActIndex} of ${batch.subActCount}) — ${partRange} of ${seqRange}. Fulfill every remaining Act ${num} knot, setup/payoff, and relationship shift not yet landed in earlier parts, and land Sequence ${batch.to}'s ending_hook squarely on Act ${num}'s Point of No Return.`
                : `  Sub-Act Scope: Part ${batch.subActIndex} of ${batch.subActCount} — ${partRange} of ${seqRange}. Build this stretch's share of Act ${num}'s knots, plants, and relationship movement (landing the Midpoint if assigned here); reserve Act ${num}'s closing Point of No Return for the final part of Act ${num}.`
        );
    }

    const mandate = scrub(str(act.act_mandate || act.description));
    if (mandate) lines.push(`  Mandate:\n  ${mandate}`);

    const opposition = scrub(str(act.opposition_and_counterpressure));
    if (opposition) lines.push(`  Opposition & Counter-Pressure: ${opposition}`);

    const worldDev = scrub(str(act.world_building_developments));
    if (worldDev) lines.push(`  World Developments: ${worldDev}`);

    const knots = Array.isArray(act.knots) ? (act.knots as ActKnot[]) : [];
    if (knots.length > 0) {
        const knotLines = knots
            .map((k) => {
                const tag = str(k.threads_involved) ? `[${str(k.threads_involved)}] ` : '';
                const col = scrub(str(k.collision || k.description));
                const cost = scrub(str(k.irreversible_cost || k.interaction));
                return col ? `  - ${tag}${col}${cost ? ` -> Cost: ${cost}` : ''}` : '';
            })
            .filter(Boolean);
        if (knotLines.length > 0) lines.push(`  Thread Knots:\n${knotLines.join('\n')}`);
    }

    if (setups.length > 0) {
        const setupLines = setups
            .map((sp) => {
                const kind = sp.kind === 'payoff' ? 'Payoff' : 'Plant';
                const target = str(sp.target_id) ? ` (${str(sp.target_id)})` : '';
                const detail = scrub(str(sp.detail));
                const twist = str(sp.expectation_vs_reality)
                    ? ` [Expectation vs Reality: ${scrub(str(sp.expectation_vs_reality))}]`
                    : '';
                return detail ? `  - ${kind}${target}: ${detail}${twist}` : '';
            })
            .filter(Boolean);
        if (setupLines.length > 0) lines.push(`  Setups & Payoffs:\n${setupLines.join('\n')}`);
    }

    const relShifts = Array.isArray(act.relationship_shifts)
        ? (act.relationship_shifts as ActRelationshipShift[])
        : [];
    if (relShifts.length > 0) {
        const shiftLines = relShifts
            .map((rs) => {
                const dyn = scrub(str(rs.target_dynamic));
                const cat = str(rs.catalyst) ? ` (Catalyst: ${scrub(str(rs.catalyst))})` : '';
                return dyn ? `  - ${str(rs.from)} -> ${str(rs.to)}: ${dyn}${cat}` : '';
            })
            .filter(Boolean);
        if (shiftLines.length > 0) {
            lines.push(`  Target Relationship Shifts (by end of Act ${num}):\n${shiftLines.join('\n')}`);
        }
    }

    if (handoff) {
        const pnr = scrub(str(handoff.point_of_no_return));
        const tPos = Array.isArray(handoff.thread_positions) ? handoff.thread_positions : [];
        const posText = tPos
            .map((tp) => `${str(tp.thread_id)}: ${scrub(str(tp.state))}`)
            .filter(Boolean)
            .join(' | ');
        if (pnr || posText) {
            lines.push(
                `  End-of-Act Handoff:${pnr ? `\n  - Point of No Return: ${pnr}` : ''}${posText ? `\n  - Thread Positions: ${posText}` : ''}`
            );
        }
    }

    lines.push('</act>');
    return lines.join('\n');
}

/** Enriched cross-batch summary of sequences already planned in earlier batches. */
export function formatPlannedSequencesXml(
    sequences: ReadonlyArray<Partial<Sequence> & Record<string, unknown>>
): string {
    if (!sequences || sequences.length === 0) return '';
    const lastIdx = sequences.length - 1;
    const body = sequences
        .map((seq, idx) => {
            const line = (tag: string, value: unknown) =>
                value ? `\n    <${tag}>${escapeXml(String(value))}</${tag}>` : '';
            const locs = Array.isArray(seq.canonical_locations)
                ? seq.canonical_locations.filter(Boolean).join(', ')
                : '';
            const threads = Array.isArray(seq.threads_advanced)
                ? seq.threads_advanced.filter(Boolean).join(', ')
                : '';
            const castFocus =
                idx === lastIdx && Array.isArray(seq.characters_in_focus)
                    ? seq.characters_in_focus.filter(Boolean).join(', ')
                    : '';
            const setups = Array.isArray(seq.setups_and_payoffs)
                ? (seq.setups_and_payoffs as ActSetupPayoffItem[])
                      .map(
                          (sp) =>
                              `${sp.kind === 'payoff' ? 'Payoff' : 'Plant'}${sp.target_id ? ` (${sp.target_id})` : ''}: ${sp.detail}`
                      )
                      .join('; ')
                : '';
            const shifts = Array.isArray(seq.relationship_shifts)
                ? (seq.relationship_shifts as ActRelationshipShift[])
                      .map((rs) => `${rs.from} -> ${rs.to}: ${rs.target_dynamic}`)
                      .join('; ')
                : '';
            const isPrevSeam = idx === lastIdx;
            return `  <sequence number="${seq.number}" act="${seq.parent_act}">${line('title', seq.title)}${isPrevSeam ? line('starting_state', seq.starting_state) : ''}${line('dramatic_question', seq.dramatic_question)}${line('sequence_objective', seq.sequence_objective)}${line('canonical_locations', locs)}${line('characters_in_focus', castFocus)}${line('threads_advanced', threads)}${line('opposition_move', seq.opposition_move)}${line('setups_and_payoffs', setups)}${line('relationship_shifts', shifts)}${line('sequence_climax', seq.sequence_climax)}${line('ending_hook', seq.ending_hook)}${line('next_sequence_boundary_guard', seq.next_sequence_boundary_guard)}
  </sequence>`;
        })
        .join('\n');
    return `<sequences_already_planned>\n${body}\n</sequences_already_planned>`;
}

/** Locked sequences with an explicit `<lock_policy>` tag (never hidden in an XML comment). */
export function formatLockedSequencesXml(
    sequences: ReadonlyArray<Partial<Sequence> & Record<string, unknown>>
): string {
    if (!sequences || sequences.length === 0) return '';
    const body = sequences
        .map((seq) => {
            const line = (tag: string, value: unknown) =>
                value ? `\n    <${tag}>${escapeXml(String(value))}</${tag}>` : '';
            return `  <sequence number="${seq.number}" act="${seq.parent_act}">${line('title', seq.title)}${line('dramatic_question', seq.dramatic_question)}${line('starting_state', seq.starting_state)}${line('description', seq.description)}${line('sequence_objective', seq.sequence_objective)}${line('sequence_climax', seq.sequence_climax)}${line('ending_hook', seq.ending_hook)}
  </sequence>`;
        })
        .join('\n');
    return `<sequences_locked_by_author>
  <lock_policy>The author locked these sequences. Keep their plan unchanged; build surrounding sequences so they lead smoothly into and out of these anchors. For a locked sequence return its &lt;number&gt;, &lt;parent_act&gt;, and &lt;title&gt; only.</lock_policy>
${body}
</sequences_locked_by_author>`;
}

export function applyBatchCharacterMasks(
    cast: ReadonlyArray<CastMember & Record<string, unknown>>,
    futureSecrets: ReadonlyArray<Record<string, unknown>>
): Array<CastMember & Record<string, unknown>> {
    if (futureSecrets.length === 0) return [...cast];
    return cast.map((ch) => {
        const cloned = { ...ch };
        for (const sec of futureSecrets) {
            const cover = (sec.cover_story as Record<string, unknown> | undefined) || {};
            const masks = (cover.character_masks as Record<string, Record<string, string>> | undefined) || {};
            const mask =
                (ch.name ? masks[ch.name] : undefined) ||
                (ch.id ? masks[ch.id] : undefined) ||
                (ch.name
                    ? Object.entries(masks).find(
                          ([k]) => k.toLowerCase() === ch.name.toLowerCase()
                      )?.[1]
                    : undefined);
            if (mask && (mask.apparent_flaw || mask.trait_mask)) {
                cloned.core_flaw = mask.apparent_flaw || mask.trait_mask;
            }
        }
        return cloned;
    });
}
