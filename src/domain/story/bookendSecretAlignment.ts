/**
 * @module domain/story/bookendSecretAlignment
 * Pure alignment helpers keeping Bookends sequence anchors consistent with planned `secret_vault`
 * reveal timing (pre-round reminders, premature-disclosure checks, and +1 reveal reconciliation).
 */

import { textTellsSecret } from '@/domain/continuity/secretScrub';
import type { SpineEntry } from './bookends';

export interface BookendSecretMismatch {
    secretIndex: number;
    title: string;
    sequenceNumber: number;
    plannedSeq: number;
    held: boolean;
}

export interface BookendSecretShift {
    secretIndex: number;
    title: string;
    plannedSeq: number;
    actualSeq: number;
}

export interface BookendSecretAuditOptions {
    totalSequences?: number;
    isHeldFn?: (sec: Record<string, unknown>) => boolean;
}

function getPlannedRevealSeq(sec: Record<string, unknown>, totalSequences: number): number {
    const anchor = sec.reveal_anchor as Record<string, unknown> | undefined;
    const raw = Number(anchor?.sequence_number || sec.reveal_target_sequence || Math.max(1, totalSequences - 1));
    return Math.min(totalSequences, Math.max(1, Number.isFinite(raw) ? raw : 1));
}

function isActiveUnrevealedSecret(sec: unknown): sec is Record<string, unknown> {
    if (!sec || typeof sec !== 'object') return false;
    const rec = sec as Record<string, unknown>;
    if (String(rec.status || '').toLowerCase() === 'revealed') return false;
    return String(rec.truth || '').trim().length > 5;
}

/**
 * Formats unrevealed, in-book secrets whose planned reveal falls in `round` so the Bookends
 * planner lands them inside their scheduled sequence rather than across the boundary into N+1.
 */
export function formatSecretsDueForRound(
    secretVault: unknown[],
    round: readonly number[],
    options: BookendSecretAuditOptions = {}
): string {
    const vault = Array.isArray(secretVault) ? secretVault : [];
    const totalSequences = Math.max(1, options.totalSequences || 8);
    const roundSet = new Set(round);
    const due: string[] = [];

    for (const sec of vault) {
        if (!isActiveUnrevealedSecret(sec)) continue;
        if (options.isHeldFn?.(sec)) continue;
        const plannedSeq = getPlannedRevealSeq(sec, totalSequences);
        if (!roundSet.has(plannedSeq)) continue;
        const title = String(sec.title || sec.id || 'Secret').trim();
        due.push(`- Sequence ${plannedSeq} MUST land the reveal of "${title}": ${String(sec.truth).trim()}`);
    }

    return due.length > 0
        ? `<secrets_due_in_this_round>\n${due.join('\n')}\n</secrets_due_in_this_round>\n\n`
        : '';
}

/**
 * Audits a set of Bookends `SpineEntry` anchors against `secret_vault` for premature disclosures
 * (`entry.number < plannedSeq` or held series secrets) and clean +1 boundary shifts.
 */
export function auditBookendEntriesAgainstSecrets(
    entries: readonly SpineEntry[],
    secretVault: unknown[],
    castNames: readonly string[],
    options: BookendSecretAuditOptions = {}
): { premature: BookendSecretMismatch[]; shifted: BookendSecretShift[] } {
    const vault = Array.isArray(secretVault) ? secretVault : [];
    const totalSequences = Math.max(1, options.totalSequences || Math.max(8, entries.length));
    const entryTexts = entries.map((e) => ({
        number: e.number,
        text: `${e.opens}\n${e.closes}\n${e.stakes}`
    }));

    const premature: BookendSecretMismatch[] = [];
    const shifted: BookendSecretShift[] = [];

    vault.forEach((sec, secretIndex) => {
        if (!isActiveUnrevealedSecret(sec)) return;
        const truth = String(sec.truth || '').trim();
        const title = String(sec.title || sec.id || 'Secret').trim();
        const held = Boolean(options.isHeldFn?.(sec));
        const plannedSeq = getPlannedRevealSeq(sec, totalSequences);

        let disclosedAtPlannedOrEarlier = false;
        let disclosedAtNext = false;

        for (const entry of entryTexts) {
            if (!textTellsSecret(entry.text, truth, [...castNames])) continue;
            if (held || entry.number < plannedSeq) {
                premature.push({
                    secretIndex,
                    title,
                    sequenceNumber: entry.number,
                    plannedSeq,
                    held
                });
            }
            if (entry.number <= plannedSeq) {
                disclosedAtPlannedOrEarlier = true;
            } else if (entry.number === plannedSeq + 1) {
                disclosedAtNext = true;
            }
        }

        if (!held && !disclosedAtPlannedOrEarlier && disclosedAtNext && plannedSeq + 1 <= totalSequences) {
            shifted.push({
                secretIndex,
                title,
                plannedSeq,
                actualSeq: plannedSeq + 1
            });
        }
    });

    return { premature, shifted };
}

/**
 * Reconciles `secret_vault` reveal sequence anchors forward (+1 only) when the Bookends spine
 * cleanly landed a planned sequence-N reveal in sequence N+1 instead.
 */
export function reconcileSecretVaultWithBookends<T extends Record<string, unknown>>(
    secretVault: readonly T[],
    spine: readonly SpineEntry[],
    castNames: readonly string[],
    options: BookendSecretAuditOptions = {}
): { secretVault: T[]; shifts: BookendSecretShift[] } {
    const vault = Array.isArray(secretVault) ? secretVault : [];
    const { shifted } = auditBookendEntriesAgainstSecrets(spine, vault, castNames, options);
    if (shifted.length === 0) {
        return { secretVault: [...vault], shifts: [] };
    }

    const shiftByIdx = new Map(shifted.map((s) => [s.secretIndex, s]));
    const updated = vault.map((sec, idx) => {
        const shift = shiftByIdx.get(idx);
        if (!shift || !sec || typeof sec !== 'object') return sec;
        const rec = sec as Record<string, unknown>;
        const existingAnchor =
            rec.reveal_anchor && typeof rec.reveal_anchor === 'object'
                ? (rec.reveal_anchor as Record<string, unknown>)
                : {};
        return {
            ...sec,
            reveal_anchor: {
                ...existingAnchor,
                sequence_number: shift.actualSeq
            },
            ...(rec.reveal_target_sequence !== undefined
                ? { reveal_target_sequence: shift.actualSeq }
                : {})
        } as T;
    });

    return { secretVault: updated, shifts: shifted };
}
