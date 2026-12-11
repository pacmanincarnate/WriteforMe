/**
 * @module components/cards/SceneRow
 * Shared scene card row used by both Structure Outline (`variant="structure"`) and
 * Sequence Dashboard (`variant="dashboard"`).
 */

import { Icon } from '@/components/icons';
import { useRef, useState } from 'react';
import { EditButton } from '../common/EditButton';
import { InlineChoiceField } from '../common/InlineChoiceField';
import { SceneLensSelect } from './SceneLensSelect';
import { SceneReader } from './SceneReader';
import { isProactiveScene, sceneCastNames, valueShiftLabel } from './sceneReaderParts';
import { SceneRowActions } from './SceneRowActions';
import { SceneRowStatusBadges } from './SceneRowStatusBadges';

export interface SceneRowData {
    number?: string | number;
    title?: string;
    scene_type?: string;
    pov_character?: string;
    setting?: string;
    value_shift?: unknown;
    objective?: string;
    goal?: string;
    scene_events?: string;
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
    surface_activity?: string;
    the_hinge_moment?: string;
}

export interface SceneRowProps {
    variant: 'structure' | 'dashboard' | string;
    scene: SceneRowData;
    sceneIdx: number;
    seqIdx: number;
    totalScenes?: number;
    /** Every scene of the sequence, in order, so the reader can step to the ones beside this. */
    siblings?: SceneRowData[];
    sequence: { number?: number };
    proseStale?: { reason?: string } | null;
    getModeIcon: (modeKey: string) => string;
    allNarrativeModes?: Record<string, unknown>;
    openEditModal?: (title: string, initialValue: string, onSave: (val: string) => void) => void;
    onUpdateField?: (seqIdx: number, sceneIdx: number, patch: Record<string, unknown>) => void;
    onMoveScene?: (seqIdx: number, sceneIdx: number, delta: number) => void;
    onAddSceneAfter?: (seqIdx: number, insertIdx: number) => void;
    setStory?: (
        updater: (prev: {
            scenes: Record<string, Array<Record<string, unknown>>>;
            [key: string]: unknown;
        }) => {
            scenes: Record<string, Array<Record<string, unknown>>>;
            [key: string]: unknown;
        }
    ) => void;
    showToast?: (message: string) => void;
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

export function SceneRow({
    variant,
    scene: s,
    sceneIdx: si,
    seqIdx,
    siblings,
    totalScenes = siblings?.length || 1,
    sequence,
    proseStale,
    getModeIcon,
    allNarrativeModes = {},
    openEditModal,
    onUpdateField,
    onMoveScene,
    onAddSceneAfter,
    setStory,
    showToast,
    setSelectedSequence,
    setSelectedScene,
    setView,
    handleDeleteScene,
    enableNarrativeLenses = false,
    handleDownloadSceneAudio,
    isExportingSceneAudio,
    hasProse,
    availableSceneAudioMap = {},
    playStoredOrLiveSceneAudio,
    getSceneAudioStatus,
    isAnyAudioPlaying = false,
    stopAllAudioPlayback
}: SceneRowProps) {
    const isStructure = variant === 'structure';
    const isProactive = isProactiveScene(s);
    const vsLabel = valueShiftLabel(s.value_shift);
    const objectiveText = s.objective || s.goal || '';
    const eventsText = s.scene_events || '';

    const patchScene = (idx: number, patch: Record<string, unknown>, toastMsg?: string) => {
        if (typeof onUpdateField === 'function') {
            onUpdateField(seqIdx, idx, patch);
        } else if (typeof setStory === 'function') {
            setStory((prev) => {
                const newScenes = { ...prev.scenes };
                newScenes[`${seqIdx}`] = [...(newScenes[`${seqIdx}`] || [])];
                newScenes[`${seqIdx}`][idx] = {
                    ...(newScenes[`${seqIdx}`][idx] || {}),
                    ...patch,
                    user_edited: true
                };
                return { ...prev, scenes: newScenes };
            });
        }
        if (toastMsg && typeof showToast === 'function') showToast(toastMsg);
    };
    const applyPatch = (patch: Record<string, unknown>, toastMsg?: string) =>
        patchScene(si, patch, toastMsg);
    const openWriter = (idx: number) => {
        if (setSelectedSequence) setSelectedSequence(seqIdx);
        setSelectedScene(idx);
        setView('writer');
    };

    // The reader opens on this scene and can step to its neighbours.
    const [reading, setReading] = useState<number | null>(null);
    const scenes = siblings || [s];
    const readIdx = reading === null ? null : Math.min(reading, scenes.length - 1);
    const editingInline = useRef(false);
    const titleRef = useRef<HTMLButtonElement | null>(null);
    const openReader = (e: React.MouseEvent<HTMLElement>) => {
        const target = e.target as HTMLElement;
        // Clicks inside the reader reach here through React; they are not clicks on the card.
        if (!e.currentTarget.contains(target)) return;
        if (target.closest('button, a, input, select, textarea, label, [role="listbox"]')) return;
        // The click that ends an inline edit, or a text selection, is not a request to read.
        if (editingInline.current || window.getSelection()?.toString()) return;
        setReading(siblings ? si : 0);
    };

    const openFieldEdit = (
        label: string,
        currentVal: string | undefined,
        buildPatch: (val: string) => Record<string, unknown>
    ) => {
        if (typeof openEditModal !== 'function') return;
        openEditModal(`Scene ${s.number || si + 1} ${label}`, currentVal || '', (val) => {
            applyPatch(buildPatch(val), `Updated ${label}`);
        });
    };

    const castList = sceneCastNames(s);

    return (
        <div
            onPointerDownCapture={(e) => {
                editingInline.current = Boolean(e.currentTarget.querySelector('[role="combobox"]'));
            }}
            onClick={openReader}
            className={
                isStructure
                    ? 'scene-row p-5 hover:bg-inset group transition-colors cursor-pointer'
                    : 'scene-row p-4 sm:p-5 hover:bg-lift transition-colors group cursor-pointer'
            }
        >
            <div
                className={
                    isStructure
                        ? 'flex flex-col xl:flex-row xl:justify-between xl:items-start gap-4'
                        : 'flex flex-col xl:flex-row xl:justify-between xl:items-start gap-3'
                }
            >
                <div className="flex gap-3.5 flex-1 min-w-0">
                    <div
                        className={
                            isStructure
                                ? 'w-8 h-8 rounded-full bg-mist-100 border border-edge-strong flex items-center justify-center text-xs font-bold font-mono text-ink-700 shrink-0 mt-0.5'
                                : 'w-8 h-8 rounded-full bg-mist-100 border border-edge-strong flex items-center justify-center text-xs font-bold text-ink-700 shrink-0 font-mono'
                        }
                    >
                        {s.number || `${sequence.number || seqIdx + 1}.${si + 1}`}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold font-serif text-base text-ink-900 flex items-center gap-2 min-w-0 max-w-full">
                                <Icon
                                    name={getModeIcon(
                                        s.dominant_narrative_mode || 'BASELINE_NEUTRAL'
                                    )}
                                    className={`w-4 h-4 shrink-0 ${
                                        enableNarrativeLenses ? 'text-gold-ink' : 'text-ink-400'
                                    }`}
                                />
                                <InlineChoiceField
                                    label={`Scene ${s.number || si + 1} title`}
                                    value={s.title || ''}
                                    onCommit={(val) => applyPatch({ title: val }, 'Updated Title')}
                                    renderResting={(edit) => (
                                        <>
                                            <button
                                                ref={titleRef}
                                                type="button"
                                                onClick={() => setReading(siblings ? si : 0)}
                                                className="text-left cursor-pointer hover:text-gold-ink transition-colors min-w-0 break-words"
                                            >
                                                {s.title || `Scene ${si + 1}`}
                                            </button>
                                            {openEditModal && (
                                                <EditButton
                                                    title={`Scene ${s.number || si + 1} Title`}
                                                    onSave={edit}
                                                />
                                            )}
                                        </>
                                    )}
                                />
                            </h4>

                            <SceneRowStatusBadges
                                scene={s}
                                proseStale={proseStale}
                                openEditModal={openEditModal}
                                isStructure={isStructure}
                                isProactive={isProactive}
                                vsLabel={vsLabel}
                                castList={castList}
                                applyPatch={applyPatch}
                                openFieldEdit={openFieldEdit}
                            />
                        </div>

                        {Object.keys(allNarrativeModes).length > 0 && (
                            <div
                                className={`flex items-center gap-1.5 text-xs text-ink-600 ${
                                    enableNarrativeLenses ? '' : 'opacity-80'
                                }`}
                            >
                                <span className="text-xs font-mono uppercase text-ink-500 font-bold">
                                    Lens:
                                </span>
                                <SceneLensSelect
                                    value={s.dominant_narrative_mode}
                                    modes={allNarrativeModes}
                                    enabled={enableNarrativeLenses}
                                    onChange={(mode) =>
                                        applyPatch(
                                            { dominant_narrative_mode: mode },
                                            `Scene lens set to ${mode}`
                                        )
                                    }
                                />
                            </div>
                        )}

                        <div className="flex items-start gap-1.5 text-xs text-ink-800 font-medium">
                            <div className="flex-1 min-w-0">
                                <span className="text-ink-500 font-bold uppercase font-mono text-xs mr-1.5">
                                    Objective:
                                </span>
                                <span className={objectiveText ? '' : 'italic text-ink-400'}>
                                    {objectiveText || 'No objective set'}
                                </span>
                            </div>
                            {openEditModal && (
                                <EditButton
                                    title="Objective"
                                    value={objectiveText}
                                    onSave={() =>
                                        openFieldEdit('Objective', objectiveText, (val) => ({
                                            objective: val,
                                            goal: val
                                        }))
                                    }
                                />
                            )}
                        </div>

                        <div className="flex items-start gap-1.5">
                            <div className="flex-1 min-w-0">
                                {eventsText ? (
                                    <p
                                        className={
                                            isStructure
                                                ? 'text-xs sm:text-sm text-ink-700 leading-relaxed font-serif break-words whitespace-pre-wrap'
                                                : 'text-sm text-ink-700 leading-relaxed line-clamp-3 font-serif break-words whitespace-pre-wrap'
                                        }
                                    >
                                        {eventsText}
                                    </p>
                                ) : (
                                    <p className="text-xs italic text-ink-400 font-serif">
                                        No scene events planned yet.
                                    </p>
                                )}
                            </div>
                            {openEditModal && (
                                <EditButton
                                    title="Scene Events"
                                    value={eventsText}
                                    onSave={() =>
                                        openFieldEdit('Scene Events', eventsText, (val) => ({
                                            scene_events: val
                                        }))
                                    }
                                />
                            )}
                        </div>

                        {castList.length > 0 && (
                            <div
                                className={
                                    isStructure
                                        ? 'flex flex-wrap gap-1.5 pt-1'
                                        : 'flex flex-wrap gap-1.5 mt-1'
                                }
                            >
                                {castList.map((name, ni) => (
                                    <span
                                        key={ni}
                                        className="text-xs bg-mist-100 border border-edge-strong text-ink-600 px-2 py-0.5 rounded-full font-medium"
                                    >
                                        {name}
                                    </span>
                                ))}
                            </div>
                        )}

                        {isStructure && s.causality && (
                            <div className="text-xs text-ember-900 italic bg-ember-tint p-2 rounded-lg border border-ember-edge mt-1">
                                <span className="font-bold text-ember-800 uppercase not-italic font-mono text-xs mr-1">
                                    Causality ({s.causality.interaction_type || 'interaction'}):
                                </span>
                                {s.causality.justification || s.causality.rationale}
                            </div>
                        )}
                        {(s.surface_activity || s.the_hinge_moment) && (
                            <div className="text-xs bg-gold-tint/25 border border-gold-edge/50 p-2.5 rounded-lg mt-1.5 space-y-1">
                                {s.surface_activity && (
                                    <div className="text-ink-800">
                                        <span className="font-bold text-gold-ink font-mono text-[0.625rem] uppercase mr-1">
                                            Activity:
                                        </span>
                                        <span className="font-serif">{s.surface_activity}</span>
                                    </div>
                                )}
                                {s.the_hinge_moment && (
                                    <div className="text-ink-800">
                                        <span className="font-bold text-gold-ink font-mono text-[0.625rem] uppercase mr-1">
                                            Hinge Moment:
                                        </span>
                                        <span className="font-serif italic">
                                            {s.the_hinge_moment}
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                <SceneRowActions
                    sceneIdx={si}
                    seqIdx={seqIdx}
                    totalScenes={totalScenes}
                    onMoveScene={onMoveScene}
                    onAddSceneAfter={onAddSceneAfter}
                    handleDeleteScene={handleDeleteScene}
                    handleDownloadSceneAudio={handleDownloadSceneAudio}
                    isExportingSceneAudio={isExportingSceneAudio}
                    hasProse={hasProse}
                    availableSceneAudioMap={availableSceneAudioMap}
                    playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
                    getSceneAudioStatus={getSceneAudioStatus}
                    isAnyAudioPlaying={isAnyAudioPlaying}
                    stopAllAudioPlayback={stopAllAudioPlayback}
                    openWriter={openWriter}
                    isStructure={isStructure}
                />
            </div>
            {readIdx !== null && (
                <SceneReader
                    scene={scenes[readIdx]}
                    number={
                        scenes[readIdx].number || `${sequence.number || seqIdx + 1}.${readIdx + 1}`
                    }
                    allNarrativeModes={allNarrativeModes}
                    enableNarrativeLenses={enableNarrativeLenses}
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
                    onPatch={(patch, toast) => patchScene(readIdx, patch, toast)}
                    openEditModal={openEditModal}
                    onWrite={() => openWriter(readIdx)}
                />
            )}
        </div>
    );
}
