/**
 * @module views/relationships/RelationshipList
 * The grid as a list, one group per character, for narrow screens and long feelings. Where there
 * is no room for the pair's card beside it, the card opens under its row.
 */

import { useState } from 'react';
import { relationshipKey, type RelationshipPair } from '@/domain/story';
import { RelationshipFace } from './RelationshipFace';
import type { RelationshipPickerProps } from './relationshipsTypes';

export function RelationshipList({
    cast,
    relationships,
    portraits,
    shown,
    onPick,
    detailsOf
}: RelationshipPickerProps) {
    const [isFolded, setIsFolded] = useState(false);
    const pick = (row: HTMLElement, pair: RelationshipPair, isShown: boolean) => {
        setIsFolded(isShown && !isFolded);
        if (isShown) return;
        onPick(pair);
        // The card that closes may have been above this row and taken it off the screen.
        requestAnimationFrame(() => row.scrollIntoView?.({ block: 'nearest' }));
    };
    return (
        <div className="p-4 sm:p-5 space-y-5">
            {cast.map((from) => (
                <section key={from.name} className="space-y-2">
                    <h3 className="text-sm font-bold font-serif text-ink-900 break-words">
                        {from.name} sees…
                    </h3>
                    <div className="border border-edge rounded-xl overflow-hidden divide-y divide-edge">
                        {cast
                            .filter((to) => to.name !== from.name)
                            .map((to) => {
                                const pair = { from: from.name, to: to.name };
                                const feeling = relationships[relationshipKey(pair)]?.current;
                                const isShown = shown?.from === pair.from && shown.to === pair.to;
                                return (
                                    <div
                                        key={to.name}
                                        className={
                                            isShown
                                                ? 'bg-gold-tint ring-1 ring-inset ring-gold rounded-xl'
                                                : ''
                                        }
                                    >
                                        <button
                                            type="button"
                                            onClick={(event) => pick(event.currentTarget, pair, isShown)}
                                            aria-pressed={feeling ? isShown : undefined}
                                            aria-label={`${pair.from} about ${pair.to}: ${feeling || 'add a feeling'}`}
                                            className="scroll-mt-40 w-full flex items-center gap-3 p-3 text-left hover:bg-wash rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold-ink"
                                        >
                                            <RelationshipFace member={to} portraits={portraits} />
                                            <span className="flex-1 min-w-0 text-sm break-words">
                                                <span className="block font-semibold text-ink-900">
                                                    {to.name}
                                                </span>
                                                {feeling && (
                                                    <span className="block text-ink-600">{feeling}</span>
                                                )}
                                            </span>
                                            {!feeling && (
                                                <span className="text-xs font-semibold text-gold-ink shrink-0">
                                                    Add
                                                </span>
                                            )}
                                        </button>
                                        {isShown && !isFolded && (
                                            <div className="lg:hidden">{detailsOf(pair, true)}</div>
                                        )}
                                    </div>
                                );
                            })}
                    </div>
                </section>
            ))}
        </div>
    );
}
