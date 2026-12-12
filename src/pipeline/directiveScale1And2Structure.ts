/**
 * @module pipeline/directiveScale1And2Structure
 * Directive Scale 1 & 2 structural handlers: MODIFY_ACT, PERSIST_FUTURE_MANDATE,
 * MODIFY_SEQUENCE, ADD_SEQUENCE, and DELETE_SEQUENCE.
 */

import {
    actForSequence,
    appendPersistedMandate,
    formOf,
    reindexStoryForSequenceDelete,
    reindexStoryForSequenceInsert
} from '@/domain/story';
import type { Story } from '@/types';
import { asArray, asString, type PipelineStory } from './context';
import type {
    DirectiveActionHandlerResult,
    DirectiveActionParams
} from './directiveExecutorTypes';

export async function runScale1And2StructureAction(
    params: DirectiveActionParams
): Promise<DirectiveActionHandlerResult> {
    const {
        ctx,
        action,
        actionNum,
        totalActions,
        actIdx,
        seqIdx,
        details,
        logMessage,
        rekeyResultScenes
    } = params;
    let story: PipelineStory = params.currentStory;
    let resultMessage = '';

    if (action.action_type === 'MODIFY_ACT') {
        const actsList = [...asArray<Record<string, unknown>>(story.acts)];
        if (actsList[actIdx]) {
            const act = { ...actsList[actIdx] };
            if (details.title) act.title = details.title;
            if (details.act_mandate !== undefined) {
                act.act_mandate = details.act_mandate;
                act.description = details.act_mandate;
            }
            if (details.core_tension !== undefined) {
                act.core_tension = details.core_tension;
            }
            if (details.thematic_reversal !== undefined) {
                act.thematic_reversal = details.thematic_reversal;
            }
            if (details.world_building_developments !== undefined) {
                act.world_building_developments = details.world_building_developments;
            }
            if (details.opposition_and_counterpressure !== undefined) {
                act.opposition_and_counterpressure = details.opposition_and_counterpressure;
            }
            if (details.point_of_no_return !== undefined) {
                const prevHandoff = (act.act_end_handoff as Record<string, unknown> | undefined) || {};
                act.act_end_handoff = {
                    thread_positions: Array.isArray(prevHandoff.thread_positions)
                        ? prevHandoff.thread_positions
                        : [],
                    ...prevHandoff,
                    point_of_no_return: details.point_of_no_return
                };
            }

            actsList[actIdx] = act;
            story = { ...story, acts: actsList };
            ctx.setStory(story);
            logMessage(
                `[Action ${actionNum}/${totalActions}] Success: Surgically modified Act ${asString(act.number) || actIdx + 1} mandate.`,
                'success'
            );
        } else {
            throw new Error(`Act at index ${actIdx} not found.`);
        }
    }

    // SCALE 2: SEQUENCE LEVEL & PERSISTED FUTURE MANDATE OPERATIONS
    else if (action.action_type === 'PERSIST_FUTURE_MANDATE') {
        const mandateText = asString(
            details.mandate_text ||
                details.instructions ||
                details.description ||
                action.description
        ).trim();
        if (!mandateText) {
            throw new Error('PERSIST_FUTURE_MANDATE requires mandate_text.');
        }
        const label = asString(details.mandate_label).trim();
        const scopePref = asString(details.target_scope || 'auto').trim().toLowerCase();
        const seqList = [...asArray<Record<string, unknown>>(story.sequences)];
        const actsList = [...asArray<Record<string, unknown>>(story.acts)];

        if ((scopePref === 'sequence' || scopePref === 'auto') && seqList[seqIdx]) {
            const seq = { ...seqList[seqIdx] };
            const updatedDesc = appendPersistedMandate(
                asString(seq.description || seq.summary),
                mandateText,
                label
            );
            seq.description = updatedDesc;
            seq.summary = updatedDesc;
            seqList[seqIdx] = seq;
            story = { ...story, sequences: seqList };
            resultMessage = `Persisted future mandate onto Sequence ${asString(seq.number) || seqIdx + 1} (${asString(seq.title) || 'Sequence'}).`;
        } else if ((scopePref === 'act' || scopePref === 'auto') && actsList[actIdx]) {
            const act = { ...actsList[actIdx] };
            const updatedMandate = appendPersistedMandate(
                asString(act.act_mandate || act.description),
                mandateText,
                label
            );
            act.act_mandate = updatedMandate;
            act.description = updatedMandate;
            actsList[actIdx] = act;
            story = { ...story, acts: actsList };
            resultMessage = `Persisted future mandate onto Act ${asString(act.number) || actIdx + 1} (${asString(act.title) || 'Act'}).`;
        } else {
            story = {
                ...story,
                author_note: appendPersistedMandate(
                    asString(story.author_note),
                    mandateText,
                    label
                )
            };
            resultMessage = "Persisted future mandate onto Story Author's Note.";
        }
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'MODIFY_SEQUENCE') {
        const seqList = [...asArray<Record<string, unknown>>(story.sequences)];
        if (seqList[seqIdx]) {
            const seq = { ...seqList[seqIdx] };
            if (details.title) seq.title = details.title;
            if (details.sequence_function !== undefined) {
                seq.sequence_function = details.sequence_function;
            }
            if (details.dramatic_question !== undefined) {
                seq.dramatic_question = details.dramatic_question;
                seq.tactical_question = details.dramatic_question;
            }
            if (details.starting_state !== undefined) {
                seq.starting_state = details.starting_state;
            }
            if (details.description !== undefined) {
                seq.description = details.description;
                seq.summary = details.description;
            }
            if (details.sequence_objective !== undefined) {
                seq.sequence_objective = details.sequence_objective;
            }
            if (details.four_corner_movement !== undefined) {
                seq.four_corner_movement = details.four_corner_movement;
            }
            if (details.sequence_climax !== undefined) {
                seq.sequence_climax = details.sequence_climax;
            }
            if (details.ending_hook !== undefined) {
                seq.ending_hook = details.ending_hook;
            }
            if (details.next_sequence_boundary_guard !== undefined) {
                seq.next_sequence_boundary_guard = details.next_sequence_boundary_guard;
            }
            if (details.threads_advanced !== undefined) {
                seq.threads_advanced = Array.isArray(details.threads_advanced)
                    ? details.threads_advanced
                    : String(details.threads_advanced)
                          .split(/[,;\n]+/)
                          .map((s) => s.trim())
                          .filter(Boolean);
            }
            if (details.characters_in_focus !== undefined) {
                seq.characters_in_focus = Array.isArray(details.characters_in_focus)
                    ? details.characters_in_focus
                    : String(details.characters_in_focus)
                          .split(/[,;\n]+/)
                          .map((s) => s.trim())
                          .filter(Boolean);
            }

            seqList[seqIdx] = seq;
            story = { ...story, sequences: seqList };
            ctx.setStory(story);
            logMessage(
                `[Action ${actionNum}/${totalActions}] Success: Surgically modified Sequence ${asString(seq.number) || seqIdx + 1}.`,
                'success'
            );
        } else {
            throw new Error(`Sequence at index ${seqIdx} not found.`);
        }
    } else if (action.action_type === 'ADD_SEQUENCE') {
        const acts = asArray(story.acts);
        if (!acts[actIdx]) throw new Error(`Act at index ${actIdx} not found.`);
        const parentAct = actIdx + 1;
        const sequences = asArray<Record<string, unknown>>(story.sequences);
        const firstIdx = sequences.findIndex(
            (seq, idx) => Number(seq.parent_act || actForSequence(idx + 1, formOf(story))) >= parentAct
        );
        const nextActIdx = sequences.findIndex(
            (seq, idx) => Number(seq.parent_act || actForSequence(idx + 1, formOf(story))) > parentAct
        );
        const startIdx = firstIdx === -1 ? sequences.length : firstIdx;
        const endIdx = nextActIdx === -1 ? sequences.length : nextActIdx;
        const requestedIdx = details.insert_at_idx;
        const insertIdx =
            requestedIdx !== undefined && requestedIdx !== null && requestedIdx !== ''
                ? Number(requestedIdx)
                : endIdx;
        if (!Number.isInteger(insertIdx) || insertIdx < startIdx || insertIdx > endIdx) {
            throw new Error('ADD_SEQUENCE insertion index must be within the target act.');
        }
        story = reindexStoryForSequenceInsert(
            story as unknown as Partial<Story> & Record<string, unknown>,
            insertIdx,
            {
                title: asString(details.title) || 'New Sequence',
                parent_act: parentAct,
                sequence_function: asString(details.sequence_function),
                dramatic_question: asString(details.dramatic_question),
                tactical_question: asString(details.dramatic_question),
                starting_state: asString(details.starting_state),
                description: asString(details.description),
                summary: asString(details.description),
                sequence_objective: asString(details.sequence_objective),
                four_corner_movement: asString(details.four_corner_movement),
                next_sequence_boundary_guard: asString(
                    details.next_sequence_boundary_guard
                )
            }
        ) as PipelineStory;
        rekeyResultScenes((key) =>
            key.replace(
                /^(\d+)-/,
                (_, seq) =>
                    `${Number(seq) >= insertIdx ? Number(seq) + 1 : Number(seq)}-`
            )
        );
        resultMessage = `Added Sequence ${insertIdx + 1} in Act ${parentAct}.`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'DELETE_SEQUENCE') {
        story = reindexStoryForSequenceDelete(
            story as unknown as Partial<Story> & Record<string, unknown>,
            seqIdx
        ) as PipelineStory;
        rekeyResultScenes((key) =>
            Number(key.split('-')[0]) === seqIdx
                ? null
                : key.replace(
                      /^(\d+)-/,
                      (_, seq) =>
                          `${Number(seq) > seqIdx ? Number(seq) - 1 : Number(seq)}-`
                  )
        );
        resultMessage = `Deleted Sequence ${seqIdx + 1}.`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else {
        return { handled: false, story };
    }

    return { handled: true, story, resultMessage };
}
