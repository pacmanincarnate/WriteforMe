/**
 * @module domain/editing/passageLocate
 * Finds a passage selected in the rendered scene in the scene's stored text. The rendered text
 * has no markdown marks and different white space, so both sides are compared with those taken
 * out, and the place in the stored text is read back from where each kept letter came from.
 */

/** Characters the rendered scene never shows as typed: white space, emphasis marks, soft hyphens. */
const UNRENDERED = /[\s*_\u00ad\u200b]/u;

function squash(text: string): { squashed: string; origin: number[] } {
    let squashed = '';
    const origin: number[] = [];
    for (let i = 0; i < text.length; i++) {
        if (UNRENDERED.test(text[i])) continue;
        squashed += text[i];
        origin.push(i);
    }
    return { squashed, origin };
}

/**
 * Where `selected` sits in `source`. `before` is the rendered text ahead of the selection; when
 * the same words appear more than once it picks the occurrence the reader actually selected.
 */
export function locatePassage(
    source: string,
    selected: string,
    before: string = ''
): { start: number; end: number } | null {
    const needle = squash(String(selected || '')).squashed;
    if (!needle) return null;
    const { squashed, origin } = squash(String(source || ''));
    const expected = squash(before).squashed.length;

    let best = -1;
    for (let at = squashed.indexOf(needle); at !== -1; at = squashed.indexOf(needle, at + 1)) {
        if (best === -1 || Math.abs(at - expected) < Math.abs(best - expected)) best = at;
    }
    if (best === -1) return null;
    return { start: origin[best], end: origin[best + needle.length - 1] + 1 };
}

/**
 * The other direction: where stored characters [start, end) of `source` sit in the scene as
 * rendered, and with them any `inner` spans (offsets from `start`), so a change can be marked on
 * the page after it is saved. Offsets returned are into `rendered`. `null` when the passage
 * cannot be found there.
 */
export function locateRendered(
    rendered: string,
    source: string,
    start: number,
    end: number,
    inner: { start: number; end: number }[] = []
): { whole: { start: number; end: number }; inner: { start: number; end: number }[] } | null {
    const passage = String(source || '').slice(start, end);
    const needle = squash(passage);
    if (!needle.squashed) return null;
    const page = squash(String(rendered || ''));
    const expected = squash(source.slice(0, start)).squashed.length;

    let best = -1;
    for (let at = page.squashed.indexOf(needle.squashed); at !== -1; at = page.squashed.indexOf(needle.squashed, at + 1)) {
        if (best === -1 || Math.abs(at - expected) < Math.abs(best - expected)) best = at;
    }
    if (best === -1) return null;

    /** Kept characters of the passage that come before stored offset `at` within it. */
    const keptBefore = (at: number): number => {
        let count = 0;
        while (count < needle.origin.length && needle.origin[count] < at) count++;
        return count;
    };
    const span = (from: number, to: number): { start: number; end: number } | null =>
        to > from ? { start: page.origin[best + from], end: page.origin[best + to - 1] + 1 } : null;

    const whole = span(0, needle.squashed.length);
    if (!whole) return null;
    return {
        whole,
        inner: inner
            .map((s) => span(keptBefore(s.start), keptBefore(s.end)))
            .filter((s): s is { start: number; end: number } => s !== null)
    };
}
