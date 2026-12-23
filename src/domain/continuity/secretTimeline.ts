/**
 * @module domain/continuity/secretTimeline
 * Leaf module for bi-temporal secret-reveal and clue-seeding predicates.
 * Kept free of barrel imports so story, continuity, and lifecycle modules can share it
 * without circular dependencies.
 */

import { formOf, formSecretDefaults } from '@/domain/story/form';
import type { SecretEntry } from '@/types';
import { compareSceneCoordinates, parseSceneCoordinates } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';

export type SecretLikeForTimeline =
    | {
          status?: unknown;
          revealed_in_scene?: unknown;
          reveal_anchor?: { sequence_number?: unknown; scene_number?: unknown } | null;
          reveal_target_sequence?: unknown;
      }
    | SecretEntry
    | null
    | undefined;

function parseProseKeySeq(key: string): number | null {
    const m = /^(\d+)(?:-0)?-(\d+)$/.exec(key);
    return m ? parseInt(m[1], 10) + 1 : null;
}

function storyHasDraftedProseAtOrAfterSeq(
    storyState: Record<string, unknown> | undefined,
    minSeqNum: number
): boolean {
    const prose = storyState?.prose;
    if (!prose || typeof prose !== 'object') return false;
    return Object.entries(prose as Record<string, unknown>).some(([key, val]) => {
        const text =
            typeof val === 'string'
                ? val.trim()
                : val && typeof val === 'object'
                  ? String(
                        (val as Record<string, unknown>).final ||
                            (val as Record<string, unknown>).prose ||
                            (val as Record<string, unknown>).text ||
                            ''
                    ).trim()
                  : '';
        if (!text) return false;
        const seqNum = parseProseKeySeq(key);
        return seqNum !== null && seqNum >= minSeqNum;
    });
}

/**
 * Returns true iff `secret` was already revealed strictly BEFORE `targetCoord`.
 * - When `revealed_in_scene` is recorded, compares strictly `< targetCoord`.
 * - For legacy stories lacking `revealed_in_scene`: if the secret has an explicit
 *   `reveal_anchor.sequence_number > target.sequence` AND drafted prose exists at/after that
 *   reveal sequence, treats it as not yet revealed at `targetCoord`; otherwise honors
 *   `status === 'revealed'` (e.g. manual reveals or unit fixtures without future prose).
 */
export function isSecretRevealedBefore(
    secret: SecretLikeForTimeline,
    targetCoord: unknown,
    storyState: ContinuityStoryState = {}
): boolean {
    if (!secret || typeof secret !== 'object') return false;
    if (String(secret.status || '').toLowerCase() !== 'revealed') return false;
    if (targetCoord === null || targetCoord === undefined || targetCoord === '') return true;

    const revealedAt =
        typeof secret.revealed_in_scene === 'string' ? secret.revealed_in_scene.trim() : '';
    if (revealedAt) {
        return compareSceneCoordinates(revealedAt, targetCoord, storyState) < 0;
    }

    const anchor =
        secret.reveal_anchor && typeof secret.reveal_anchor === 'object'
            ? (secret.reveal_anchor as { sequence_number?: unknown; scene_number?: unknown })
            : null;
    const explicitSeq = Number(anchor?.sequence_number ?? secret.reveal_target_sequence ?? 0);
    if (Number.isFinite(explicitSeq) && explicitSeq > 0) {
        const target = parseSceneCoordinates(targetCoord, storyState);
        const hasFutureRevealProse = storyHasDraftedProseAtOrAfterSeq(
            storyState as Record<string, unknown>,
            explicitSeq
        );
        if (hasFutureRevealProse) {
            if (target.sequence < explicitSeq) return false;
            if (target.sequence > explicitSeq) return true;
            const revealScene = Number(anchor?.scene_number);
            if (Number.isFinite(revealScene) && revealScene > 0) {
                return revealScene < target.scene;
            }
            return false;
        }
    }

    const fallbackSeq = formSecretDefaults(formOf(storyState as Record<string, unknown>)).revealSequence;
    if (
        Number.isFinite(fallbackSeq) &&
        storyHasDraftedProseAtOrAfterSeq(storyState as Record<string, unknown>, fallbackSeq)
    ) {
        const target = parseSceneCoordinates(targetCoord, storyState);
        if (target.sequence < fallbackSeq) return false;
    }
    return true;
}

/** Returns true iff a scheduled clue was already seeded strictly before `targetCoord`. */
export function isClueSeededBefore(
    clue: Record<string, unknown> | null | undefined,
    targetCoord: unknown,
    storyState: ContinuityStoryState = {}
): boolean {
    if (!clue || typeof clue !== 'object' || !clue.seeded_in_prose) return false;
    if (targetCoord === null || targetCoord === undefined || targetCoord === '') return true;

    const seededAt = typeof clue.seeded_in_scene === 'string' ? clue.seeded_in_scene.trim() : '';
    if (seededAt) {
        return compareSceneCoordinates(seededAt, targetCoord, storyState) < 0;
    }
    const seqNum = Number(clue.sequence_number);
    const scnNum = Number(clue.scene_number || 1);
    if (Number.isFinite(seqNum) && seqNum > 0) {
        return compareSceneCoordinates(`${seqNum}.${scnNum}`, targetCoord, storyState) < 0;
    }
    return false;
}
