/**
 * @module views/structure/structureViewHelpers
 * Prose-presence and staleness predicates shared by the sequence list and dashboard.
 */

import type { StructureProseEntry } from './structureViewTypes';

export function hasSceneProseEntry(proseEntry: StructureProseEntry | string | null | undefined): boolean {
    if (!proseEntry) return false;
    if (typeof proseEntry === 'string') return Boolean(proseEntry);
    return Boolean(proseEntry.final || proseEntry.draft || proseEntry);
}

export function getStaleMeta(
    proseEntry: StructureProseEntry | string | null | undefined
): { reason?: string } | null {
    if (!proseEntry || typeof proseEntry === 'string') return null;
    return proseEntry.stale ?? null;
}
