/**
 * @module domain/prompt/sharedPrefix
 * Finds the cache point for prompts whose builder did not mark one. A step that runs again
 * within a few minutes (a retry with a note added at the end, a second pass, the next item of
 * a loop) usually starts with the same text as last time. This remembers each step's last
 * prompt, and from the second call on reports where the shared start ends, so the dispatcher
 * can ask the provider to cache it: written on the second call, read back from the third.
 *
 * A provider reads a cached start only when this call marks the exact place the last call
 * marked. A start that grows with every call (the story so far) therefore gets two points:
 * the last call's point, which is read, and the new end of the shared start, which is written
 * for the next call to read.
 *
 * Nothing is marked on a step's first call, so a prompt that is sent once never pays the
 * provider's extra charge for writing a cache entry.
 */

/** A shared start shorter than this (about a thousand tokens) is not worth a cache entry. */
export const SHARED_PREFIX_MIN_CHARS = 4000;
/** Providers drop a cached start that has not been read for five minutes. */
export const SHARED_PREFIX_WINDOW_MS = 5 * 60 * 1000;
const REMEMBERED_STEPS = 64;

interface Remembered {
    prompt: string;
    /** Every point the last call marked, the builder's own mark included. */
    points: number[];
    at: number;
}

const remembered = new Map<string, Remembered>();

/** How many characters two strings share from their start. */
export function commonPrefixLength(a: string, b: string): number {
    const limit = Math.min(a.length, b.length);
    let i = 0;
    while (i < limit && a.charCodeAt(i) === b.charCodeAt(i)) i++;
    return i;
}

/**
 * The points to mark inside the start this prompt shares with the step's last prompt, in
 * order; empty when the step has not run in the last five minutes or shares too little.
 *
 * First the furthest point the last call marked that still fits: the provider has that start
 * cached and reads it back. Then the end of the shared start, when it reaches well past the
 * first point, so the next call can read that much more. A new point sits just after a line
 * break, so the prompt is never cut inside a word or a tag.
 *
 * `markedIndex` is the builder's own mark, if the prompt has one. It is sent as well, so the
 * points returned all sit before it, and it is remembered with them.
 */
export function sharedPrefixPoints(
    stepKey: string,
    prompt: string,
    markedIndex: number | null = null,
    now: number = Date.now()
): number[] {
    const previous = remembered.get(stepKey);
    const end = markedIndex ?? prompt.length;
    const points: number[] = [];

    if (previous && now - previous.at <= SHARED_PREFIX_WINDOW_MS) {
        const shared = commonPrefixLength(previous.prompt, prompt);
        const read = Math.max(0, ...previous.points.filter((point) => point <= shared && point < end));
        if (read > 0) points.push(read);
        const lineEnd = prompt.lastIndexOf('\n', shared - 1) + 1;
        if (lineEnd < end && lineEnd - read >= SHARED_PREFIX_MIN_CHARS) points.push(lineEnd);
    }

    remembered.delete(stepKey);
    remembered.set(stepKey, { prompt, points: markedIndex === null ? points : [...points, markedIndex], at: now });
    if (remembered.size > REMEMBERED_STEPS) {
        const oldest = remembered.keys().next().value;
        if (oldest !== undefined) remembered.delete(oldest);
    }
    return points;
}

export function forgetSharedPrefixes(): void {
    remembered.clear();
}
