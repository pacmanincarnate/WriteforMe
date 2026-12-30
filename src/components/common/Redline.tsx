/**
 * @module components/common/Redline
 * One text as it was and as it is: the words that go struck through, the words that come marked.
 * Where little is kept, the old text is read first and the new text after it.
 */

import { Fragment } from 'react';
import { passageDiff, type PassageDiffPart } from '@/domain/editing';

/** Emphasis marks are kept in the story but only get in the way of comparing words. */
export const plainWords = (text: string): string => text.replace(/\*\*|__/g, '');

/** A number or a few words: read side by side on one line. */
const ONE_LINE = 48;

/** Changed words in running text. Struck words that run straight into the new ones get a space. */
export function RedlineParts({ parts }: { parts: PassageDiffPart[] }) {
    return parts.map((part, at) => {
        if (part.kind === 'added') {
            return (
                <ins key={at} className="passage-added">
                    {part.text}
                </ins>
            );
        }
        if (part.kind !== 'cut') return part.text;
        return (
            <Fragment key={at}>
                <del className="passage-cut">{part.text}</del>
                {parts[at + 1]?.kind === 'added' && !/\s$/.test(part.text) && ' '}
            </Fragment>
        );
    });
}

export function Redline({ before, after }: { before: string; after: string }) {
    if (before && after && before.length + after.length <= ONE_LINE) {
        return (
            <p>
                <del className="passage-cut">{plainWords(before)}</del> → <ins className="passage-added">{plainWords(after)}</ins>
            </p>
        );
    }
    const parts = before && after ? passageDiff(plainWords(before), plainWords(after)) : null;
    if (parts) {
        return (
            <p className="whitespace-pre-line">
                <RedlineParts parts={parts} />
            </p>
        );
    }
    return (
        <>
            {before && (
                <p className="whitespace-pre-line">
                    <del className="passage-cut">{plainWords(before)}</del>
                </p>
            )}
            {after && (
                <p className="whitespace-pre-line">
                    <ins className="passage-added">{plainWords(after)}</ins>
                </p>
            )}
        </>
    );
}
