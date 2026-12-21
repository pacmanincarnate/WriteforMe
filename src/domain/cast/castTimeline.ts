/**
 * @module domain/cast/castTimeline
 * Coordinate-scoped character history and story-event timeline parsing, rendering, and rollback.
 */

import type { CastDetails, CastEventsDigest, CastMember, CastTimelineEntry } from '@/types';

export type CastTimelineField = 'history' | 'story_events';

export interface CastTimelineStoryState {
    sequences?: Array<{ number?: number; parent_act?: number }>;
    [key: string]: unknown;
}

export function isBaselineOrUserCoord(coord: unknown): boolean {
    if (coord === 0 || coord === '0' || coord === '0.0' || coord === '0.0.0' || coord === '0-0') {
        return true;
    }
    if (typeof coord !== 'string') return false;
    const norm = coord.trim().toLowerCase();
    return norm === '0.0' || norm === '0.0.0' || norm === '0-0' || norm === '0' || norm === 'baseline' || norm === 'user';
}

function parseCastTimelineCoord(coord: unknown): { sequence: number; scene: number } {
    if (coord === null || coord === undefined) return { sequence: 1, scene: 1 };
    if (isBaselineOrUserCoord(coord)) return { sequence: 0, scene: 0 };
    if (typeof coord === 'number') return { sequence: 1, scene: coord || 1 };

    if (typeof coord === 'object') {
        const obj = coord as Record<string, unknown>;
        const rawSeq = obj.sequence ?? obj.seq ?? obj.valid_from_sequence ?? obj.parent_sequence;
        const rawScn = obj.scene ?? obj.scn ?? obj.valid_from_scene;
        const seq = typeof rawSeq === 'number' ? rawSeq : Number(rawSeq);
        const scn = typeof rawScn === 'number' ? rawScn : Number(rawScn);
        if (Number.isFinite(seq) || Number.isFinite(scn)) {
            const finalSeq = Number.isFinite(seq) ? seq : 1;
            const finalScn = Number.isFinite(scn) ? scn : 1;
            if (finalSeq === 0 && finalScn === 0) return { sequence: 0, scene: 0 };
            return { sequence: finalSeq || 1, scene: finalScn || 1 };
        }
        if (obj.number !== undefined || obj.id !== undefined) {
            return parseCastTimelineCoord(obj.number ?? obj.id);
        }
        return { sequence: 1, scene: 1 };
    }

    const str = String(coord).trim();
    const seqSceneMatch = str.match(/(?:(?:Seq|Sequence)\s*(\d+)[,\s]+)?(?:Scene\s*)?(\d+)\.(\d+)/i);
    if (seqSceneMatch) {
        const seq = parseInt(seqSceneMatch[2], 10);
        const scn = parseInt(seqSceneMatch[3], 10);
        if (seq === 0 && scn === 0) return { sequence: 0, scene: 0 };
        return { sequence: Number.isNaN(seq) ? 1 : seq, scene: Number.isNaN(scn) ? 1 : scn };
    }

    const seqAndSceneMatch = str.match(/(?:Seq|Sequence)\s*(\d+)[,\s]+Scene\s*(\d+)/i);
    if (seqAndSceneMatch) {
        return {
            sequence: parseInt(seqAndSceneMatch[1], 10) || 1,
            scene: parseInt(seqAndSceneMatch[2], 10) || 1
        };
    }

    const hyphenMatch = str.match(/^(?:scene[-_\s]*)?(\d+)[-_](\d+)$/i);
    if (hyphenMatch) {
        const seq = parseInt(hyphenMatch[1], 10);
        const scn = parseInt(hyphenMatch[2], 10);
        if (seq === 0 && scn === 0) return { sequence: 0, scene: 0 };
        return { sequence: seq || 1, scene: scn || 1 };
    }

    const sceneOnlyMatch = str.match(/^(?:Scene\s*)?(\d+)$/i);
    if (sceneOnlyMatch) {
        return { sequence: 1, scene: parseInt(sceneOnlyMatch[1], 10) || 1 };
    }

    return { sequence: 1, scene: 1 };
}

export function compareCastTimelineCoords(
    coordA: unknown,
    coordB: unknown,
    storyState?: CastTimelineStoryState
): -1 | 0 | 1 {
    void storyState;
    const a = parseCastTimelineCoord(coordA);
    const b = parseCastTimelineCoord(coordB);
    if (a.sequence !== b.sequence) return a.sequence < b.sequence ? -1 : 1;
    if (a.scene !== b.scene) return a.scene < b.scene ? -1 : 1;
    return 0;
}

/** Marks the line that stands for a character's older, condensed story events. */
export const EVENTS_DIGEST_PREFIX = '[So far]: ';
const EVENTS_DIGEST_LINE = /^\s*\[So far\]:/i;

/** The digest on `details`, when it is well formed. */
export function eventsDigestOf(details: CastDetails | undefined | null): CastEventsDigest | undefined {
    const d = details?.story_events_digest;
    if (!d || typeof d !== 'object') return undefined;
    if (typeof d.text !== 'string' || !d.text.trim() || typeof d.through !== 'string') return undefined;
    return d;
}

export function parseLegacyTimelineLines(
    raw: string | undefined | null,
    field: CastTimelineField
): { baseline: string; legacyEntries: string[] } {
    if (typeof raw !== 'string' || !raw.trim()) {
        return { baseline: '', legacyEntries: [] };
    }

    const markerRegex = field === 'history' ? /^\s*\[New\]:\s*(.*)$/i : /^\s*-\s+(.*)$/;
    const baselineLines: string[] = [];
    const legacyEntries: string[] = [];

    for (const line of raw.split(/\r?\n/)) {
        // The digest line is rendered from `story_events_digest`, so it is neither baseline nor an entry.
        if (field === 'story_events' && EVENTS_DIGEST_LINE.test(line)) continue;
        const match = markerRegex.exec(line);
        if (match) {
            const entryText = match[1].trim();
            if (entryText) {
                legacyEntries.push(entryText);
            }
        } else {
            baselineLines.push(line);
        }
    }

    return {
        baseline: baselineLines.join('\n').trim(),
        legacyEntries
    };
}

function isDuplicateTimelineText(
    candidate: string,
    baseline: string,
    existingEntries: ReadonlyArray<CastTimelineEntry>
): boolean {
    const trimmed = candidate.trim();
    if (!trimmed) return true;
    if (baseline && baseline.includes(trimmed)) return true;
    return existingEntries.some((entry) => entry.text.trim() === trimmed);
}

export function deduplicateLegacyEntries(baseline: string, legacyLines: ReadonlyArray<string>): CastTimelineEntry[] {
    const entries: CastTimelineEntry[] = [];
    for (const line of legacyLines) {
        const trimmed = line.trim();
        if (!trimmed || isDuplicateTimelineText(trimmed, baseline, entries)) continue;
        entries.push({ coord: '0.0', text: trimmed, source: 'init' });
    }
    return entries;
}

/**
 * Splits baseline prose from legacy `[New]: ...` (history) or `- ...` (story_events)
 * marker lines without dropping any baseline backstory.
 */
export const extractBaselineText = (
    raw: string | undefined | null,
    field: CastTimelineField
): string => parseLegacyTimelineLines(raw, field).baseline;

/**
 * Renders a `details.history` or `details.story_events` string from baseline prose
 * and coordinate-ordered `CastTimelineEntry` items.
 */
export const renderCastTimelineText = (
    baseline: string,
    entries: ReadonlyArray<CastTimelineEntry>,
    field: CastTimelineField,
    digest?: CastEventsDigest
): string => {
    const cleanBase = typeof baseline === 'string' ? baseline.trim() : '';
    const prefix = field === 'history' ? '[New]: ' : '- ';
    const useDigest = field === 'story_events' ? digest : undefined;
    const sorted = [...entries]
        .filter((e) => typeof e.text === 'string' && e.text.trim().length > 0)
        // Events the digest already stands for are kept in the entries but not listed again.
        .filter(
            (e) =>
                !useDigest ||
                isBaselineOrUserCoord(e.coord) ||
                compareCastTimelineCoords(e.coord, useDigest.through) > 0
        )
        .sort((a, b) => compareCastTimelineCoords(a.coord, b.coord));

    const lines = sorted.map((e) => `${prefix}${e.text.trim()}`);
    if (useDigest) lines.unshift(`${EVENTS_DIGEST_PREFIX}${useDigest.text.trim()}`);
    if (cleanBase && lines.length > 0) return `${cleanBase}\n${lines.join('\n')}`;
    if (cleanBase) return cleanBase;
    return lines.join('\n');
};

/**
 * Inserts or replaces a coordinate-scoped timeline entry on `details.history_entries`
 * or `details.story_event_entries`, backfills legacy marker lines if uninitialized,
 * deduplicates against baseline/earlier entries, and re-renders the flat text field.
 */
export const upsertCastTimelineEntry = (
    details: CastDetails | undefined,
    field: CastTimelineField,
    coord: string,
    text: string,
    source?: CastTimelineEntry['source']
): CastDetails => {
    const nextDetails: CastDetails = { ...(details || {}) };
    const trimmedText = typeof text === 'string' ? text.trim() : '';
    if (!trimmedText) return nextDetails;

    const entriesKey = field === 'history' ? 'history_entries' : 'story_event_entries';
    const rawText = typeof nextDetails[field] === 'string' ? (nextDetails[field] as string) : '';
    const { baseline, legacyEntries } = parseLegacyTimelineLines(rawText, field);

    let entries: CastTimelineEntry[];
    if (Array.isArray(nextDetails[entriesKey])) {
        entries = (nextDetails[entriesKey] as CastTimelineEntry[]).map((e) => ({ ...e }));
    } else {
        entries = deduplicateLegacyEntries(baseline, legacyEntries);
    }

    const trimmedCoord = String(coord || '0.0').trim() || '0.0';
    const isTargetBaselineOrUser = isBaselineOrUserCoord(trimmedCoord);

    // Replace any existing entry at the exact same coordinate (keeping '0.0' and 'user' distinct)
    entries = entries.filter((existing) => {
        const existingCoord = String(existing.coord || '').trim();
        if (existingCoord.toLowerCase() === trimmedCoord.toLowerCase()) {
            return false;
        }
        if (!isTargetBaselineOrUser && !isBaselineOrUserCoord(existingCoord)) {
            return compareCastTimelineCoords(existingCoord, trimmedCoord) !== 0;
        }
        return true;
    });

    if (!isDuplicateTimelineText(trimmedText, baseline, entries)) {
        entries.push({
            coord: trimmedCoord,
            text: trimmedText,
            ...(source ? { source } : {})
        });
    }

    entries.sort((a, b) => compareCastTimelineCoords(a.coord, b.coord));

    // An event written inside the span the digest covers (a rewritten scene) makes the digest stale.
    const digest = eventsDigestOf(nextDetails);
    if (
        field === 'story_events' &&
        digest &&
        !isTargetBaselineOrUser &&
        compareCastTimelineCoords(trimmedCoord, digest.through) <= 0
    ) {
        delete nextDetails.story_events_digest;
    }

    nextDetails[entriesKey] = entries;
    nextDetails[field] = renderCastTimelineText(baseline, entries, field, eventsDigestOf(nextDetails));
    return nextDetails;
};

/**
 * Filters `CastTimelineEntry` items up to `targetCoord` (inclusive),
 * always preserving `'0.0'` and `'user'` baseline entries.
 */
export const filterCastEntriesUpToCoord = (
    entries: ReadonlyArray<CastTimelineEntry> | undefined,
    targetCoord: unknown,
    storyState?: CastTimelineStoryState
): CastTimelineEntry[] => {
    if (!Array.isArray(entries)) return [];
    return entries
        .filter((entry) => {
            if (isBaselineOrUserCoord(entry.coord)) return true;
            return compareCastTimelineCoords(entry.coord, targetCoord, storyState) <= 0;
        })
        .map((entry) => ({ ...entry }));
};

/**
 * Immutably rolls back a `CastMember`'s `history_entries` and `story_event_entries`
 * to `targetCoord` (inclusive) and re-renders `details.history` / `details.story_events`
 * while preserving baseline backstory verbatim.
 */
export const rollbackCastTimelineToCoord = (
    char: CastMember,
    targetCoord: unknown,
    storyState?: CastTimelineStoryState
): CastMember => {
    if (!char.details) return { ...char };

    const nextDetails: CastDetails = { ...char.details };

    if (Array.isArray(nextDetails.history_entries)) {
        const baselineHistory = extractBaselineText(nextDetails.history, 'history');
        const filteredHistory = filterCastEntriesUpToCoord(
            nextDetails.history_entries,
            targetCoord,
            storyState
        );
        nextDetails.history_entries = filteredHistory;
        nextDetails.history = renderCastTimelineText(baselineHistory, filteredHistory, 'history');
    }

    if (Array.isArray(nextDetails.story_event_entries)) {
        const baselineEvents = extractBaselineText(nextDetails.story_events, 'story_events');
        const filteredEvents = filterCastEntriesUpToCoord(
            nextDetails.story_event_entries,
            targetCoord,
            storyState
        );
        nextDetails.story_event_entries = filteredEvents;
        // Rolling back to before the digest's last event drops it; the events it stood for return.
        const digest = eventsDigestOf(nextDetails);
        if (digest && compareCastTimelineCoords(digest.through, targetCoord, storyState) > 0) {
            delete nextDetails.story_events_digest;
        }
        nextDetails.story_events = renderCastTimelineText(
            baselineEvents,
            filteredEvents,
            'story_events',
            eventsDigestOf(nextDetails)
        );
    }

    return {
        ...char,
        details: nextDetails
    };
};

/**
 * Removes timeline entries strictly matching `targetCoord` (for idempotent single-scene
 * rewrite without discarding later scenes). Always preserves `'0.0'` and `'user'` entries.
 */
export const removeCastTimelineEntriesAtCoord = (
    char: CastMember,
    targetCoord: unknown,
    storyState?: CastTimelineStoryState
): CastMember => {
    if (!char.details || isBaselineOrUserCoord(targetCoord)) return { ...char };
    const nextDetails: CastDetails = { ...char.details };
    const matchesTarget = (entryCoord: unknown): boolean =>
        !isBaselineOrUserCoord(entryCoord) &&
        compareCastTimelineCoords(entryCoord, targetCoord, storyState) === 0;

    if (Array.isArray(nextDetails.history_entries)) {
        const baselineHistory = extractBaselineText(nextDetails.history, 'history');
        const filteredHistory = nextDetails.history_entries
            .filter((entry) => !matchesTarget(entry.coord))
            .map((entry) => ({ ...entry }));
        nextDetails.history_entries = filteredHistory;
        nextDetails.history = renderCastTimelineText(baselineHistory, filteredHistory, 'history');
    }

    if (Array.isArray(nextDetails.story_event_entries)) {
        const baselineEvents = extractBaselineText(nextDetails.story_events, 'story_events');
        const filteredEvents = nextDetails.story_event_entries
            .filter((entry) => !matchesTarget(entry.coord))
            .map((entry) => ({ ...entry }));
        nextDetails.story_event_entries = filteredEvents;
        const digest = eventsDigestOf(nextDetails);
        if (digest && compareCastTimelineCoords(digest.through, targetCoord, storyState) >= 0) {
            delete nextDetails.story_events_digest;
        }
        nextDetails.story_events = renderCastTimelineText(
            baselineEvents,
            filteredEvents,
            'story_events',
            eventsDigestOf(nextDetails)
        );
    }

    return {
        ...char,
        details: nextDetails
    };
};
