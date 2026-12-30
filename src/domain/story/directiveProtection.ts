/**
 * @module domain/story/directiveProtection
 * What a plan may do to scenes that are written: to their outline, to their text, or to both.
 */

import type { Story } from '@/types';
import { actForSequence } from './storySequenceReindex';
import { formOf } from './form';
import {
    DIRECTIVE_STRUCTURAL_ACTIONS,
    DIRECTIVE_TEXT_ACTIONS,
    type DirectiveActionInput
} from './directiveActionCatalog';

/** What may change in scenes that are written. Both parts may, unless a rule says otherwise. */
export interface WrittenSceneRules {
    /** Only the text may change: the outline stays as it is up to the last written scene. */
    protectWrittenProse?: boolean;
    /** The text follows a change to the outline. Off, the text stays as it is. */
    cascadeSceneChanges?: boolean;
}

const sceneOf = (action: DirectiveActionInput): string =>
    `${Number(action.target_sequence_idx ?? action.target_seq_idx ?? 0)}-${Number(action.target_scene_idx ?? 0)}`;

/** A later step of the plan edits this scene's text itself, so it need not be edited to match. */
export function hasLaterTextChange(
    actions: readonly DirectiveActionInput[],
    step: number,
    sceneId: string
): boolean {
    return actions
        .slice(step + 1)
        .some(
            (next) =>
                next.skipped !== true && DIRECTIVE_TEXT_ACTIONS.has(next.action_type || '') && sceneOf(next) === sceneId
        );
}

/** Whether a change touches a written part that the author asked to leave alone. */
export function isActionBlockedByProtection(
    action: DirectiveActionInput,
    story: Partial<Story> & Record<string, unknown>,
    { protectWrittenProse = false, cascadeSceneChanges = true }: WrittenSceneRules
): boolean {
    const proseMap = (story.prose || {}) as Record<string, { final?: string } | undefined>;
    if (DIRECTIVE_TEXT_ACTIONS.has(action.action_type || '')) {
        return !protectWrittenProse && !cascadeSceneChanges && Boolean(proseMap[sceneOf(action)]?.final);
    }
    if (!protectWrittenProse || !DIRECTIVE_STRUCTURAL_ACTIONS.has(action.action_type || '')) return false;

    let latestWrittenSequence = -1;
    let latestWrittenScene = -1;
    (story.sequences || []).forEach((_seq, seqIdx) => {
        (story.scenes?.[`${seqIdx}`] || []).forEach((_scene, sceneIdx) => {
            if (proseMap[`${seqIdx}-${sceneIdx}`]?.final) {
                latestWrittenSequence = seqIdx;
                latestWrittenScene = sceneIdx;
            }
        });
    });
    if (latestWrittenSequence === -1) return false;

    if (action.action_type === 'ADD_SEQUENCE') {
        const parentAct = Number(action.target_act_idx ?? 0) + 1;
        const sequences = story.sequences || [];
        const nextActIdx = sequences.findIndex(
            (seq, idx) => (seq.parent_act || actForSequence(idx + 1, formOf(story))) > parentAct
        );
        const insertIdx = action.details?.insert_at_idx;
        const targetIdx =
            insertIdx !== undefined && insertIdx !== null && insertIdx !== ''
                ? Number(insertIdx)
                : nextActIdx === -1
                  ? sequences.length
                  : nextActIdx;
        return targetIdx >= 0 && targetIdx <= latestWrittenSequence;
    }
    const targetSeq = parseInt(String(action.target_sequence_idx ?? action.target_seq_idx ?? 0), 10);
    let targetScene =
        action.action_type === 'ADD_SCENE'
            ? parseInt(
                  String(action.details?.insert_at_idx ?? story.scenes?.[`${targetSeq}`]?.length ?? 0),
                  10
              )
            : parseInt(String(action.target_scene_idx ?? 0), 10);
    const targetAct = parseInt(String(action.target_act_idx ?? 0), 10);
    const actOfLatestSeq = story.sequences?.[latestWrittenSequence]?.parent_act ?? -1;
    if (action.action_type === 'MODIFY_ACT') return targetAct > -1 && targetAct <= actOfLatestSeq;
    if (['MODIFY_SEQUENCE', 'DELETE_SEQUENCE'].includes(action.action_type || '')) {
        return targetSeq > -1 && targetSeq <= latestWrittenSequence;
    }
    if (action.action_type === 'MOVE_SCENE') {
        targetScene = Math.min(targetScene, Number(action.details?.to_idx ?? targetScene));
    }
    return (
        (targetSeq > -1 && targetSeq < latestWrittenSequence) ||
        (targetSeq === latestWrittenSequence && targetScene > -1 && targetScene <= latestWrittenScene)
    );
}
