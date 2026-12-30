/**
 * @module components/cards/LoreCard
 * One fact about the world: its name, what is known of it, and a pencil that opens all of it.
 */

import React from 'react';
import { canonFacts, canonName } from '@/domain/memory/canonEntryText';
import type { CanonEntry } from '@/types';
import { parseMarkdown } from '@/utils';
import { CollapsibleProse } from '../common/CollapsibleProse';
import { EditButton } from '../common/EditButton';

export type LoreEntryItem = Partial<CanonEntry> & { detail?: string };

export interface LoreCardProps {
    lore: LoreEntryItem;
    onEdit?: () => void;
}

export const LoreCard = React.memo(function LoreCard({ lore, onEdit }: LoreCardProps) {
    const name = canonName(lore);
    const facts = canonFacts(lore);
    return (
        <article className="min-w-0 bg-surface rounded-2xl border border-edge p-5 shadow-sm space-y-2">
            <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-base font-serif text-ink-900 break-words">{name}</h3>
                    {facts.length > 0 && (
                        <p className="text-xs text-ink-500 break-words">{facts.join(' · ')}</p>
                    )}
                </div>
                {onEdit && (
                    <EditButton
                        title="fact"
                        about={name}
                        onSave={onEdit}
                        className="shrink-0 max-md:w-11 max-md:h-11 max-md:-my-3 max-md:-mr-3"
                    />
                )}
            </div>
            <CollapsibleProse
                className="prose max-w-none text-sm text-ink-700 font-serif [&_p]:!text-sm [&_p]:!leading-relaxed [&_p:last-child]:!mb-0"
                html={parseMarkdown(lore.statement ?? lore.detail ?? '')}
            />
        </article>
    );
});
