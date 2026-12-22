/**
 * @module domain/story/secretLeakRecords
 * Pure helpers for reading cover stories, listing active secret-leak warnings on a scene,
 * dismissing/resolving them, and moving a secret's planned reveal sequence forward or backward.
 */

import type { SecretEntry, SecretLeakRecord } from '@/types';

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** Public cover narrative for a secret, preferring `public_belief` (canonical schema). */
export function secretCoverStoryText(
    sec: SecretEntry | Record<string, unknown> | null | undefined
): string {
    if (!sec || typeof sec !== 'object') return '';
    const rec = sec as Record<string, unknown>;
    if (typeof rec.cover_story === 'string') return rec.cover_story.trim();
    const coverObj =
        rec.cover_story && typeof rec.cover_story === 'object'
            ? (rec.cover_story as Record<string, unknown>)
            : null;
    return (
        (typeof coverObj?.public_belief === 'string' ? coverObj.public_belief.trim() : '') ||
        (typeof coverObj?.public_narrative === 'string' ? coverObj.public_narrative.trim() : '') ||
        (typeof rec.public_cover_story === 'string' ? rec.public_cover_story.trim() : '')
    );
}

/** Un-dismissed secret leaks stored on a scene prose record. */
export function activeSecretLeaks(
    proseEntry: Record<string, unknown> | { secret_leaks?: SecretLeakRecord[] } | null | undefined
): SecretLeakRecord[] {
    if (!proseEntry || typeof proseEntry !== 'object') return [];
    const list = (proseEntry as { secret_leaks?: unknown }).secret_leaks;
    if (!Array.isArray(list)) return [];
    return list.filter(
        (item): item is SecretLeakRecord =>
            Boolean(
                item &&
                    typeof item === 'object' &&
                    typeof (item as SecretLeakRecord).quote === 'string' &&
                    (item as SecretLeakRecord).quote.trim().length > 0 &&
                    !(item as SecretLeakRecord).dismissed
            )
    );
}

function updateSceneLeaks<S extends { prose?: Record<string, unknown> }>(
    story: S,
    sceneKey: string,
    updater: (list: SecretLeakRecord[]) => SecretLeakRecord[]
): S {
    const existing = story.prose?.[sceneKey];
    if (!existing || typeof existing !== 'object') return story;
    const entry = { ...(existing as Record<string, unknown>) };
    const current = Array.isArray(entry.secret_leaks) ? (entry.secret_leaks as SecretLeakRecord[]) : [];
    const next = updater(current);
    if (next.length > 0) entry.secret_leaks = next;
    else delete entry.secret_leaks;
    return { ...story, prose: { ...(story.prose || {}), [sceneKey]: entry } };
}

/** Marks the matching leak quote as dismissed ("Keep as intended"). */
export function withSecretLeakDismissed<S extends { prose?: Record<string, unknown> }>(
    story: S,
    sceneKey: string,
    quote: string
): S {
    const key = squash(quote);
    return updateSceneLeaks(story, sceneKey, (list) =>
        list.map((item) => (squash(item.quote) === key ? { ...item, dismissed: true } : item))
    );
}

/** Removes the matching leak quote after a targeted rewrite resolves it. */
export function withSecretLeakResolved<S extends { prose?: Record<string, unknown> }>(
    story: S,
    sceneKey: string,
    quote: string
): S {
    const key = squash(quote);
    return updateSceneLeaks(story, sceneKey, (list) => list.filter((item) => squash(item.quote) !== key));
}

/** Moves a secret's planned reveal to `sequenceNumber` and clears leaks for that secret on `sceneKey`. */
export function withSecretRevealMovedToSequence<
    S extends { secret_vault?: unknown[]; prose?: Record<string, unknown> }
>(story: S, secretId: string, sequenceNumber: number, sceneKey: string): S {
    const targetSeq = Math.max(1, Math.trunc(sequenceNumber) || 1);
    const vault = Array.isArray(story.secret_vault) ? story.secret_vault : [];
    const nextVault = vault.map((raw) => {
        if (!raw || typeof raw !== 'object') return raw;
        const sec = raw as Record<string, unknown>;
        if (String(sec.id || '') !== secretId) return raw;
        const existingAnchor =
            sec.reveal_anchor && typeof sec.reveal_anchor === 'object'
                ? (sec.reveal_anchor as Record<string, unknown>)
                : {};
        return {
            ...sec,
            reveal_anchor: {
                ...existingAnchor,
                sequence_number: targetSeq
            },
            ...(sec.reveal_target_sequence !== undefined ? { reveal_target_sequence: targetSeq } : {})
        };
    });
    const withVault = { ...story, secret_vault: nextVault };
    return updateSceneLeaks(withVault, sceneKey, (list) =>
        list.filter((item) => item.secretId !== secretId)
    );
}
