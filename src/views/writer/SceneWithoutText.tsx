/**
 * @module views/writer/SceneWithoutText
 * The manuscript of a scene that has no saved text: the button that writes it, or, while it is
 * being written, how long that has taken and the draft as soon as there is one. A draft that was
 * stopped before its checks were done stays here to be kept or written again.
 */

import { Feather } from '@/components';
import { useKeepsPlace } from '@/hooks';
import { useSceneWritingStore } from '@/stores';
import { formatReaderProse } from '@/utils';
import { PROSE_CLASS } from './proseClass';
import { SceneWritingStatus, useIsSceneBeingWritten } from './SceneWritingStatus';

export interface SceneWithoutTextProps {
    /** "0-2": the sequence and the scene, as prose is stored. */
    sceneKey: string;
    /** Whether some step is running, for this scene or another. */
    isBusy: boolean;
    onWrite: () => void;
    /** Makes a draft that was left behind the scene's text. */
    onKeepDraft: (text: string) => void;
}

const BUTTON =
    'min-h-11 md:min-h-[2.375rem] px-4 rounded-xl text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50';
const MAIN_BUTTON = `${BUTTON} bg-btn hover:bg-btn-hover text-btn-ink shadow-sm`;

export function SceneWithoutText({ sceneKey, isBusy, onWrite, onKeepDraft }: SceneWithoutTextProps) {
    const isBeingWritten = useIsSceneBeingWritten(sceneKey);
    const draft = useSceneWritingStore((s) => (s.sceneKey === sceneKey ? s.draft : ''));
    const left = useSceneWritingStore((s) => (s.leftDraft?.sceneKey === sceneKey ? s.leftDraft.text : ''));
    const { placeRef, notePress } = useKeepsPlace(isBeingWritten);
    const write = () => {
        notePress();
        onWrite();
    };
    const shown = draft || (isBeingWritten ? '' : left);

    return (
        <div ref={placeRef} tabIndex={-1} className="min-h-[45vh] p-5 sm:p-8 flex flex-col outline-none">
            <SceneWritingStatus sceneKey={sceneKey} text={draft ? 'Checking the draft' : 'Writing this scene'} />
            {!isBeingWritten && left && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-bold font-serif text-ink-900">Draft, not saved</h3>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={write}
                            disabled={isBusy}
                            className={`${BUTTON} bg-surface hover:bg-wash border border-edge-strong text-ink-800`}
                        >
                            Write again
                        </button>
                        <button type="button" onClick={() => onKeepDraft(left)} className={MAIN_BUTTON}>
                            Keep draft
                        </button>
                    </div>
                </div>
            )}
            {shown && (
                <div
                    className={`${PROSE_CLASS} mt-6`}
                    dangerouslySetInnerHTML={{ __html: formatReaderProse(shown) }}
                />
            )}
            {!isBeingWritten && !left && (
                <div className="flex-1 flex flex-col justify-center items-center gap-4">
                    <h3 className="text-lg font-bold font-serif text-ink-900">Not written yet</h3>
                    <button type="button" onClick={write} disabled={isBusy} className={MAIN_BUTTON}>
                        <Feather size={14} aria-hidden="true" className="text-btn-accent" /> Write scene
                    </button>
                </div>
            )}
        </div>
    );
}
