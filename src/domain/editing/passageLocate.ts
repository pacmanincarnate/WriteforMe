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
