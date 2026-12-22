/**
 * @module views/writer/SecretLeakBanner
 * Inline scene warning shown when un-dismissed secret leaks survive auto-redaction or Flag mode.
 * Offers one-click Rewrite passage, Keep as intended, and Move reveal here actions.
 */

import React, { useState } from 'react';
import { AlertTriangle, Check, Loader2, Wand2 } from '@/components';
import {
    activeSecretLeaks,
    secretCoverStoryText,
    withSecretLeakDismissed,
    withSecretRevealMovedToSequence
} from '@/domain/story';
import { storyStore } from '@/services/storage';
import type { SecretEntry, SecretLeakRecord, Story } from '@/types';
import type { PassageRewriteRequest, PassageRewriteResult } from '@/pipeline/passageRewritePipeline';

export interface SecretLeakBannerProps {
    story: Story;
    proseEntry: Record<string, unknown> | null;
    proseText: string;
    writerBeatKey: string;
    selectedSequence: number;
    selectedScene: number;
    storyRef: React.MutableRefObject<Story>;
    setStory: React.Dispatch<React.SetStateAction<Story>>;
    handleRewritePassage?: (request: PassageRewriteRequest) => Promise<PassageRewriteResult>;
    onSaveProse: (text: string) => void;
    showToast: (message: string, type?: string) => void;
}

function locateQuoteRange(text: string, quote: string): { start: number; end: number } | null {
    const clean = quote.trim();
    if (!clean) return null;
    const exact = text.indexOf(clean);
    if (exact >= 0) return { start: exact, end: exact + clean.length };
    const lower = text.toLowerCase().indexOf(clean.toLowerCase());
    if (lower >= 0) return { start: lower, end: lower + clean.length };
    const pattern = clean
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+');
    const match = new RegExp(pattern, 'i').exec(text);
    return match ? { start: match.index, end: match.index + match[0].length } : null;
}

export const SecretLeakBanner: React.FC<SecretLeakBannerProps> = ({
    story,
    proseEntry,
    proseText,
    writerBeatKey,
    selectedSequence,
    selectedScene,
    storyRef,
    setStory,
    handleRewritePassage,
    onSaveProse,
    showToast
}) => {
    const [busyQuote, setBusyQuote] = useState<string | null>(null);
    const leaks = activeSecretLeaks(proseEntry);
    if (leaks.length === 0) return null;

    const persist = (updater: (prev: Story) => Story, notice: string): void => {
        setStory((prev) => {
            const next = updater(prev);
            storyRef.current = next;
            if (storyStore?.saveStory && next.id) {
                storyStore.saveStory(next.id, next).catch(console.warn);
            }
            return next;
        });
        showToast(notice, 'info');
    };

    const handleRewrite = async (leak: SecretLeakRecord): Promise<void> => {
        if (busyQuote || !handleRewritePassage) return;
        const range = locateQuoteRange(proseText, leak.quote);
        if (!range) {
            showToast('Could not locate that passage in the scene anymore. Dismiss or edit inline.', 'warning');
            return;
        }
        const sec = (Array.isArray(story.secret_vault) ? story.secret_vault : []).find(
            (item) => String((item as SecretEntry)?.id || '') === leak.secretId
        ) as SecretEntry | undefined;
        const cover = secretCoverStoryText(sec);
        const instruction =
            `Remove the premature secret spoiler without flattening voice or clues.` +
            `${leak.why ? ` Reason flagged: ${leak.why}.` : ''}` +
            `${cover ? ` Steer toward this cover explanation: ${cover}` : ''}`;

        setBusyQuote(leak.quote);
        try {
            const res = await handleRewritePassage({
                seqIdx: selectedSequence,
                sceneIdx: selectedScene,
                text: proseText,
                start: range.start,
                end: range.end,
                instruction
            });
            if (!res.ok) {
                showToast(res.problem || 'Could not rewrite the flagged passage.', 'warning');
                return;
            }
            onSaveProse(res.text);
        } finally {
            setBusyQuote(null);
        }
    };

    const handleDismiss = (leak: SecretLeakRecord): void => {
        persist(
            (prev) => withSecretLeakDismissed(prev, writerBeatKey, leak.quote),
            'Marked passage as intended.'
        );
    };

    const handleMoveReveal = (leak: SecretLeakRecord): void => {
        const targetSeq = selectedSequence + 1;
        const name = leak.secretTitle || leak.secretId || 'Secret';
        persist(
            (prev) => withSecretRevealMovedToSequence(prev, leak.secretId, targetSeq, writerBeatKey),
            `Moved "${name}" reveal to Sequence ${targetSeq}.`
        );
    };

    return (
        <div
            data-testid="writer-secret-leak-banner"
            className="mb-5 rounded-xl border border-gold-edge bg-surface px-4 py-3 space-y-3"
        >
            <div className="flex items-center gap-2 text-xs font-bold font-mono uppercase tracking-wider text-gold-ink">
                <AlertTriangle size={14} className="shrink-0" />
                <span>
                    {leaks.length === 1
                        ? 'Possible early secret reveal'
                        : `${leaks.length} possible early secret reveals`}
                </span>
            </div>
            <div className="space-y-3">
                {leaks.map((leak, idx) => {
                    const label = leak.secretTitle || leak.secretId || 'Secret';
                    const isBusy = busyQuote === leak.quote;
                    return (
                        <div
                            key={`${leak.secretId}-${idx}`}
                            className="rounded-lg border border-edge bg-inset p-3 space-y-2"
                        >
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
                                <span className="font-bold text-ink-900">{label}</span>
                                {leak.why && <span className="text-ink-500">{leak.why}</span>}
                            </div>
                            <blockquote className="border-l-2 border-gold-edge pl-3 text-xs font-serif text-ink-800 italic">
                                &ldquo;{leak.quote}&rdquo;
                            </blockquote>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                {handleRewritePassage && (
                                    <button
                                        type="button"
                                        disabled={Boolean(busyQuote)}
                                        onClick={() => {
                                            void handleRewrite(leak);
                                        }}
                                        className="px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold bg-btn hover:bg-btn-hover text-btn-ink flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-45"
                                    >
                                        {isBusy ? (
                                            <Loader2 size={12} className="animate-spin shrink-0" />
                                        ) : (
                                            <Wand2 size={12} className="shrink-0" />
                                        )}
                                        <span>Rewrite passage</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    disabled={Boolean(busyQuote)}
                                    onClick={() => handleDismiss(leak)}
                                    className="px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold bg-surface hover:bg-lift border border-edge-strong text-ink-800 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-45"
                                >
                                    <Check size={12} className="shrink-0" />
                                    <span>Keep as intended</span>
                                </button>
                                {leak.secretId && (
                                    <button
                                        type="button"
                                        disabled={Boolean(busyQuote)}
                                        onClick={() => handleMoveReveal(leak)}
                                        className="px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold bg-surface hover:bg-lift border border-edge-strong text-ink-800 transition-all cursor-pointer disabled:opacity-45"
                                    >
                                        Move reveal here (Seq {selectedSequence + 1})
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
