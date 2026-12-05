/**
 * @module components/cards/SceneReader
 * One scene's plan at reading size: the long texts in a reading column, the short facts beside
 * them (above them on a narrow screen), each editable where it is read. Opened from a scene card.
 */

import { useEffect, useRef } from 'react';
import { Edit3 } from '@/components/icons';
import { parseValueShiftInput } from '@/domain/story';
import { parseMarkdown } from '@/utils';
import { EditButton } from '../common/EditButton';
import { InlineChoiceField } from '../common/InlineChoiceField';
import { ReaderDialog } from '../common/ReaderDialog';
import { SceneLensSelect, lensLabel } from './SceneLensSelect';
import {
    SCENE_FIELD_UNSET,
    SCENE_TYPE_OPTIONS,
    isProactiveScene,
    sceneCastNames,
    sceneReaderParts,
    valueShiftLabel
} from './sceneReaderParts';
import type { SceneRowData } from './SceneRow';

export interface SceneReaderProps {
    scene: SceneRowData;
    /** The scene's number as its card shows it, e.g. "1.1". */
    number: string | number;
    allNarrativeModes?: Record<string, unknown>;
    enableNarrativeLenses?: boolean;
    onClose: () => void;
    /** Moves to the previous (-1) or next (1) scene. Leave out to hide the arrows. */
    onStep?: (delta: -1 | 1) => void;
    hasPrevious?: boolean;
    hasNext?: boolean;
    /** Saves a change to the scene, with the message to confirm it. */
    onPatch: (patch: Record<string, unknown>, toast: string) => void;
    /** Opens the full-screen editor for a long text. Without it the reader is read-only. */
    openEditModal?: (title: string, initialValue: string, onSave: (val: string) => void) => void;
    /** Opens the scene in the Writer. */
    onWrite?: () => void;
}

const FACT_LABEL = 'text-xs font-semibold text-ink-500 self-start pt-3.5 lg:pt-2';
// A row is a full touch target on a phone or tablet; on a wide screen the list sits closer.
const FACT_VALUE = 'text-sm text-ink-900 min-w-0 flex flex-wrap items-center min-h-11 lg:min-h-8';

export function SceneReader({
    scene,
    number,
    allNarrativeModes = {},
    enableNarrativeLenses = false,
    onClose,
    onStep,
    hasPrevious,
    hasNext,
    onPatch,
    openEditModal,
    onWrite
}: SceneReaderProps) {
    const canEdit = Boolean(openEditModal);
    const parts = sceneReaderParts(scene, canEdit);
    const cast = sceneCastNames(scene);
    const title = scene.title || `Scene ${number}`;
    const hasLenses = Object.keys(allNarrativeModes).length > 0;
    const type = isProactiveScene(scene) ? 'PROACTIVE' : 'REACTIVE';
    const shift = valueShiftLabel(scene.value_shift);

    // Each scene is read from its top. Below `lg` the whole body scrolls; from `lg` the text does.
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const textRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
        if (textRef.current) textRef.current.scrollTop = 0;
    }, [number]);

    const short = (
        label: string,
        name: string,
        value: string,
        save: (val: string) => Record<string, unknown>,
        options?: string[]
    ) => (
        <>
            <dt className={FACT_LABEL}>{label}</dt>
            <dd className={FACT_VALUE}>
                {canEdit ? (
                    <InlineChoiceField
                        label={name}
                        value={value}
                        placeholder={SCENE_FIELD_UNSET}
                        allowEmpty
                        options={options?.map((option) => ({ value: option, label: option }))}
                        onCommit={(val) => onPatch(save(val), `Updated ${name}`)}
                    />
                ) : (
                    value || SCENE_FIELD_UNSET
                )}
            </dd>
        </>
    );

    const facts = (className: string) => (
        <dl
            className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 items-center ${className}`}
        >
            <dd className="col-span-2 pb-2">
                {canEdit ? (
                    <div
                        role="radiogroup"
                        aria-label="Scene type"
                        className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-inset border border-edge"
                    >
                        {SCENE_TYPE_OPTIONS.map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={option.value === type}
                                onClick={() =>
                                    option.value !== type &&
                                    onPatch(
                                        { scene_type: option.value },
                                        `Scene type set to ${option.label}`
                                    )
                                }
                                className={`px-3 h-9 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                                    option.value === type
                                        ? 'bg-btn text-btn-ink'
                                        : 'text-ink-600 hover:text-ink-900'
                                }`}
                            >
                                {option.label}
                            </button>
                        ))}
                    </div>
                ) : (
                    <span className="text-sm text-ink-900">
                        {SCENE_TYPE_OPTIONS.find((option) => option.value === type)?.label}
                    </span>
                )}
            </dd>
            {short(
                'POV',
                'POV Character',
                scene.pov_character || '',
                (val) => ({ pov_character: val }),
                cast
            )}
            {short('Setting', 'Setting', scene.setting || '', (val) => ({ setting: val }))}
            {(shift || canEdit) &&
                short('Shift', 'Shift', shift, (val) => ({
                    value_shift: parseValueShiftInput(val)
                }))}
            {hasLenses && (
                <>
                    <dt className={FACT_LABEL}>Lens</dt>
                    <dd className={`${FACT_VALUE} gap-1.5`}>
                        {canEdit ? (
                            <SceneLensSelect
                                plain
                                value={scene.dominant_narrative_mode}
                                modes={allNarrativeModes}
                                enabled={enableNarrativeLenses}
                                onChange={(mode) =>
                                    onPatch(
                                        { dominant_narrative_mode: mode },
                                        `Scene lens set to ${lensLabel(mode, true)}`
                                    )
                                }
                            />
                        ) : (
                            lensLabel(scene.dominant_narrative_mode || 'BASELINE_NEUTRAL', true)
                        )}
                    </dd>
                </>
            )}
            {cast.length > 0 && (
                <dd className="col-span-2 flex flex-wrap gap-1.5 pt-3">
                    {cast.map((name, i) => (
                        <span
                            key={i}
                            className="text-xs bg-mist-100 border border-edge-strong text-ink-600 px-2 py-0.5 rounded-full font-medium"
                        >
                            {name}
                        </span>
                    ))}
                </dd>
            )}
        </dl>
    );

    return (
        <ReaderDialog
            className="scene-reader"
            label={title}
            noun="scene"
            lead={
                <span className="h-8 min-w-8 px-2 rounded-full bg-mist-100 border border-edge-strong flex items-center justify-center text-xs font-bold font-mono text-ink-700 shrink-0">
                    {number}
                </span>
            }
            title={title}
            onClose={onClose}
            onStep={onStep}
            hasPrevious={hasPrevious}
            hasNext={hasNext}
            footer={
                onWrite && (
                    <footer className="flex justify-end px-4 md:px-6 py-3 border-t border-edge">
                        <button
                            type="button"
                            onClick={onWrite}
                            className="bg-surface hover:bg-lift border border-edge-strong text-ink-800 px-4 h-10 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors"
                        >
                            <Edit3 size={14} className="text-gold-ink" /> Write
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
                    {facts('max-lg:pb-5 max-lg:border-b max-lg:border-edge')}
                </aside>
                <div
                    ref={textRef}
                    className="shrink-0 lg:shrink lg:flex-1 lg:min-w-0 lg:overflow-y-auto custom-scrollbar"
                >
                    <div className="max-w-[40rem] mx-auto px-5 md:px-8 py-6 md:py-8 flex flex-col gap-6">
                        {parts.map((part) => (
                            <section key={part.id}>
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
                                                    (val) =>
                                                        onPatch(
                                                            part.patch!(val),
                                                            `Updated ${part.label}`
                                                        )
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
                                    <p className="font-serif italic text-ink-400">
                                        {SCENE_FIELD_UNSET}
                                    </p>
                                )}
                            </section>
                        ))}
                    </div>
                </div>
            </div>
        </ReaderDialog>
    );
}
