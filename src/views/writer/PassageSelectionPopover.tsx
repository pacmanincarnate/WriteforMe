/**
 * @module views/writer/PassageSelectionPopover
 * The scene as it is read, with one quiet addition: select some of it and a small menu offers
 * Edit (change those words by hand) or Rewrite (ask the model for that passage only, then keep
 * or discard what comes back, shown as a redline against the original). A saved change stays
 * marked in the scene with Undo under its paragraph until the scene is clicked again. Nothing
 * shows until text is selected. See docs/PASSAGE_REWRITE.md.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from '@/components';
import {
    PASSAGE_INSTRUCTION_MAX_CHARS,
    PASSAGE_MIN_CHARS,
    locatePassage,
    passageDiff,
    type PassageDiffPart
} from '@/domain/editing';
import type { PassageRewriteRequest, PassageRewriteResult } from '@/pipeline/passageRewritePipeline';
import { landedChange, landedRanges, setPassageMark, spanRanges, type LandedChange } from './passageMarks';

export interface PassageSelectionPopoverProps {
    seqIdx: number;
    sceneIdx: number;
    /** The scene's stored text; `html` is that text as rendered. */
    text: string;
    html: string;
    /** Stores the whole scene with the passage changed. */
    onSave: (nextText: string) => void;
    onRewrite?: (request: PassageRewriteRequest) => Promise<PassageRewriteResult>;
    /** True while a run is in flight: a rewrite would queue behind it, so it is not offered. */
    rewriteDisabled?: boolean;
    onDoubleClick?: () => void;
    /** Spans of `text` to keep marked as changed (the Edits switch), or nothing when it is off. */
    changes?: { start: number; end: number }[] | null;
}

/** The selected passage: where it is in the stored text and where it sits on the page. */
interface Target {
    start: number;
    end: number;
    top: number;
    bottom: number;
    centre: number;
    /** The text column, which a panel lines up with. */
    column: { left: number; width: number };
    /** The paragraph the selection ends in. A panel opens under it and pushes the rest down. */
    block: HTMLElement;
    blockBottom: number;
    range: Range;
}

type Stage =
    | { kind: 'menu' }
    | { kind: 'edit'; draft: string }
    | { kind: 'ask'; instruction: string; problem?: string }
    | { kind: 'busy'; instruction: string }
    /** `redline` is the rewrite against the original, or null when they share too little to read that way. */
    | { kind: 'result'; instruction: string; rewrite: string; redline: PassageDiffPart[] | null }
    /** A change was saved: its new words are marked in the scene and `before` puts the old ones back. */
    | { kind: 'kept'; before: string; added: Range[] };

const SETTLE_MS = 200;
/** Half the menu's width plus a margin, so it never leaves the column. */
const MENU_HALF_PX = 84;

const PROSE_CLASS =
    'prose prose-stone max-w-3xl mx-auto font-serif text-[1.125rem] leading-[1.85] text-ink-800 tracking-normal reader-prose select-text cursor-text';
/** Buttons are finger-sized where the pointer is a finger. */
const SIZE = { fine: 'px-3 py-1.5 text-xs', coarse: 'min-h-11 px-4 text-sm' };
const menuButton = 'font-semibold text-ink-800 hover:bg-wash cursor-pointer disabled:opacity-40 disabled:cursor-default';
const quietButton = 'rounded-lg font-semibold border border-edge-strong text-ink-700 hover:bg-wash cursor-pointer';
const mainButton =
    'rounded-lg font-bold border border-transparent bg-btn hover:bg-btn-hover text-btn-ink cursor-pointer disabled:bg-transparent disabled:border-edge disabled:text-ink-400 disabled:cursor-default';
/** Room left between the selected paragraph, the panel under it, and the next paragraph. */
const PANEL_GAP_PX = 12;

/** Where a range of the scene sits in the frame the menu and panels are placed in. */
function placed(
    wrap: HTMLElement,
    prose: HTMLElement,
    range: Range
): Omit<Target, 'start' | 'end'> | null {
    // A selection dragged past a paragraph's end reports an empty box at the start of the next
    // one, so only the boxes that hold text decide where the selection is.
    const boxes = [...range.getClientRects()].filter((r) => r.width > 0);
    const frame = wrap.getBoundingClientRect();
    const top = Math.min(...boxes.map((r) => r.top));
    const bottom = Math.max(...boxes.map((r) => r.bottom));
    const left = Math.min(...boxes.map((r) => r.left));
    const right = Math.max(...boxes.map((r) => r.right));
    const block = [...prose.children].reverse().find((el) => el.getBoundingClientRect().top < bottom);
    if (!boxes.length || !(block instanceof HTMLElement)) return null;
    const centre = (left + right) / 2 - frame.left;
    return {
        top: top - frame.top,
        bottom: bottom - frame.top,
        centre: Math.max(MENU_HALF_PX, Math.min(frame.width - MENU_HALF_PX, centre)),
        column: { left: prose.offsetLeft, width: prose.offsetWidth },
        block,
        blockBottom: block.getBoundingClientRect().bottom - frame.top,
        range: range.cloneRange()
    };
}

export const PassageSelectionPopover: React.FC<PassageSelectionPopoverProps> = ({
    seqIdx,
    sceneIdx,
    text,
    html,
    onSave,
    onRewrite,
    rewriteDisabled = false,
    onDoubleClick,
    changes = null
}) => {
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const proseRef = useRef<HTMLDivElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const dragging = useRef(false);
    const run = useRef(0);
    /** The change just handed to `onSave`, until the scene comes back with it in place. */
    const landed = useRef<LandedChange | null>(null);
    const [target, setTarget] = useState<Target | null>(null);
    const [stage, setStage] = useState<Stage>({ kind: 'menu' });
    const stageKind = stage.kind;

    const close = useCallback(() => {
        run.current++;
        setTarget(null);
        setStage({ kind: 'menu' });
    }, []);

    /** Reads the browser's selection; a selection outside the scene, or not found in it, is nothing. */
    const readSelection = useCallback(() => {
        const wrap = wrapRef.current;
        const prose = proseRef.current;
        const selection = window.getSelection();
        if (!wrap || !prose || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
            setTarget(null);
            return;
        }
        const range = selection.getRangeAt(0);
        if (!prose.contains(range.startContainer) || !prose.contains(range.endContainer)) {
            setTarget(null);
            return;
        }
        const lead = document.createRange();
        lead.selectNodeContents(prose);
        lead.setEnd(range.startContainer, range.startOffset);
        const found = locatePassage(text, selection.toString(), lead.toString());
        if (!found) {
            setTarget(null);
            return;
        }
        const place = placed(wrap, prose, range);
        setTarget(place ? { ...found, ...place } : null);
    }, [text]);

    // Follow the selection while only the menu is showing. A mouse drag is read once, on release.
    useEffect(() => {
        if (stageKind !== 'menu') return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onChange = (): void => {
            if (dragging.current) return;
            clearTimeout(timer);
            timer = setTimeout(readSelection, SETTLE_MS);
        };
        const onUp = (): void => {
            if (!dragging.current) return;
            dragging.current = false;
            clearTimeout(timer);
            timer = setTimeout(readSelection, 0);
        };
        document.addEventListener('selectionchange', onChange);
        document.addEventListener('mouseup', onUp);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('selectionchange', onChange);
            document.removeEventListener('mouseup', onUp);
        };
    }, [stageKind, readSelection]);

    // The scene changed under the selection (regenerated, another scene): start over. When it
    // changed because of a save made here, the new words stay marked, with Undo beside them.
    useEffect(() => {
        const change = landed.current;
        landed.current = null;
        const wrap = wrapRef.current;
        const prose = proseRef.current;
        const ranges = change && change.after === text && prose ? landedRanges(prose, change) : null;
        const place = ranges && wrap && prose ? placed(wrap, prose, ranges.whole) : null;
        if (!change || !ranges || !place) {
            close();
            return;
        }
        run.current++;
        window.getSelection()?.removeAllRanges();
        setTarget({ start: change.start, end: change.end, ...place });
        setStage({ kind: 'kept', before: change.before, added: ranges.added });
    }, [text, seqIdx, sceneIdx, close]);

    // Once a panel has focus the browser's own selection is gone, so the passage is marked instead.
    const open = target !== null && stageKind !== 'menu';
    const marked = open && stageKind !== 'kept' ? target.range : null;
    useEffect(() => {
        setPassageMark('passage-target', marked ? [marked] : null);
        return () => setPassageMark('passage-target', null);
    }, [marked]);
    // With the Edits switch on, everything changed in the scene is marked; without it, only
    // the change just saved, until it is put away.
    const justSaved = target && stage.kind === 'kept' ? stage.added : null;
    useEffect(() => {
        const prose = proseRef.current;
        const added = changes && prose ? spanRanges(prose, text, changes) : justSaved;
        setPassageMark('passage-added', added);
        return () => setPassageMark('passage-added', null);
    }, [justSaved, changes, text, html]);

    // A saved change is put away by a click on the scene (which may start a new selection) or
    // Esc. Clicks elsewhere leave it, so a stray one does not lose the way back. Ctrl/Cmd + Z
    // undoes it unless a text box has the key.
    const keptBefore = stage.kind === 'kept' ? stage.before : null;
    useEffect(() => {
        if (keptBefore === null) return;
        const onDown = (e: MouseEvent): void => {
            if (e.target instanceof Node && proseRef.current?.contains(e.target)) close();
        };
        const onKey = (e: KeyboardEvent): void => {
            const typing = e.target instanceof HTMLElement && e.target.matches('input, textarea, [contenteditable="true"]');
            if (e.key === 'Escape') close();
            else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
                e.preventDefault();
                onSave(keptBefore);
                close();
            }
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [keptBefore, close, onSave]);

    // A panel never covers the scene: the paragraph above it makes room, so the rest moves down.
    const host = open ? target.block : null;
    useEffect(() => {
        const panel = panelRef.current;
        if (!host || !panel) return;
        const fit = (): void => {
            host.style.marginBottom = `${panel.offsetHeight + PANEL_GAP_PX * 2}px`;
        };
        fit();
        const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
        watcher?.observe(panel);
        panel.scrollIntoView?.({ block: 'nearest' });
        return () => {
            watcher?.disconnect();
            host.style.marginBottom = '';
        };
    }, [host, stageKind]);

    // A click elsewhere puts away a panel that holds nothing yet. Anything typed, and results, stay.
    const empty = stage.kind === 'ask' && !stage.instruction;
    useEffect(() => {
        if (!empty) return;
        const onDown = (e: MouseEvent): void => {
            if (!panelRef.current?.contains(e.target as Node)) close();
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [empty, close]);

    const prose = (
        <div
            ref={proseRef}
            className={PROSE_CLASS}
            onMouseDown={() => (dragging.current = true)}
            onDoubleClick={onDoubleClick}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    );
    if (!target) {
        return (
            <div ref={wrapRef} className="relative">
                {prose}
            </div>
        );
    }

    const passage = text.slice(target.start, target.end);
    /** Puts `replacement` where the passage is and saves the scene. */
    const save = (replacement: string): void => {
        const change = landedChange(text, target.start, target.end, replacement);
        landed.current = change;
        onSave(change.after);
        close();
    };
    const undo = (before: string): void => {
        onSave(before);
        close();
    };

    const rewrite = async (instruction: string): Promise<void> => {
        if (!onRewrite) return;
        const mine = ++run.current;
        setStage({ kind: 'busy', instruction });
        let result: PassageRewriteResult;
        try {
            result = await onRewrite({ seqIdx, sceneIdx, text, start: target.start, end: target.end, instruction });
        } catch (err) {
            result = { ok: false, problem: err instanceof Error ? err.message : String(err) };
        }
        if (mine !== run.current) return;
        setStage(
            result.ok
                ? { kind: 'result', instruction, rewrite: result.rewrite, redline: passageDiff(passage, result.rewrite) }
                : { kind: 'ask', instruction, problem: result.problem }
        );
    };

    const onPanelKey = (e: React.KeyboardEvent): void => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            close();
        }
    };

    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const size = coarse ? SIZE.coarse : SIZE.fine;
    const canRewrite = Boolean(onRewrite) && passage.length >= PASSAGE_MIN_CHARS;

    return (
        <div ref={wrapRef} className="relative">
            {prose}

            {stage.kind === 'kept' ? (
                // Under the changed paragraph, in the slot the panel just left, so it covers no text.
                <div
                    ref={panelRef}
                    data-testid="passage-kept"
                    style={{ top: target.blockBottom + PANEL_GAP_PX, left: target.column.left }}
                    className="absolute z-30 scroll-my-24"
                >
                    <button type="button" className={`${quietButton} ${size}`} onClick={() => undo(stage.before)}>
                        Undo
                    </button>
                </div>
            ) : stage.kind === 'menu' ? (
                <div
                    role="toolbar"
                    aria-label="Selected passage"
                    data-testid="passage-menu"
                    // Phones put their own copy menu above a selection and handles under it, so ours
                    // goes below both there.
                    style={{
                        left: target.centre,
                        top: coarse ? target.bottom + 28 : target.top - 10,
                        transform: coarse ? 'translateX(-50%)' : 'translate(-50%, -100%)'
                    }}
                    className="absolute z-30 flex overflow-hidden rounded-xl border border-edge-strong bg-inset shadow-lg divide-x divide-edge"
                    onMouseDown={(e) => e.preventDefault()}
                >
                    <button type="button" className={`${menuButton} ${size}`} onClick={() => setStage({ kind: 'edit', draft: passage })}>
                        Edit
                    </button>
                    {canRewrite && (
                        <button
                            type="button"
                            className={`${menuButton} ${size}`}
                            disabled={rewriteDisabled}
                            onClick={() => setStage({ kind: 'ask', instruction: '' })}
                        >
                            Rewrite
                        </button>
                    )}
                </div>
            ) : (
                <div
                    ref={panelRef}
                    data-testid="passage-panel"
                    style={{ top: target.blockBottom + PANEL_GAP_PX, ...target.column }}
                    className="absolute z-30 scroll-my-24 rounded-xl border border-edge-strong bg-inset p-3 space-y-2.5"
                    onKeyDown={onPanelKey}
                >
                    {stage.kind === 'edit' && (
                        <>
                            <textarea
                                autoFocus
                                value={stage.draft}
                                onChange={(e) => setStage({ kind: 'edit', draft: e.target.value })}
                                onKeyDown={(e) => {
                                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                        e.preventDefault();
                                        save(stage.draft);
                                    }
                                }}
                                rows={Math.min(14, Math.max(2, Math.ceil(stage.draft.length / 70) + stage.draft.split('\n').length - 1))}
                                aria-label="Selected passage"
                                className="w-full resize-y rounded-lg border border-edge-strong bg-surface px-3 py-2 font-serif text-[1.125rem] leading-[1.85] text-ink-900 outline-none focus:ring-1 focus:ring-gold-edge"
                            />
                            <div className="flex items-center justify-between gap-2">
                                <button type="button" className={`${quietButton} ${size}`} onClick={close}>
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className={`${mainButton} ${size}`}
                                    disabled={stage.draft === passage}
                                    onClick={() => save(stage.draft)}
                                >
                                    Save
                                </button>
                            </div>
                        </>
                    )}

                    {(stage.kind === 'ask' || stage.kind === 'busy') && (
                        <>
                            <div className="flex items-center gap-2">
                                <input
                                    autoFocus
                                    type="text"
                                    value={stage.instruction}
                                    disabled={stage.kind === 'busy'}
                                    onChange={(e) => setStage({ kind: 'ask', instruction: e.target.value })}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            void rewrite(stage.instruction);
                                        }
                                    }}
                                    maxLength={PASSAGE_INSTRUCTION_MAX_CHARS}
                                    placeholder="Tenser, shorter"
                                    aria-label="How to rewrite the selected passage"
                                    className="min-w-0 flex-1 rounded-lg border border-edge-strong bg-surface px-3 py-1.5 text-base sm:text-sm text-ink-900 outline-none focus:ring-1 focus:ring-gold-edge disabled:opacity-60"
                                />
                                {stage.kind === 'busy' ? (
                                    <>
                                        <Loader2 size={14} className="shrink-0 animate-spin text-ink-500" />
                                        <button
                                            type="button"
                                            className={`${quietButton} ${size} shrink-0`}
                                            onClick={() => {
                                                run.current++;
                                                setStage({ kind: 'ask', instruction: stage.instruction });
                                            }}
                                        >
                                            Cancel
                                        </button>
                                    </>
                                ) : (
                                    <button
                                        type="button"
                                        className={`${mainButton} ${size} shrink-0`}
                                        onClick={() => void rewrite(stage.instruction)}
                                    >
                                        Rewrite
                                    </button>
                                )}
                            </div>
                            {stage.kind === 'ask' && stage.problem && (
                                <p role="status" className="text-xs text-rose-700">
                                    {stage.problem}
                                </p>
                            )}
                        </>
                    )}

                    {stage.kind === 'result' && (
                        <>
                            <p
                                data-testid="passage-result"
                                className="max-h-[40vh] overflow-y-auto whitespace-pre-wrap px-1 font-serif text-[1.125rem] leading-[1.85] text-ink-900"
                            >
                                {stage.redline
                                    ? stage.redline.map((part, at) =>
                                          part.kind === 'cut' ? (
                                              <del key={at} className="passage-cut">
                                                  {part.text}
                                              </del>
                                          ) : part.kind === 'added' ? (
                                              <ins key={at} className="passage-added">
                                                  {part.text}
                                              </ins>
                                          ) : (
                                              part.text
                                          )
                                      )
                                    : <ins className="passage-added">{stage.rewrite}</ins>}
                            </p>
                            <div className="flex items-center gap-3">
                                <button type="button" className={`${quietButton} ${size}`} onClick={close}>
                                    Discard
                                </button>
                                <button
                                    type="button"
                                    className={`${quietButton} ${size} ml-auto`}
                                    onClick={() => setStage({ kind: 'ask', instruction: stage.instruction })}
                                >
                                    Try again
                                </button>
                                <button type="button" className={`${mainButton} ${size}`} onClick={() => save(stage.rewrite)}>
                                    Keep
                                </button>
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};
