/**
 * @module domain/cast/castText
 * What is stored about a character, as a person reads it. The backstory and the story so far are
 * kept with marks that say where each line came from, and a fact nobody has found out yet holds a
 * stand-in, because the pipeline reads both. On a page they are plain text, or nothing.
 */

import { EVENTS_DIGEST_PREFIX } from './castTimeline';

/** The first line of a character's story so far, before anything has happened to them. */
const SETUP_LINE =
    /^(?:Identified in conceptual worldbuilding|Newly added to cast\.?|Introduced by the author\.|Newly introduced character\.|Spawned during .*)$/i;

/** What a character is given in place of a flaw or a desire that is not known. */
const STAND_IN =
    /^(?:unspecified(?: flaw| desire)?|unknown|none|n\/a|not (?:yet )?(?:revealed|stated|known|specified)(?: (?:in|by|during) .{1,40})?|defending their current comfort zone or safety habit|pursuing their personal goal within the story world)\.?$/i;

const BULLET = /^\s*(?:\[New\]:|[-•*])\s+/i;

/** The value of a short fact, or nothing if it only stands in for one. */
export function knownCastFact(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : '';
    return STAND_IN.test(text) || SETUP_LINE.test(text) ? '' : text;
}

/** A backstory or story so far without its marks: what was added later is a list of its own lines. */
export function castTextToRead(value: unknown): string {
    if (typeof value !== 'string') return '';
    return value
        .split(/\r?\n/)
        .filter((line) => !SETUP_LINE.test(line.trim()))
        .map((line) =>
            line.startsWith(EVENTS_DIGEST_PREFIX)
                ? line.slice(EVENTS_DIGEST_PREFIX.length)
                : line.replace(BULLET, '• ')
        )
        .join('\n')
        .trim();
}

/** The same text with its lists as Markdown lists. */
export const castTextAsMarkdown = (value: unknown): string =>
    castTextToRead(value)
        .replace(/^• /gm, '- ')
        // A paragraph that follows a list is part of its last item without a line between them.
        .replace(/^(- .*)\n(?=[^\n-])/gm, '$1\n\n');

/**
 * What to store when the author has written over a text read with `castTextToRead`. The setup line
 * stays, as it tells who was there from the start.
 */
export function castTextToStore(written: string, before: unknown): string {
    const first = typeof before === 'string' ? before.split(/\r?\n/, 1)[0].trim() : '';
    const text = castTextToRead(written);
    return SETUP_LINE.test(first) ? [first, text].filter(Boolean).join('\n') : text;
}
