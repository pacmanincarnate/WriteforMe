/**
 * @module pipeline/proseCastSanitization
 * Epistemic sanitization: unrevealed-secret lookup and cover-story-masked active cast.
 */

import { scrubSecretFromText } from '@/domain/continuity/secretScrub';
import { isSecretRevealedBefore } from '@/domain/continuity/secretTimeline';
import { isHiddenThisBook } from '@/domain/series/secrets';
import { formOf, getRevealSeq } from '@/domain/story';
import type { CastMember, SecretEntry, Story } from '@/types';
import type { ProseContextCastMember, ProseContextStoryInput } from './proseContextTypes';

/** Stands in a profile where an unrevealed truth was scrubbed. */
export const PRIVATE_MOTIVATION_PLACEHOLDER = '[Private Personal Motivation]';

/** Merges projected point-in-time cast fields into a scene's `activeCast` list without dropping Narrator. */
export function mergeProjectedActiveCast(
    activeCast: ProseContextCastMember[] | null | undefined,
    projectedCastList: ReadonlyArray<CastMember> | null | undefined
): ProseContextCastMember[] {
    const list = Array.isArray(projectedCastList) ? projectedCastList : [];
    return (activeCast || []).map((ch) => {
        if (!ch || ch.name === 'Narrator') return ch;
        const match = list.find(
            (pc) =>
                (ch.id && pc.id && pc.id === ch.id) ||
                (ch.name && pc.name && pc.name.toLowerCase() === ch.name.toLowerCase())
        );
        return match ? ({ ...ch, ...match } as ProseContextCastMember) : ch;
    });
}

/** The secrets the story has not revealed by this sequence (including series secrets held for later books). */
export function unrevealedSecretsAt(
    storyToUse: ProseContextStoryInput,
    currentSeqNum: number,
    targetCoord?: string
) {
    if (!Array.isArray(storyToUse?.secret_vault)) return [];
    const form = formOf(storyToUse as Partial<Story>);
    const effectiveCoord = targetCoord || `${currentSeqNum}.1`;
    return storyToUse.secret_vault.filter((sec) => {
        if (!sec || isSecretRevealedBefore(sec as SecretEntry, effectiveCoord, storyToUse as never)) {
            return false;
        }
        if (isHiddenThisBook(sec as SecretEntry, storyToUse as Partial<Story>)) return true;
        return getRevealSeq(sec as Record<string, unknown>, form) > currentSeqNum;
    });
}

/** The cast as a prompt may show it: cover-story masks applied and unrevealed truths scrubbed. */
export function sanitizeActiveCast(
    activeCast: ProseContextCastMember[] | null | undefined,
    unrevealedSecrets: ReturnType<typeof unrevealedSecretsAt>
): ProseContextCastMember[] {
    // Cast names are all over the story, so they identify no secret on their own.
    const castNameWords = (activeCast || []).map((ch) => String(ch?.name || '')).filter(Boolean);
    return (activeCast || []).map((ch) => {
        if (!ch) return ch;
        const cloned: ProseContextCastMember = { ...ch, details: { ...(ch.details || {}) } };
        unrevealedSecrets.forEach((sec) => {
            const masks = sec.cover_story?.character_masks || {};
            const charNameLower = ch.name ? ch.name.toLowerCase() : '';
            const mask =
                (ch.name ? masks[ch.name] : undefined) ||
                (ch.id ? masks[ch.id] : undefined) ||
                (charNameLower
                    ? Object.entries(masks).find(([k]) => k.toLowerCase() === charNameLower)?.[1]
                    : undefined);
            if (mask && cloned.details) {
                if (mask.history_mask) cloned.details.history = mask.history_mask;
                if (mask.trait_mask) cloned.core_flaw = mask.trait_mask;
                if (mask.apparent_flaw) cloned.core_flaw = mask.apparent_flaw;
                if (mask.public_interview_voice) {
                    cloned.details.deep_profile = mask.public_interview_voice;
                }
            }
            if (sec.truth && sec.truth.length > 5 && cloned.details) {
                // The exact truth, and any sentence that tells it in another word order.
                const scrub = (value: string): string =>
                    scrubSecretFromText(value, sec, {
                        placeholder: PRIVATE_MOTIVATION_PLACEHOLDER,
                        ignoreWords: castNameWords
                    });
                if (cloned.details.deep_profile) cloned.details.deep_profile = scrub(cloned.details.deep_profile);
                if (typeof cloned.details.history === 'string' && cloned.details.history) {
                    cloned.details.history = scrub(cloned.details.history);
                }
                if (typeof cloned.details.appearance === 'string' && cloned.details.appearance) {
                    cloned.details.appearance = scrub(cloned.details.appearance);
                }
                if (typeof cloned.details.sheet === 'string') cloned.details.sheet = scrub(cloned.details.sheet);
                if (cloned.deep_profile) cloned.deep_profile = scrub(cloned.deep_profile);
                if (typeof cloned.summary === 'string' && cloned.summary) cloned.summary = scrub(cloned.summary);
                if (typeof cloned.core_desire === 'string' && cloned.core_desire) {
                    cloned.core_desire = scrub(cloned.core_desire);
                }
                if (typeof cloned.initial_core_desire === 'string' && cloned.initial_core_desire) {
                    cloned.initial_core_desire = scrub(cloned.initial_core_desire);
                }
                if (typeof cloned.core_flaw === 'string' && cloned.core_flaw) {
                    cloned.core_flaw = scrub(cloned.core_flaw);
                }
            }
        });
        return cloned;
    });
}
