/**
 * @module domain/cast/eventsDigest
 * Condensing a character's story events. The Archivist adds a line per scene a character is in, so
 * a lead's "Current Status & Arc" grows by a line a scene for the whole book. Every
 * `CAST_DIGEST.every` new events, the older ones are folded into one short standing summary; the
 * events themselves are kept, so rolling the story back still works. See docs/CHARACTER_HISTORY.md.
 */

import { CAST_DIGEST } from '@/config';
import type { CastDetails, CastEventsDigest, CastMember, CastTimelineEntry } from '@/types';
import {
    compareCastTimelineCoords,
    eventsDigestOf,
    extractBaselineText,
    isBaselineOrUserCoord,
    renderCastTimelineText
} from './canonicalCast';

/** Scene-written story events the digest does not cover yet, oldest first. */
export function undigestedEvents(details: CastDetails | undefined | null): CastTimelineEntry[] {
    const entries = Array.isArray(details?.story_event_entries) ? details.story_event_entries : [];
    const digest = eventsDigestOf(details);
    return entries
        .filter((e) => typeof e.text === 'string' && e.text.trim() && !isBaselineOrUserCoord(e.coord))
        .filter((e) => !digest || compareCastTimelineCoords(e.coord, digest.through) > 0)
        .sort((a, b) => compareCastTimelineCoords(a.coord, b.coord));
}

/** Names of the characters whose events are due for condensing, most overdue first. */
export function castDueForDigest(
    cast: ReadonlyArray<CastMember> | undefined | null,
    max: number = CAST_DIGEST.perScene
): string[] {
    return (Array.isArray(cast) ? cast : [])
        .map((c) => ({ name: c?.name || '', count: undigestedEvents(c?.details).length }))
        .filter((c) => c.name && c.count >= CAST_DIGEST.every)
        .sort((a, b) => b.count - a.count)
        .slice(0, max)
        .map((c) => c.name);
}

/**
 * Folds `covered` (the events `text` was written from) into the digest and re-renders
 * `details.story_events`. Returns `details` unchanged when those events are no longer the
 * undigested ones: the story moved on while the model was writing.
 */
export function applyEventsDigest(
    details: CastDetails | undefined,
    text: string,
    covered: ReadonlyArray<CastTimelineEntry>
): CastDetails | undefined {
    const clean = text.trim();
    const last = covered[covered.length - 1];
    if (!details || !clean || !last) return details;
    const pending = undigestedEvents(details);
    if (covered.some((e, i) => pending[i]?.coord !== e.coord || pending[i]?.text !== e.text)) return details;

    const digest: CastEventsDigest = {
        text: clean,
        through: last.coord,
        count: (eventsDigestOf(details)?.count ?? 0) + covered.length
    };
    return {
        ...details,
        story_events_digest: digest,
        story_events: renderCastTimelineText(
            extractBaselineText(details.story_events, 'story_events'),
            details.story_event_entries ?? [],
            'story_events',
            digest
        )
    };
}

/** The digest to show when the story is read as of `coord`: none if it reaches past that point. */
export function eventsDigestAt(details: CastDetails | undefined | null, coord: unknown): CastEventsDigest | undefined {
    const digest = eventsDigestOf(details);
    return digest && compareCastTimelineCoords(digest.through, coord) <= 0 ? digest : undefined;
}
