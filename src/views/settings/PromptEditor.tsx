/**
 * @module views/settings/PromptEditor
 * The text of one prompt. What is typed is kept until it is saved or cancelled, also while other
 * pages are open. A text that lacks something the app reads the answer by cannot be saved.
 */

import { useDeferredValue, useId, useMemo, useRef, useState } from 'react';
import { RedlineParts } from '@/components';
import { changedLines } from '@/domain/editing';
import { promptProblems, type EditablePromptView } from '@/prompts/overrides';
import { useUiStore } from '@/stores';

const BUTTON =
    'min-h-11 md:min-h-[2.25rem] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default';
const QUIET = `${BUTTON} text-ink-700 hover:bg-lift`;

/** The lines that differ from the default, or the whole default where little of it is left. */
function PromptChanges({ from, to }: { from: string; to: string }) {
    // Comparing two long texts takes a moment, and typing goes first.
    const text = useDeferredValue(to);
    const changes = useMemo(() => changedLines(from, text), [from, text]);
    return (
        <div className="p-3 max-h-80 overflow-y-auto rounded-xl border border-edge bg-inset font-mono text-xs leading-relaxed text-ink-700 whitespace-pre-wrap break-words space-y-3">
            {changes?.map((parts, at) => (
                <p key={at}>
                    <RedlineParts parts={parts} />
                </p>
            ))}
            {changes?.length === 0 && <p className="font-sans">Only spaces and line breaks differ</p>}
            {!changes && <p className="font-sans font-semibold text-ink-900">The default</p>}
            {!changes && <p>{from}</p>}
        </div>
    );
}

interface PromptEditorProps {
    prompt: EditablePromptView;
    /** Returns the reason when the text is refused. */
    onSave: (key: string, wording: string) => string | null;
    onReset: (key: string) => void;
}

export function PromptEditor({ prompt, onSave, onReset }: PromptEditorProps) {
    const typed = useUiStore((s) => s.promptDrafts[prompt.key]);
    const setPromptDraft = useUiStore((s) => s.setPromptDraft);
    const requestConfirm = useUiStore((s) => s.requestConfirm);
    const showToast = useUiStore((s) => s.showToast);
    const [isComparing, setIsComparing] = useState(false);
    const place = useRef<HTMLDivElement>(null);
    const problemId = useId();
    const text = typed ?? prompt.text;
    const hasDraft = typed !== undefined;
    const problem = hasDraft ? promptProblems(prompt.default, text) : prompt.problem;
    const type = (next: string) => setPromptDraft(prompt.key, next === prompt.text ? null : next);
    /** The button that was pressed goes away with the draft, so the keyboard stays on the editor. */
    const dropDraft = () => {
        setPromptDraft(prompt.key, null);
        place.current?.focus({ preventScroll: true });
    };
    /** Also for a text that is saved already: it then counts as written for the new default. */
    const keep = (wording: string) => {
        const refused = onSave(prompt.key, wording);
        if (refused) showToast(refused, 'error');
        else dropDraft();
    };
    const askToReset = () =>
        requestConfirm({
            title: `Reset “${prompt.label}” to the default?`,
            message: 'Your text for it is lost.',
            confirmLabel: 'Reset',
            danger: true,
            onConfirm: () => {
                onReset(prompt.key);
                dropDraft();
                setIsComparing(false);
            }
        });

    return (
        <div
            ref={place}
            tabIndex={-1}
            role="group"
            aria-label={prompt.label}
            className="pb-4 space-y-3 outline-none"
        >
            {prompt.problem && (
                <p className="text-[0.8125rem] font-semibold text-blush-700">
                    The default is used, not your text
                </p>
            )}
            {prompt.outdated && !prompt.problem && (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[0.8125rem] text-gold-ink">
                    An update changed the default. Your text is still used.
                    {!hasDraft && (
                        <button
                            type="button"
                            onClick={() => keep(prompt.text)}
                            className={`${QUIET} -mr-3 ml-auto`}
                        >
                            Keep mine
                        </button>
                    )}
                </div>
            )}
            <div>
                <textarea
                    aria-label={prompt.label}
                    aria-describedby={problemId}
                    aria-invalid={Boolean(problem)}
                    value={text}
                    onChange={(e) => type(e.target.value)}
                    spellCheck={false}
                    className="block w-full h-80 md:h-96 resize-y p-3 rounded-xl border border-edge-strong bg-surface text-xs max-md:text-base font-mono text-ink-900 leading-relaxed focus:border-gold focus:ring-1 focus:ring-gold-edge outline-none"
                />
                <div id={problemId} role="status">
                    {problem && <p className="pt-3 text-[0.8125rem] text-blush-700 break-words">{problem}</p>}
                </div>
            </div>
            {isComparing && text !== prompt.default && <PromptChanges from={prompt.default} to={text} />}
            {(prompt.customized || hasDraft) && (
                <div className="flex flex-wrap items-center gap-2">
                    {prompt.customized && (
                        <button
                            type="button"
                            onClick={askToReset}
                            className={`${BUTTON} -ml-3 mr-auto text-blush-700 hover:bg-blush-tint`}
                        >
                            Reset to default
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setIsComparing(!isComparing)}
                        aria-expanded={isComparing}
                        className={`${QUIET} ml-auto`}
                    >
                        {isComparing ? 'Hide changes' : 'Show changes'}
                    </button>
                    {hasDraft && (
                        <div className="ml-auto sm:ml-0 flex gap-2">
                            <button
                                type="button"
                                onClick={dropDraft}
                                className={`${BUTTON} bg-surface hover:bg-lift border border-edge-strong text-ink-800`}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => keep(text)}
                                disabled={Boolean(problem)}
                                className={`${BUTTON} px-4 bg-btn enabled:hover:bg-btn-hover text-btn-ink`}
                            >
                                Save
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
