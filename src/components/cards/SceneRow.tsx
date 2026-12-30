/**
 * @module components/cards/SceneRow
 * One scene in a list, on the Outline and in Scenes: its title, who and where, and what happens.
 * A click opens the scene reader, which has the rest of the plan.
 */

import { useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { lensLabel, narrativeModeIcon, resolveNarrativeModeId } from '@/config';
import { BRIDGE_SCENE_LABEL, SCENE_LABELS } from '@/config/storyFieldLabels';
import type { PlannedScene } from '@/domain/story';
import { EditButton } from '../common/EditButton';
import { InlineChoiceField } from '../common/InlineChoiceField';
import { SceneReader } from './SceneReader';
import { sceneCastNames } from './sceneReaderParts';
import { SceneRowActions } from './SceneRowActions';

export interface SceneRowData extends PlannedScene {
    number?: string | number;
    scene_type?: string;
    pov_character?: string;
    setting?: string;
    value_shift?: unknown;
    transition_jump?: string;
    dominant_narrative_mode?: string;
    user_edited?: boolean;
    is_bridge_scene?: boolean;
    characters_present?: unknown;
    causality?: {
        interaction_type?: string;
        justification?: string;
        rationale?: string;
    };
}

export interface SceneRowProps {
    scene: SceneRowData;
    sceneIdx: number;
    seqIdx: number;
    /** Every scene of the sequence, in order, so the reader can step to the ones beside this. */
    siblings?: SceneRowData[];
    sequence: { number?: number };
    /** The cast of the story, to pick from. */
    people?: string[];
    proseStale?: { reason?: string } | null;
    allNarrativeModes?: Record<string, unknown>;
    openEditModal?: (title: string, initialValue: string, onSave: (val: string) => void) => void;
    onUpdateField?: (seqIdx: number, sceneIdx: number, patch: Record<string, unknown>) => void;
    onMoveScene?: (seqIdx: number, sceneIdx: number, delta: number) => void;
    onAddSceneAfter?: (seqIdx: number, insertIdx: number) => void;
    setSelectedSequence?: (seqIdx: number) => void;
    setSelectedScene: (sceneIdx: number) => void;
    setView: (view: string) => void;
    handleDeleteScene: (seqIdx: number, sceneIdx: number) => void;
    enableNarrativeLenses?: boolean;
    handleDownloadSceneAudio?: (seqIdx: number, sceneIdx: number) => void;
    isExportingSceneAudio?: boolean;
    hasProse?: boolean;
    availableSceneAudioMap?: Record<string, unknown>;
    playStoredOrLiveSceneAudio?: (
        seqIdx: number,
        sceneIdx: number,
        opts?: { enterReader?: boolean; syncView?: boolean }
    ) => void;
    getSceneAudioStatus?: (
        seqIdx: number,
        sceneIdx: number
    ) => string | { status?: string } | null | undefined;
    isAnyAudioPlaying?: boolean;
    stopAllAudioPlayback?: () => void;
}

export function SceneRow(props: SceneRowProps) {
    const { scene, sceneIdx, seqIdx, sequence, proseStale, openEditModal, onUpdateField } = props;
    const { setSelectedSequence, setSelectedScene, setView } = props;
    const scenes = props.siblings || [scene];
    const numberOf = (index: number) =>
        scenes[index].number || `${sequence.number || seqIdx + 1}.${(props.siblings ? index : sceneIdx) + 1}`;
    const number = scene.number || `${sequence.number || seqIdx + 1}.${sceneIdx + 1}`;
    const canEdit = Boolean(openEditModal);
    const lens = resolveNarrativeModeId(scene.dominant_narrative_mode, props.allNarrativeModes);
    const hasLens = Boolean(props.enableNarrativeLenses) && lens !== 'BASELINE_NEUTRAL';
    const others = sceneCastNames(scene).filter((name) => name !== scene.pov_character);
    const text = scene.scene_events || scene.objective || scene.goal || '';

    const patchScene = (index: number, patch: Record<string, unknown>) =>
        onUpdateField?.(seqIdx, index, patch);
    const openWriter = (index: number) => {
        setSelectedSequence?.(seqIdx);
        setSelectedScene(index);
        setView('writer');
    };

    // The reader opens on this scene and can step to its neighbours.
    const [reading, setReading] = useState<number | null>(null);
    const readIdx = reading === null ? null : Math.min(reading, scenes.length - 1);
    const read = () => setReading(props.siblings ? sceneIdx : 0);
    const editingInline = useRef(false);
    const titleRef = useRef<HTMLButtonElement | null>(null);
    const openReader = (e: React.MouseEvent<HTMLElement>) => {
        const target = e.target as HTMLElement;
        // Clicks inside the reader reach here through React; they are not clicks on the card.
        if (!e.currentTarget.contains(target)) return;
        if (target.closest('button, a, input, select, textarea, label, [role="listbox"]')) return;
        // The click that ends an inline edit, or a text selection, is not a request to read.
        if (editingInline.current || window.getSelection()?.toString()) return;
        read();
    };

    const short = (field: 'pov_character' | 'setting', options?: string[]) =>
        scene[field] &&
        (canEdit ? (
            // Too small a target for a thumb: on a phone a tap here opens the reader, which has both.
            <span className="min-w-0 max-md:pointer-events-none max-md:[&_svg]:hidden">
                <InlineChoiceField
                    label={SCENE_LABELS[field]}
                    value={scene[field] || ''}
                    allowEmpty
                    options={options?.map((name) => ({ value: name, label: name }))}
                    onCommit={(value) => patchScene(sceneIdx, { [field]: value })}
                />
            </span>
        ) : (
            <span>{scene[field]}</span>
        ));
    const who = (scene.pov_character || others.length > 0) && (
        <span className="flex flex-wrap items-center gap-x-1.5 min-w-0">
            {short('pov_character', sceneCastNames(scene))}
            {others.length > 0 && (
                <span className="min-w-0 break-words">
                    {scene.pov_character && 'with '}
                    {others.join(', ')}
                </span>
            )}
        </span>
    );
    // On a phone who and where are a line each.
    const dot = (
        <span aria-hidden="true" className="max-md:hidden">
            ·
        </span>
    );

    return (
        <div
            onPointerDownCapture={(e) => {
                editingInline.current = Boolean(e.currentTarget.querySelector('[role="combobox"]'));
            }}
            onClick={openReader}
            className="scene-row p-4 sm:p-5 hover:bg-lift transition-colors group cursor-pointer flex flex-col xl:flex-row xl:justify-between xl:items-start gap-3"
        >
            <div className="flex gap-3.5 flex-1 min-w-0">
                <div className="min-w-8 h-8 px-1.5 rounded-full bg-mist-100 border border-edge-strong flex items-center justify-center text-xs font-bold text-ink-700 shrink-0 tabular-nums">
                    {number}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="min-h-8 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h4 className="font-bold font-serif text-base text-ink-900 flex items-center gap-2 min-w-0 max-w-full">
                            <InlineChoiceField
                                label={`Scene ${number} title`}
                                value={scene.title || ''}
                                onCommit={(title) => patchScene(sceneIdx, { title })}
                                renderResting={(edit) => (
                                    <>
                                        <button
                                            ref={titleRef}
                                            type="button"
                                            onClick={read}
                                            className="text-left cursor-pointer hover:text-gold-ink transition-colors min-w-0 break-words"
                                        >
                                            {scene.title || `Scene ${number}`}
                                        </button>
                                        {canEdit && (
                                            <EditButton
                                                title="title"
                                                about={`Scene ${number}`}
                                                onSave={edit}
                                                className="max-md:w-11 max-md:h-11 max-md:-my-3"
                                            />
                                        )}
                                    </>
                                )}
                            />
                        </h4>
                        {proseStale && (
                            <span
                                title={proseStale.reason}
                                className="text-xs font-semibold px-2.5 py-0.5 rounded-full border bg-tangerine-tint text-tangerine-800 border-tangerine-edge"
                            >
                                Text out of date
                            </span>
                        )}
                        {scene.user_edited && (
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full border text-gold-ink border-gold-edge">
                                Edited by you
                            </span>
                        )}
                        {scene.is_bridge_scene && (
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full border text-plum-800 border-plum-edge">
                                {BRIDGE_SCENE_LABEL}
                            </span>
                        )}
                    </div>
                    {(who || scene.setting || hasLens) && (
                        <div className="flex max-md:flex-col md:flex-wrap md:items-center gap-x-2 gap-y-0.5 text-xs text-ink-600">
                            {who}
                            {who && scene.setting && dot}
                            {short('setting')}
                            {hasLens && (
                                <>
                                    {(who || scene.setting) && dot}
                                    <span className="inline-flex items-center gap-1">
                                        <Icon
                                            name={narrativeModeIcon(lens, props.allNarrativeModes)}
                                            className="w-3.5 h-3.5 shrink-0 text-gold-ink"
                                        />
                                        {lensLabel(lens)}
                                    </span>
                                </>
                            )}
                        </div>
                    )}
                    {text && (
                        <p className="text-sm text-ink-700 leading-relaxed line-clamp-3 font-serif break-words">
                            {text}
                        </p>
                    )}
                </div>
            </div>

            <SceneRowActions {...props} totalScenes={scenes.length} openWriter={openWriter} />
            {readIdx !== null && (
                <SceneReader
                    scene={scenes[readIdx]}
                    number={numberOf(readIdx)}
                    people={props.people}
                    allNarrativeModes={props.allNarrativeModes}
                    enableNarrativeLenses={props.enableNarrativeLenses}
                    // Opened by a click on the card body, focus has nowhere to return to: the
                    // title takes it once the reader is gone.
                    onClose={() => {
                        setReading(null);
                        requestAnimationFrame(() => {
                            if (document.activeElement === document.body) titleRef.current?.focus();
                        });
                    }}
                    onStep={scenes.length > 1 ? (delta) => setReading(readIdx + delta) : undefined}
                    hasPrevious={readIdx > 0}
                    hasNext={readIdx < scenes.length - 1}
                    onPatch={(patch) => patchScene(readIdx, patch)}
                    openEditModal={openEditModal}
                    onWrite={() => openWriter(readIdx)}
                />
            )}
        </div>
    );
}
