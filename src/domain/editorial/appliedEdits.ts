/**
 * @module domain/editorial/appliedEdits
 * Edits that are in the text: taking them back one by one, and keeping them on the list when a
 * later pass reads the same scenes again.
 */

import { locateNeedle } from '@/domain/editing';
import type { CompiledThreeWaveEditPlan, EditPlanTransaction, TribunalCase } from './tribunalTypes';

/** The parts of a stored edit that say what it replaced. */
export interface AppliedEdit {
    beforeProse?: string;
    afterProse?: string;
    beforeSpan?: string;
    afterSpan?: string;
}

/**
 * Undoes one committed edit in `text`. Works when the scene is exactly as the edit left it, or when
 * the edit's replacement text appears exactly once (so other edits to the scene survive). Returns
 * null when neither holds: restoring the whole scene then would silently throw away every later
 * change to it.
 */
export function undoCommittedSpan(text: string, edit: AppliedEdit): string | null {
    if (edit.afterProse && edit.beforeProse !== undefined && text.trim() === edit.afterProse.trim()) {
        return edit.beforeProse;
    }
    const after = edit.afterSpan || '';
    if (!after.trim() || edit.beforeSpan === undefined) return null;
    const match = locateNeedle(text, after, true);
    if (!match) return null;
    const again = locateNeedle(text.slice(match.end), after, true);
    if (again) return null; // ambiguous: the replacement text occurs more than once
    return text.slice(0, match.start) + edit.beforeSpan + text.slice(match.end);
}

/**
 * Takes back as many of a scene's edits as the text still allows. An edit made on top of another
 * has to go first, so the list is walked until nothing more comes off.
 */
export function undoEdits<T extends AppliedEdit>(text: string, edits: T[]): { text: string; undone: T[] } {
    const undone: T[] = [];
    let waiting = [...edits].reverse();
    for (;;) {
        const before = undone.length;
        waiting = waiting.filter((edit) => {
            const restored = undoCommittedSpan(text, edit);
            if (restored === null) return true;
            text = restored;
            undone.push(edit);
            return false;
        });
        if (undone.length === before) return { text, undone };
    }
}

type StoredEdit = EditPlanTransaction & AppliedEdit;

export interface EarlierPass {
    editPlan?: CompiledThreeWaveEditPlan | null;
    tribunalResult?: { tribunalCases?: TribunalCase[] } | null;
    lastRunAt?: unknown;
}

/**
 * A pass replaces what is known about the scenes it reads. Everything about the other scenes stays
 * on the list, and so do the edits still standing in the scenes read again, which could otherwise
 * no longer be undone. `textOf` gives a scene's text, or null for a scene that has none.
 */
export function keepEarlierEdits(
    plan: CompiledThreeWaveEditPlan,
    cases: TribunalCase[],
    earlier: EarlierPass,
    readAgain: ReadonlySet<string>,
    textOf: (sceneId: string) => string | null
): { plan: CompiledThreeWaveEditPlan; cases: TribunalCase[] } {
    // Both passes number their edits from 1.
    const pass = `earlier_${Date.parse(String(earlier.lastRunAt)) || 0}_`;
    const rename = (id: string): string => (id.startsWith('earlier_') ? id : pass + id);

    const stays = (edit: StoredEdit): boolean => {
        const text = textOf(edit.sceneId);
        if (text === null) return false;
        return readAgain.has(edit.sceneId)
            ? edit.status === 'COMMITTED' && undoCommittedSpan(text, edit) !== null
            : true;
    };
    const kept = (earlier.editPlan?.waves || []).map((wave) => ({
        waveKey: wave.waveKey,
        edits: ((wave.transactions || []) as StoredEdit[]).filter(stays).map((edit) => ({
            ...edit,
            transactionId: rename(edit.transactionId),
            tickets: (edit.tickets || []).map((ticket) => ({ ...ticket, dossierId: rename(ticket.dossierId) }))
        }))
    }));
    const keptCases = new Set(kept.flatMap((wave) => wave.edits.flatMap((edit) => edit.tickets.map((ticket) => ticket.dossierId))));
    const waves = plan.waves.map((wave) => ({
        ...wave,
        transactions: [...(kept.find((old) => old.waveKey === wave.waveKey)?.edits || []), ...wave.transactions]
    }));
    return {
        plan: { ...plan, waves, allTransactions: waves.flatMap((wave) => wave.transactions) },
        cases: [
            ...(earlier.tribunalResult?.tribunalCases || [])
                .map((item) => ({ ...item, dossierId: rename(item.dossierId) }))
                .filter((item) => {
                    const scene = item.ticket?.sceneId || '';
                    return keptCases.has(item.dossierId) || (!readAgain.has(scene) && textOf(scene) !== null);
                }),
            ...cases
        ]
    };
}
