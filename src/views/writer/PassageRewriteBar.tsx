/**
 * @module views/writer/PassageRewriteBar
 * Sits under the inline editor: select a passage in the text box, say what you want (or nothing),
 * and only that passage is rewritten. The result lands in the box like typed text; Undo
 * takes it out again.
 */

import React, { useState } from 'react';
import { Loader2, PenTool, RotateCcw } from '@/components';
import type { PassageRewriteRequest, PassageRewriteResult } from '@/pipeline/passageRewritePipeline';
import { countWords } from '@/utils';

export interface PassageRewriteBarProps {
    seqIdx: number;
    sceneIdx: number;
    draft: string;
    setDraft: (text: string) => void;
    textareaRef: React.RefObject<HTMLTextAreaElement | null>;
    onRewrite: (request: PassageRewriteRequest) => Promise<PassageRewriteResult>;
    disabled?: boolean;
    /** True while a rewrite runs, so the text box can wait for it. */
    onBusyChange?: (isBusy: boolean) => void;
}

export const PassageRewriteBar: React.FC<PassageRewriteBarProps> = ({
    seqIdx,
    sceneIdx,
    draft,
    setDraft,
    textareaRef,
    onRewrite,
    disabled = false,
    onBusyChange
}) => {
    const [instruction, setInstruction] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [isError, setIsError] = useState(false);
    /** The draft before the last rewrite and the draft it produced, for Undo. */
    const [undo, setUndo] = useState<{ before: string; after: string } | null>(null);

    const run = async (): Promise<void> => {
        const box = textareaRef.current;
        if (!box || busy) return;
        const start = box.selectionStart ?? 0;
        const end = box.selectionEnd ?? 0;
        setBusy(true);
        onBusyChange?.(true);
        setMessage('');
        setIsError(false);
        try {
            const result = await onRewrite({ seqIdx, sceneIdx, text: draft, start, end, instruction });
            // The box was closed meanwhile; the one that may be open now holds other text.
            if (textareaRef.current !== box) return;
            if (!result.ok) {
                setIsError(true);
                setMessage(result.problem);
                return;
            }
            setUndo({ before: draft, after: result.text });
            setDraft(result.text);
            setMessage(
                `Rewrote ${countWords(result.original).toLocaleString()} words as ${countWords(result.rewrite).toLocaleString()}`
            );
            // Show what changed once the new text is in the box.
            setTimeout(() => {
                const current = textareaRef.current;
                if (!current) return;
                current.focus();
                current.setSelectionRange(result.start, result.end);
            }, 0);
        } finally {
            setBusy(false);
            onBusyChange?.(false);
        }
    };

    const canUndo = Boolean(undo && undo.after === draft);

    return (
        // Stays at the foot of the window while the scene is taller than it, so the selected passage
        // is still on screen while the note is typed.
        <div
            className="sticky bottom-3 z-10 border border-edge rounded-xl bg-inset p-3 space-y-2 shadow-sm"
            data-testid="passage-rewrite-bar"
        >
            <div className="flex flex-col sm:flex-row gap-2">
                <input
                    type="text"
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            void run();
                        }
                    }}
                    maxLength={600}
                    placeholder="Select a passage, then say how"
                    aria-label="How to rewrite the selected passage"
                    className="flex-1 min-w-0 min-h-11 md:min-h-0 px-3 py-1.5 rounded-lg border border-edge-strong bg-surface text-xs text-ink-900 outline-none focus:ring-1 focus:ring-gold-edge"
                />
                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => void run()}
                        disabled={busy || disabled}
                        className="px-3 py-1.5 min-h-11 md:min-h-0 rounded-lg text-xs font-bold bg-surface hover:bg-wash border border-edge-strong text-ink-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                        {busy ? <Loader2 size={12} className="animate-spin" /> : <PenTool size={12} />}
                        {busy ? 'Rewriting' : 'Rewrite'}
                    </button>
                    {canUndo && (
                        <button
                            type="button"
                            onClick={() => {
                                if (!undo) return;
                                setDraft(undo.before);
                                setUndo(null);
                                setMessage('Undone');
                                setIsError(false);
                            }}
                            className="px-3 py-1.5 min-h-11 md:min-h-0 rounded-lg text-xs font-bold border border-edge-strong text-ink-700 hover:bg-wash flex items-center gap-1.5 cursor-pointer"
                        >
                            <RotateCcw size={12} />
                            Undo
                        </button>
                    )}
                </div>
            </div>
            {message && (
                <p className={`text-xs ${isError ? 'text-blush-700' : 'text-ink-500'}`} role="status">
                    {message}
                </p>
            )}
        </div>
    );
};
