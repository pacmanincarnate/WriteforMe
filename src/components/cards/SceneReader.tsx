/**
 * @module components/cards/SceneReader
 * One scene's plan at reading size: the long texts in a reading column, the short facts beside
 * them (above them on a narrow screen), each editable where it is read. Opened from a scene card.
 */

import { useEffect, useRef } from 'react';
import { parseMarkdown } from '@/utils';
import { EditButton } from '../common/EditButton';
import { ReaderDialog, leaveField } from '../common/ReaderDialog';
import { ReaderTitleField } from '../common/ReaderTitleField';
import { SceneFacts } from './SceneFacts';
import { sceneReaderParts } from './sceneReaderParts';
import type { SceneRowData } from './SceneRow';

export interface SceneReaderProps {
    scene: SceneRowData;
    /** The scene's number as its card shows it, e.g. "1.1". */
    number: string | number;
    /** The cast of the story, to pick from. */
    people?: string[];
    allNarrativeModes?: Record<string, unknown>;
    enableNarrativeLenses?: boolean;
    onClose: () => void;
    /** Moves to the previous (-1) or next (1) scene. Leave out to hide the arrows. */
    onStep?: (delta: -1 | 1) => void;
    hasPrevious?: boolean;
    hasNext?: boolean;
    onPatch: (patch: Record<string, unknown>) => void;
    /** Opens the full-screen editor for a long text. Without it the reader is read-only. */
    openEditModal?: (title: string, initialValue: string, onSave: (val: string) => void) => void;
    /** Opens the scene's own page, where it is written. */
    onWrite?: () => void;
    /** The scene was just added: it opens with its title selected. */
    isNew?: boolean;
}

export function SceneReader({
    scene,
    number,
    people,
    allNarrativeModes,
    enableNarrativeLenses,
    onClose,
    onStep,
    hasPrevious,
    hasNext,
    onPatch,
    openEditModal,
    onWrite,
    isNew
}: SceneReaderProps) {
    const canEdit = Boolean(openEditModal);
    const parts = sceneReaderParts(scene, canEdit);
    const title = scene.title || `Scene ${number}`;

    // Each scene is read from its top. Below `lg` the whole body scrolls; from `lg` the text does.
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const textRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
        if (textRef.current) textRef.current.scrollTop = 0;
    }, [number]);

    return (
        <ReaderDialog
            className="scene-reader"
            label={title}
            noun="scene"
            lead={
                <span className="h-8 min-w-8 px-2 rounded-full bg-mist-100 border border-edge-strong flex items-center justify-center text-xs font-bold tabular-nums text-ink-700 shrink-0">
                    {number}
                </span>
            }
            title={
                canEdit ? (
                    <ReaderTitleField
                        key={number}
                        label="Scene title"
                        value={title}
                        isNew={isNew}
                        plain
                        onCommit={(val) => onPatch({ title: val })}
                    />
                ) : (
                    title
                )
            }
            onClose={onClose}
            onStep={onStep}
            hasPrevious={hasPrevious}
            hasNext={hasNext}
            footer={
                onWrite && (
                    <footer className="flex justify-end px-4 md:px-6 py-3 border-t border-edge">
                        <button
                            type="button"
                            onClick={() => {
                                leaveField();
                                onWrite();
                            }}
                            className="bg-surface hover:bg-lift border border-edge-strong text-ink-800 px-4 h-10 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors"
                        >
                            Open scene
                        </button>
                    </footer>
                )
            }
        >
            {/* One list of facts: a column beside the text from `lg`, above it below that. */}
            <div
                ref={bodyRef}
                className="flex-1 min-w-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden custom-scrollbar"
            >
                <aside className="shrink-0 w-full max-w-[40rem] mx-auto px-5 md:px-8 pt-6 md:pt-8 lg:w-80 lg:max-w-none lg:mx-0 lg:shrink-0 lg:px-6 lg:py-8 lg:overflow-y-auto lg:border-r lg:border-edge custom-scrollbar">
                    <SceneFacts
                        scene={scene}
                        people={people}
                        allNarrativeModes={allNarrativeModes}
                        enableNarrativeLenses={enableNarrativeLenses}
                        onPatch={canEdit ? onPatch : undefined}
                        className="max-lg:pb-5 max-lg:border-b max-lg:border-edge"
                    />
                </aside>
                <div
                    ref={textRef}
                    className="shrink-0 lg:shrink lg:flex-1 lg:min-w-0 lg:overflow-y-auto custom-scrollbar"
                >
                    <div className="max-w-[40rem] mx-auto px-5 md:px-8 py-6 md:py-8 flex flex-col gap-6">
                        {parts.map((part) => (
                            <section key={part.label}>
                                <div className="flex items-center justify-between gap-2 min-h-8">
                                    <h3 className="text-sm font-semibold text-ink-500">
                                        {part.label}
                                    </h3>
                                    {part.patch && openEditModal && (
                                        <EditButton
                                            className="w-10 h-10 -mr-2 -my-1 shrink-0"
                                            title={part.label}
                                            onSave={() =>
                                                openEditModal(
                                                    `Scene ${number} ${part.label}`,
                                                    part.text,
                                                    (val) => onPatch(part.patch!(val))
                                                )
                                            }
                                        />
                                    )}
                                </div>
                                {part.text ? (
                                    <div
                                        className="prose max-w-none font-serif break-words [&_p]:leading-[1.7]"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(part.text)
                                        }}
                                    />
                                ) : (
                                    <p className="text-sm text-ink-500">Nothing yet</p>
                                )}
                            </section>
                        ))}
                    </div>
                </div>
            </div>
        </ReaderDialog>
    );
}
