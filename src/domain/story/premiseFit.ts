/**
 * @module domain/story/premiseFit
 * Reads the judged table of hooks and moods that do not suit a sub-genre. The table is built by
 * scripts/build-premise-fit.mjs; anything it has not judged counts as a fit.
 */

import table from '@/config/premiseFit.json';

const HOOK_INDEX = new Map(table.hooks.map((motif, index) => [motif, index]));
const MOOD_INDEX = new Map(table.moods.map((mood, index) => [mood, index]));
const MISFITS = new Map(Object.entries(table.misfits));

/** One bit per hook or mood, packed four to a hex digit, lowest bit first. 1 means it does not fit. */
function isMisfit(bits: string | undefined, index: number | undefined): boolean {
    if (!bits || index === undefined) return false;
    return ((parseInt(bits[index >> 2] ?? '0', 16) >> (index & 3)) & 1) === 1;
}

export const hookFitsSubGenre = (motif: string, subGenre: string): boolean =>
    !isMisfit(MISFITS.get(subGenre)?.split(':')[0], HOOK_INDEX.get(motif));

export const moodFitsSubGenre = (mood: string, subGenre: string): boolean =>
    !isMisfit(MISFITS.get(subGenre)?.split(':')[1], MOOD_INDEX.get(mood));
