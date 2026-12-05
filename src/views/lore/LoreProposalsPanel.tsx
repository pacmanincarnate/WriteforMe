/**
 * @module views/lore/LoreProposalsPanel
 * The lore the model wants to add, waiting for the author: approve an item to make it canon (it
 * is indexed like any other lore), or dismiss it. Shown on the Lore page only while something is
 * waiting. The switch in its header is the same option as Settings, Pipeline, "Auto-Approve New
 * Lore": turning it on adds everything that waits and stops holding new facts back.
 */

import React, { useState } from 'react';
import { Switch } from '@/components/common';
import { AUTO_APPROVE_LORE_LABEL } from '@/config';
import {
    loreItemFromProposal,
    loreProposals,
    withoutLoreProposals,
    type LoreProposal,
    type LoreProposalStory
} from '@/domain/lore';
import { useFeatureOptionsStore } from '@/stores';

export interface LoreProposalsPanelProps<
    TStory extends LoreProposalStory,
    TItem extends { topic?: unknown; detail?: unknown }
> {
    story: TStory;
    setStory: (updater: (prev: TStory) => TStory) => unknown;
    /** Indexes one lore item and returns it as stored (or nothing, when it could not be indexed). */
    ingestLore: (item: TItem) => Promise<TItem | null | undefined>;
    showToast: (msg: string, type?: string) => void;
}

const button =
    'text-xs px-3 py-1 min-h-11 sm:min-h-0 rounded-lg border border-edge-strong text-ink-700 hover:bg-wash cursor-pointer disabled:opacity-50';

export function LoreProposalsPanel<
    TStory extends LoreProposalStory,
    TItem extends { topic?: unknown; detail?: unknown }
>({ story, setStory, ingestLore, showToast }: LoreProposalsPanelProps<TStory, TItem>) {
    const [busy, setBusy] = useState(false);
    const autoApprove = useFeatureOptionsStore((s) => !s.options.reviewNewLore);
    const setOption = useFeatureOptionsStore((s) => s.setOption);
    const waiting = loreProposals(story);
    if (waiting.length === 0) return null;

    /** Adds the proposals to the lore, one at a time. False when one failed and the rest still wait. */
    const approve = async (proposals: LoreProposal[]): Promise<boolean> => {
        setBusy(true);
        let added = 0;
        try {
            for (const proposal of proposals) {
                const item = loreItemFromProposal(proposal) as unknown as TItem;
                const processed = await ingestLore(item);
                setStory((prev) => ({
                    ...withoutLoreProposals(prev, [proposal.id]),
                    lore: [...((prev.lore as unknown[]) || []), processed || item]
                }));
                added += 1;
            }
            showToast(`Added ${added} lore item${added === 1 ? '' : 's'} to the story.`, 'success');
            return true;
        } catch (err) {
            showToast(
                `Added ${added} of ${proposals.length}; the rest are still waiting. ${err instanceof Error ? err.message : String(err)}`,
                'error'
            );
            return false;
        } finally {
            setBusy(false);
        }
    };

    const dismiss = (ids?: string[]): void => {
        setStory((prev) => withoutLoreProposals(prev, ids));
    };

    const toggleAutoApprove = (): void => {
        setOption('reviewNewLore', autoApprove);
        if (autoApprove) return;
        // Turning it on adds what waits. If that fails, review stays on so the switch tells the truth.
        void approve(waiting).then((done) => {
            if (!done) setOption('reviewNewLore', true);
        });
    };

    return (
        <div
            className="bg-surface p-5 rounded-2xl border border-gold-edge shadow-sm space-y-3"
            data-testid="lore-proposals"
        >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink-900 font-serif">
                    Proposed by the model ({waiting.length})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={busy} onClick={() => dismiss()} className={button}>
                        Dismiss All
                    </button>
                    <button type="button" disabled={busy} onClick={() => void approve(waiting)} className={button}>
                        Approve All
                    </button>
                    <label className="flex items-center justify-between gap-2 w-full min-h-11 sm:w-auto sm:min-h-0 sm:justify-start sm:ml-2 text-xs text-ink-700 cursor-pointer">
                        {AUTO_APPROVE_LORE_LABEL}
                        <Switch
                            checked={autoApprove}
                            onChange={toggleAutoApprove}
                            name={AUTO_APPROVE_LORE_LABEL}
                            disabled={busy}
                        />
                    </label>
                </div>
            </div>
            <ul className="space-y-2">
                {waiting.map((proposal) => (
                    <li key={proposal.id} className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                        <div className="flex items-start justify-between gap-3">
                            <span className="text-xs font-bold text-ink-900">{proposal.topic}</span>
                            <span className="text-[0.625rem] font-mono text-ink-500 shrink-0">
                                Act {proposal.act}, Scene {proposal.scene}
                            </span>
                        </div>
                        <p className="text-xs text-ink-700 whitespace-pre-wrap">{proposal.detail}</p>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => dismiss([proposal.id])}
                                className={button}
                                aria-label={`Dismiss ${proposal.topic}`}
                            >
                                Dismiss
                            </button>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void approve([proposal])}
                                className={`${button} font-bold`}
                                aria-label={`Approve ${proposal.topic}`}
                            >
                                Approve
                            </button>
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
}
