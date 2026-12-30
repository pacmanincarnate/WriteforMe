/**
 * @module views/relationships/RelationshipGrid
 * The cast against itself: a row for who feels, a column for whom it is about.
 */

import type React from 'react';
import { relationshipKey } from '@/domain/story';
import { RelationshipFace } from './RelationshipFace';
import type { RelationshipPickerProps, RelationshipsViewProps } from './relationshipsTypes';

type RelationshipGridProps = Omit<RelationshipPickerProps, 'detailsOf'> & {
    scroll: RelationshipsViewProps['matrixScroll'];
    scrollRef: React.RefObject<HTMLDivElement>;
    onScroll: () => void;
};

const HEAD = 'p-3 text-xs font-bold text-ink-700 border-b border-edge-strong bg-inset font-serif';

export function RelationshipGrid({
    cast,
    relationships,
    portraits,
    shown,
    onPick,
    scroll,
    scrollRef,
    onScroll
}: RelationshipGridProps) {
    return (
        <div className="rel-matrix">
            <div
                ref={scrollRef}
                onScroll={onScroll}
                className="rel-matrix-scroll custom-scrollbar"
                data-overflow-ok="the matrix scrolls both ways under pinned names"
                tabIndex={0}
                role="region"
                aria-label="How each character sees the others"
            >
                <table>
                    <thead>
                        <tr>
                            <td className="bg-inset border-b border-edge-strong" />
                            {cast.map((to) => (
                                <th key={to.name} scope="col" className={`${HEAD} text-center`}>
                                    <div className="flex flex-col items-center gap-2">
                                        <RelationshipFace member={to} portraits={portraits} />
                                        <span className="line-clamp-2" title={to.name}>
                                            {to.name}
                                        </span>
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {cast.map((from) => (
                            <tr key={from.name}>
                                <th scope="row" className={`${HEAD} text-left`}>
                                    <span className="line-clamp-2" title={from.name}>
                                        {from.name}
                                    </span>
                                    <span className="font-sans font-normal text-ink-500">feels</span>
                                </th>
                                {cast.map((to) => {
                                    if (from.name === to.name) {
                                        return <td key={to.name} className="bg-inset border-b border-edge" />;
                                    }
                                    const pair = { from: from.name, to: to.name };
                                    const feeling = relationships[relationshipKey(pair)]?.current;
                                    const isShown = shown?.from === pair.from && shown.to === pair.to;
                                    return (
                                        <td key={to.name} className="p-0 h-px border-b border-edge">
                                            <button
                                                type="button"
                                                onClick={() => onPick(pair)}
                                                aria-pressed={feeling ? isShown : undefined}
                                                aria-label={`${pair.from} about ${pair.to}: ${feeling || 'add a feeling'}`}
                                                title={feeling}
                                                className={`w-full h-full min-h-[3.5rem] p-3 text-xs text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold-ink ${
                                                    isShown
                                                        ? 'bg-gold-tint text-ink-900 font-semibold ring-1 ring-inset ring-gold'
                                                        : feeling
                                                          ? 'text-ink-800 font-medium hover:bg-wash'
                                                          : 'text-ink-500 hover:bg-wash hover:text-gold-ink'
                                                }`}
                                            >
                                                <span className="line-clamp-2">{feeling || 'Add'}</span>
                                            </button>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div aria-hidden="true" className="rel-matrix-fade rel-matrix-fade-left" hidden={!scroll.left} />
            <div
                aria-hidden="true"
                className="rel-matrix-fade rel-matrix-fade-right"
                hidden={!scroll.right}
            />
        </div>
    );
}
