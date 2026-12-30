/**
 * @module hooks/readerScrollTarget
 * Where scroll mode goes for a chapter or scene. Only text is on the page there, so a place
 * without any leads to the end of the text, which says that the rest is not written yet.
 */

export const READER_TEXT_END_ID = 'reader-text-end';

export function readerScrollTarget(seqIdx: number, sceneIdx?: number): HTMLElement | null {
    const scene =
        sceneIdx === undefined ? null : document.getElementById(`reader-scene-${seqIdx}-${sceneIdx}`);
    return (
        scene ||
        document.getElementById(`reader-chapter-${seqIdx}`) ||
        document.getElementById(READER_TEXT_END_ID)
    );
}
