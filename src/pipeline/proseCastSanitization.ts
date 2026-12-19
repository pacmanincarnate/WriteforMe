/**
 * @module pipeline/proseCastSanitization
 * Epistemic sanitization: unrevealed-secret lookup and cover-story-masked active cast.
 */

import { scrubSecretFromText } from '@/domain/continuity/secretScrub';
import type { ProseContextCastMember, ProseContextStoryInput } from './proseContextTypes';
/** The secrets the story has not revealed by this sequence. */
export function unrevealedSecretsAt(storyToUse: ProseContextStoryInput, currentSeqNum: number) {
    return Array.isArray(storyToUse.secret_vault)
        ? storyToUse.secret_vault.filter(
              (sec) =>
                  sec.status !== 'revealed' &&
                  Number(sec.reveal_anchor?.sequence_number || 7) > currentSeqNum
          )
        : [];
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
                        placeholder: '[Private Personal Motivation]',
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
            }
        });
        return cloned;
    });
}
