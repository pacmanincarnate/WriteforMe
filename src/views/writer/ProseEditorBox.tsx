/**
 * @module views/writer/ProseEditorBox
 * The scene's whole text in one box, with the bar that rewrites the selected passage. What is
 * typed is saved as it goes; see `useProseEditor`.
 */

import { useRef, useState } from 'react';
import type { ProseEditor } from '@/hooks/useProseEditor';
import { PassageRewriteBar } from './PassageRewriteBar';
import { SelectionEcho } from './SelectionEcho';
import type { WriterViewProps } from './writerTypes';

/**
 * The size and lines of `.prose p`, so the text stays where it was read. SelectionEcho lies under
 * the box with the same classes so their lines agree.
 */
const BOX_CLASS =
    'w-full font-serif text-[1.0625rem] leading-[1.9] text-ink-900 bg-surface border border-edge-strong rounded-xl px-[0.9375rem] py-[0.6875rem]';

export interface ProseEditorBoxProps
    extends Pick<
        WriterViewProps,
        'handleRewritePassage' | 'loading'
    > {
    selectedSequence: number;
    selectedScene: number;
    editor: ProseEditor;
    /** Ends the edit: Esc or Ctrl+Enter in the box. */
    onDone: () => void;
}

export function ProseEditorBox({
    editor,
    onDone,
    selectedSequence,
    selectedScene,
    handleRewritePassage,
    loading
}: ProseEditorBoxProps) {
    const boxRef = useRef<HTMLTextAreaElement | null>(null);
    const [isRewriting, setIsRewriting] = useState(false);
    const { draft, setDraft } = editor;
    return (
        <div className="-mx-4 -mt-3 space-y-4 animate-fade-in">
            <div className="relative">
                <SelectionEcho boxRef={boxRef} text={draft} className={BOX_CLASS} />
                <textarea
                    ref={boxRef}
                    aria-label="Scene text"
                    value={draft}
                    // What is typed while a passage is rewritten would be lost to the result.
                    readOnly={isRewriting}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                            e.preventDefault();
                            onDone();
                        }
                    }}
                    rows={Math.max(16, draft.split('\n').length + 2)}
                    className={`${BOX_CLASS} relative block !bg-transparent outline-none focus:ring-1 focus:ring-gold-edge transition-all resize-y`}
                    autoFocus
                />
            </div>
            {handleRewritePassage && (
                <PassageRewriteBar
                    seqIdx={selectedSequence}
                    sceneIdx={selectedScene}
                    draft={draft}
                    setDraft={setDraft}
                    textareaRef={boxRef}
                    onRewrite={handleRewritePassage}
                    disabled={loading}
                    onBusyChange={setIsRewriting}
                />
            )}
        </div>
    );
}
