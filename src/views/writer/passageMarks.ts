/**
 * @module views/writer/passageMarks
 * Marks on the rendered scene for PassageSelectionPopover: the passage in hand while a panel is
 * open, and the new words once a change has been saved. Drawn with the CSS Custom Highlight API,
 * so the scene's own markup is never touched. Colours are in src/styles/reader-marks.css.
 */

import { locateRendered, passageChangedSpans } from '@/domain/editing';

/** `passage-target` is the selection being worked on; `passage-added` is what a saved change put in. */
export type PassageMark = 'passage-target' | 'passage-added';

export function setPassageMark(name: PassageMark, ranges: Range[] | null): void {
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined;
    if (!registry || typeof Highlight === 'undefined') return;
    if (ranges?.length) registry.set(name, new Highlight(...ranges));
    else registry.delete(name);
}

/** A change that has just been saved: the scene on each side of it and where the new words are. */
export interface LandedChange {
    before: string;
    after: string;
    /** The new passage in `after`. */
    start: number;
    end: number;
    /** What to mark in it (new words, or the seam where words came out), as offsets from `start`. */
    added: { start: number; end: number }[];
}

export function landedChange(before: string, start: number, end: number, replacement: string): LandedChange {
    return {
        before,
        after: before.slice(0, start) + replacement + before.slice(end),
        start,
        end: start + replacement.length,
        added: passageChangedSpans(before.slice(start, end), replacement)
    };
}

/** The rendered scene's text, and a way to turn offsets into it back into a DOM range. */
function renderedText(prose: HTMLElement): { rendered: string; range: (span: { start: number; end: number }) => Range } {
    const nodes: { node: Text; at: number }[] = [];
    let rendered = '';
    const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        nodes.push({ node: node as Text, at: rendered.length });
        rendered += node.nodeValue || '';
    }
    /** The text node holding rendered offset `at`; an end offset belongs to the node it closes. */
    const point = (at: number, closing: boolean): [Text, number] => {
        let i = nodes.length - 1;
        while (i > 0 && (closing ? nodes[i].at >= at : nodes[i].at > at)) i--;
        return [nodes[i].node, at - nodes[i].at];
    };
    const range = (span: { start: number; end: number }): Range => {
        const r = document.createRange();
        r.setStart(...point(span.start, false));
        r.setEnd(...point(span.end, true));
        return r;
    };
    return { rendered, range };
}

/**
 * The saved change as ranges in the rendered scene: the whole new passage, and the new words in
 * it. `null` when the passage cannot be found on the page (or nothing was left of it).
 */
export function landedRanges(prose: HTMLElement, change: LandedChange): { whole: Range; added: Range[] } | null {
    const { rendered, range } = renderedText(prose);
    const found = locateRendered(rendered, change.after, change.start, change.end, change.added);
    if (!found) return null;
    return { whole: range(found.whole), added: found.inner.map(range) };
}

/**
 * Spans of the stored scene `text` as ranges in the rendered scene, for the Edits switch. Each
 * is found on its own, so one that cannot be placed is left out and the rest still show.
 */
export function spanRanges(prose: HTMLElement, text: string, spans: { start: number; end: number }[]): Range[] {
    const { rendered, range } = renderedText(prose);
    return spans
        .map((span) => locateRendered(rendered, text, span.start, span.end)?.whole)
        .filter((span): span is { start: number; end: number } => Boolean(span))
        .map(range);
}
