/**
 * @module domain/lifecycle/rollbackLongform
 * Pure rollback helpers for embedded sequence scenes, cast board pruning, and
 * current-book / current-arc longform (`series`, `serial`, `open_threads`) resets.
 */

import type { Sequence } from '@/types';
import type { RollbackStoryState } from './rollbackStageConfig';

/** Strips embedded legacy/migrated `scenes` arrays from preserved `sequences` when clearing scenes. */
export function cleanSequencesForRollback(
    sequences: Sequence[] | null | undefined,
    clearScenes: boolean
): Sequence[] {
    if (!Array.isArray(sequences)) return [];
    if (!clearScenes) return sequences;
    return sequences.map((seq) => {
        if (!seq || typeof seq !== 'object' || !('scenes' in seq)) return seq;
        const copy = { ...seq };
        delete copy.scenes;
        return copy;
    });
}

/** Removes pruned dynamic cast IDs/names from `cast_board.sides[].members`. */
export function cleanCastBoardForRollback(
    castBoard: Record<string, unknown> | null | undefined,
    removedCharIds: string[],
    removedCharNames: string[]
): Record<string, unknown> | undefined {
    if (!castBoard || typeof castBoard !== 'object') return undefined;
    const removedSet = new Set(
        [...removedCharIds, ...removedCharNames]
            .map((v) => String(v || '').trim().toLowerCase())
            .filter(Boolean)
    );
    if (removedSet.size === 0) return castBoard;
    const sides = Array.isArray(castBoard.sides)
        ? (castBoard.sides as Array<Record<string, unknown>>)
        : null;
    if (!sides) return castBoard;
    return {
        ...castBoard,
        sides: sides.map((side) => {
            if (!side || typeof side !== 'object' || !Array.isArray(side.members)) return side;
            return {
                ...side,
                members: side.members.filter(
                    (m) => !removedSet.has(String(m || '').trim().toLowerCase())
                )
            };
        })
    };
}

/** Resets current-book / current-arc longform mutations (`series`, `serial`, `open_threads`) while preserving prior-book canon. */
export function resetLongformStateForRollback(
    sourceStory: RollbackStoryState
): Partial<Pick<RollbackStoryState, 'series' | 'serial' | 'open_threads'>> {
    const out: Partial<Pick<RollbackStoryState, 'series' | 'serial' | 'open_threads'>> = {};
    const bookNum = Number((sourceStory.series as { book_number?: unknown } | undefined)?.book_number || 1);

    if (sourceStory.series && typeof sourceStory.series === 'object') {
        const seriesRec = { ...sourceStory.series };
        seriesRec.contract_violations = [];
        const plan = seriesRec.plan as Record<string, unknown> | undefined;
        if (plan && typeof plan === 'object' && Array.isArray(plan.secrets)) {
            seriesRec.plan = {
                ...plan,
                secrets: (plan.secrets as Array<Record<string, unknown>>).map((sec) => {
                    if (!sec || typeof sec !== 'object') return sec;
                    const nextSec = { ...sec };
                    if (Array.isArray(sec.seeded_clues)) {
                        nextSec.seeded_clues = (sec.seeded_clues as Array<Record<string, unknown>>).filter(
                            (c) => Number(c?.book ?? c?.book_number ?? bookNum) < bookNum
                        );
                    }
                    if (Array.isArray(sec.layers)) {
                        nextSec.layers = (sec.layers as Array<Record<string, unknown>>).map((layer) => {
                            if (layer && Number(layer.reveal_book) >= bookNum && layer.status === 'revealed') {
                                return { ...layer, status: 'hidden' };
                            }
                            return layer;
                        });
                    }
                    return nextSec;
                })
            };
        }
        out.series = seriesRec;
    }

    if (sourceStory.serial && typeof sourceStory.serial === 'object') {
        const serialRec = { ...sourceStory.serial };
        const arcFirstEp = Number(serialRec.arc_first_episode || 1);
        if (Array.isArray(serialRec.episodes)) {
            serialRec.episodes = (serialRec.episodes as Array<Record<string, unknown>>).filter(
                (ep) => Number(ep?.episode || ep?.number || arcFirstEp) < arcFirstEp
            );
        }
        serialRec.plans = {};
        delete serialRec.next_cast;
        if (serialRec.thread_meta && typeof serialRec.thread_meta === 'object') {
            const nextMeta: Record<string, unknown> = {};
            for (const [tid, raw] of Object.entries(
                serialRec.thread_meta as Record<string, Record<string, unknown>>
            )) {
                if (!raw || typeof raw !== 'object') continue;
                const copy = { ...raw };
                if (Number(copy.last_moved_episode || 0) >= arcFirstEp) delete copy.last_moved_episode;
                if (Number(copy.closed_episode || 0) >= arcFirstEp) {
                    delete copy.closed_episode;
                    if (copy.status === 'closed') copy.status = 'open';
                }
                if (Number(copy.parked_episode || 0) >= arcFirstEp) {
                    delete copy.parked_episode;
                    if (copy.status === 'parked') copy.status = 'open';
                }
                nextMeta[tid] = copy;
            }
            serialRec.thread_meta = nextMeta;
        }
        if (serialRec.roster && typeof serialRec.roster === 'object') {
            const nextRoster: Record<string, unknown> = {};
            for (const [k, raw] of Object.entries(
                serialRec.roster as Record<string, Record<string, unknown>>
            )) {
                if (!raw || typeof raw !== 'object') continue;
                const appearances = Array.isArray(raw.appearances)
                    ? (raw.appearances as unknown[]).filter((ep) => Number(ep) < arcFirstEp)
                    : [];
                const povEpisodes = Array.isArray(raw.pov_episodes)
                    ? (raw.pov_episodes as unknown[]).filter((ep) => Number(ep) < arcFirstEp)
                    : [];
                if (
                    appearances.length > 0 ||
                    povEpisodes.length > 0 ||
                    Number(raw.first_episode || arcFirstEp) < arcFirstEp
                ) {
                    nextRoster[k] = {
                        ...raw,
                        appearances,
                        pov_episodes: povEpisodes,
                        last_seen: appearances.length > 0 ? Math.max(...appearances.map(Number)) : undefined,
                        last_pov: povEpisodes.length > 0 ? Math.max(...povEpisodes.map(Number)) : undefined
                    };
                }
            }
            serialRec.roster = nextRoster;
        }
        out.serial = serialRec;
    }

    if (Array.isArray(sourceStory.open_threads)) {
        out.open_threads = sourceStory.open_threads
            .filter((t) => {
                if (!t || typeof t !== 'object') return false;
                const originBook = Number(t.origin_book ?? t.opened_in_book ?? bookNum);
                if (t.source === 'model' && originBook >= bookNum) return false;
                return true;
            })
            .map((t) => {
                const nextT = { ...t };
                const origTouches = Array.isArray(t.touches)
                    ? (t.touches as Array<Record<string, unknown>>)
                    : [];
                const hadCurrentBookProseTouches = origTouches.some(
                    (touch) => Number(touch?.book ?? bookNum) >= bookNum && touch?.scene !== 'plan'
                );
                if (Array.isArray(t.touches)) {
                    const keptTouches = origTouches.filter(
                        (touch) => Number(touch?.book ?? bookNum) < bookNum || touch?.scene === 'plan'
                    );
                    nextT.touches = keptTouches;
                    const lastTouch = keptTouches[keptTouches.length - 1];
                    if (lastTouch && typeof lastTouch.note === 'string') {
                        nextT.last_note = lastTouch.note;
                    } else if (keptTouches.length === 0) {
                        delete nextT.last_note;
                    }
                }
                if (
                    (t.status === 'resolved' || t.status === 'abandoned') &&
                    (Number(t.resolved_in_book) === bookNum || hadCurrentBookProseTouches)
                ) {
                    delete nextT.resolved_in_book;
                    nextT.status = 'open';
                }
                return nextT;
            });
    }

    return out;
}
