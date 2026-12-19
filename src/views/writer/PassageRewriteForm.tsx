/**
 * @module views/writer/PassageRewriteForm
 * The rewrite panel stages: hand-edit, rewrite instruction (ask/busy), and redline result.
 */

import type React from 'react';
import { Loader2 } from '@/components';
import { PASSAGE_INSTRUCTION_MAX_CHARS } from '@/domain/editing';
import type { Stage } from './writerTypes';

type PassageRewriteFormProps = {
    stage: Stage;
    setStage: React.Dispatch<React.SetStateAction<Stage>>;
    save: (replacement: string) => void;
    rewrite: (instruction: string) => Promise<void>;
    close: () => void;
    passage: string;
    run: React.MutableRefObject<number>;
    size: string;
};

export const quietButton = 'rounded-lg font-semibold border border-edge-strong text-ink-700 hover:bg-wash cursor-pointer';
const mainButton =
    'rounded-lg font-bold border border-transparent bg-btn hover:bg-btn-hover text-btn-ink cursor-pointer disabled:bg-transparent disabled:border-edge disabled:text-ink-400 disabled:cursor-default';

export function PassageRewriteForm({
    stage,
    setStage,
    save,
    rewrite,
    close,
    passage,
    run,
    size,
}: PassageRewriteFormProps) {
    return (
        <>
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
        </>
    );
}
