/**
 * @module domain/validation/sequenceStructuralValidator
 * Structural output validator for the Sequence Agent tier.
 */

import type { CastMember, Story } from '@/types';
import {
    formActCount,
    formActForSequence,
    formOf,
    formSequenceCount,
    sequenceBatchOf
} from '@/domain/story';
import { textTellsSecret } from '@/domain/continuity/secretScrub';
import { isHiddenThisBook } from '@/domain/series';

export interface SequenceValidationInput {
    parsedData: unknown;
    dataObj: Record<string, unknown>;
    context: Record<string, unknown> & { cast?: CastMember[]; story?: Partial<Story> };
    errors: string[];
}

/** Validates Sequence Agent output against form topology, rich fields, and secret-keeping rules. */
export function validateSequenceStructuralOutput({
    parsedData,
    dataObj,
    context,
    errors
}: SequenceValidationInput): void {
    const seqs = (
        Array.isArray(dataObj.sequences)
            ? dataObj.sequences
            : Array.isArray(parsedData)
              ? parsedData
              : []
    ) as Array<Record<string, unknown>>;
    const storyObj = (context.story || context) as Partial<Story> & Record<string, unknown>;
    const form = formOf(storyObj);
    const totalSeqs = formSequenceCount(form);
    const batch = sequenceBatchOf(storyObj);
    const from = batch?.from ?? 1;
    const to = batch?.to ?? totalSeqs;
    const seqsWanted = to - from + 1;
    if (!Array.isArray(seqs) || seqs.length !== seqsWanted) {
        const scope = batch
            ? `for Sequences ${batch.from} to ${batch.to}`
            : `across ${formActCount(form)} acts`;
        errors.push(
            `Sequence Agent: Exactly ${seqsWanted} sequences required ${scope} (got ${seqs.length || 0})`
        );
    }

    const lockedSet = new Set<number>(
        Array.isArray(context.locked_sequence_numbers)
            ? (context.locked_sequence_numbers as unknown[]).map((n) => Number(n))
            : []
    );
    const enforceRich = Boolean(context.enforceRichSequenceSchema);
    const activeThreads = Array.isArray(context.threads)
        ? (context.threads as Array<Record<string, unknown>>)
        : [];
    const vault = Array.isArray(context.secret_vault)
        ? (context.secret_vault as Array<Record<string, unknown>>)
        : [];
    const castNames = (context.cast || [])
        .map((c) => c.name)
        .filter((n): n is string => Boolean(n));

    for (const seq of seqs) {
        const seqNum = Number(seq.number);
        if (!Number.isInteger(seqNum) || seqNum < from || seqNum > to) {
            errors.push(
                `Sequence Agent: Unexpected sequence number "${String(seq.number)}" (expected ${from}..${to})`
            );
            continue;
        }
        const expectedAct = formActForSequence(form, seqNum);
        if (Number(seq.parent_act) !== expectedAct) {
            errors.push(
                `Sequence Agent: Sequence ${seqNum} has parent_act ${String(seq.parent_act)} (expected Act ${expectedAct} from <story_form>)`
            );
        }

        if (lockedSet.has(seqNum)) continue;

        if (enforceRich) {
            const desc = String(seq.description || '').trim();
            const isPlaceholder =
                desc.startsWith(`Narrative developments for Sequence ${seqNum}`) ||
                desc.includes('Moments before the sequence closes, the central tension reaches');
            if (desc.length < 60 || isPlaceholder) {
                errors.push(
                    `Sequence Agent: Sequence ${seqNum} description is missing or too thin (${desc.length} chars, min 60 required)`
                );
            }
            if (
                !String(seq.dramatic_question || '').trim() ||
                String(seq.dramatic_question).includes('navigate the challenges of Sequence')
            ) {
                errors.push(
                    `Sequence Agent: Sequence ${seqNum} is missing a specific <dramatic_question>`
                );
            }
            if (!String(seq.starting_state || '').trim()) {
                errors.push(`Sequence Agent: Sequence ${seqNum} is missing <starting_state>`);
            }
            if (!String(seq.sequence_climax || '').trim()) {
                errors.push(`Sequence Agent: Sequence ${seqNum} is missing <sequence_climax>`);
            }
            if (!String(seq.ending_hook || '').trim()) {
                errors.push(`Sequence Agent: Sequence ${seqNum} is missing <ending_hook>`);
            }
            if (seqNum < totalSeqs && !String(seq.next_sequence_boundary_guard || '').trim()) {
                errors.push(
                    `Sequence Agent: Sequence ${seqNum} is missing <next_sequence_boundary_guard>`
                );
            }
            if (activeThreads.length > 0) {
                const storylines = Array.isArray(seq.thread_storylines)
                    ? (seq.thread_storylines as Array<Record<string, unknown>>)
                    : [];
                const validStorylines = storylines.filter(
                    (ts) =>
                        String(ts?.thread_id || '').trim() &&
                        String(ts?.storyline_advancement || '').trim()
                );
                if (validStorylines.length === 0) {
                    errors.push(
                        `Sequence Agent: Sequence ${seqNum} must include at least 1 <thread_storyline> in <thread_storylines>`
                    );
                }
            }
            const locs = Array.isArray(seq.canonical_locations) ? seq.canonical_locations : [];
            if (locs.length === 0) {
                errors.push(`Sequence Agent: Sequence ${seqNum} is missing <canonical_locations>`);
            }
            if (!String(seq.opposition_move || '').trim()) {
                errors.push(`Sequence Agent: Sequence ${seqNum} is missing <opposition_move>`);
            }
        }

        if (vault.length > 0) {
            const seqText = JSON.stringify(seq);
            for (const sec of vault) {
                if (!sec || String(sec.status || '').toLowerCase() === 'revealed') continue;
                const truth = String(sec.truth || '').trim();
                if (truth.length <= 5) continue;
                const held = isHiddenThisBook(
                    sec as Parameters<typeof isHiddenThisBook>[0],
                    storyObj
                );
                const revealSeq = Math.min(
                    totalSeqs,
                    Math.max(
                        1,
                        Number(
                            (sec.reveal_anchor as Record<string, unknown> | undefined)
                                ?.sequence_number ||
                                sec.reveal_target_sequence ||
                                Math.max(1, totalSeqs - 1)
                        )
                    )
                );
                if ((held || seqNum < revealSeq) && textTellsSecret(seqText, truth, castNames)) {
                    errors.push(
                        `Sequence Agent: Sequence ${seqNum} prematurely discloses unrevealed secret "${String(sec.title || sec.id || 'Secret')}"${held ? ' (held for a later book)' : ` (scheduled for Sequence ${revealSeq})`}. Plant only innocent surface moments with benign cover explanations before its reveal sequence.`
                    );
                }
            }
        }
    }
}
