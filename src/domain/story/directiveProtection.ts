/**
 * @module domain/story/directiveProtection
 * Written-prose protection boundary checks for structural directive actions.
 */

import type { Story } from '@/types';
import { actForSequence } from './storySequenceReindex';
import { formOf } from './form';
import {
    DIRECTIVE_PROSE_SAFE_ACTIONS,
    DIRECTIVE_STRUCTURAL_ACTIONS,
    type DirectiveActionInput
} from './directiveActionCatalog';

/** Checks whether a structural directive action is blocked by the written-prose boundary. */
export function isActionBlockedByProtection(
    action: DirectiveActionInput,
    story: Partial<Story> & Record<string, unknown>,
    protectWrittenProse: boolean
): boolean {
    if (
        !protectWrittenProse ||
        DIRECTIVE_PROSE_SAFE_ACTIONS.has(action.action_type || '') ||
        !DIRECTIVE_STRUCTURAL_ACTIONS.has(action.action_type || '')
    ) {
        return false;
    }

    let latestWrittenSequence = -1;
    let latestWrittenScene = -1;
    const proseMap = (story.prose || {}) as Record<string, { final?: string } | undefined>;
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
