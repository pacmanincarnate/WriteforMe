/**
 * @module components/cards/SceneRow
 * Shared scene card row used by both Structure Outline (`variant="structure"`) and
 * Sequence Dashboard (`variant="dashboard"`).
 */

import {
    ChevronDown,
    ChevronUp,
    Download,
    Edit3,
    Icon,
    Loader2,
    Pause,
    Play,
    Plus,
    Trash2
} from '@/components/icons';
import { useRef, useState } from 'react';
import { EditButton } from '../common/EditButton';
import { InlineChoiceField } from '../common/InlineChoiceField';
import { SceneLensSelect } from './SceneLensSelect';
import { SceneReader } from './SceneReader';
import { isProactiveScene, sceneCastNames, valueShiftLabel } from './sceneReaderParts';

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
    cast_names?: unknown;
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

                            {proseStale && (
                                <span
                                    title={proseStale.reason}
                                    className="text-xs font-bold px-2.5 py-0.5 rounded-full border bg-tangerine-tint text-tangerine-800 border-tangerine-edge"
                                >
                                    Prose out of date
                                </span>
                            )}
                            {s.user_edited && (
                                <span
                                    className="text-[0.6875rem] font-bold font-mono uppercase px-2 py-0.5 rounded-full border bg-gold-tint/50 text-gold-ink border-gold-edge"
                                    title="Manually edited by user — protected from Continuity Bridge overwrites"
                                >
                                    Edited
                                </span>
                            )}
                            {s.is_bridge_scene && (
                                <span className="text-[0.6875rem] font-bold font-mono uppercase px-2 py-0.5 rounded-full border bg-plum-tint/40 text-plum-800 border-plum-edge">
                                    Bridge
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    applyPatch(
                                        { scene_type: isProactive ? 'REACTIVE' : 'PROACTIVE' },
                                        `Scene type set to ${isProactive ? 'REACTIVE' : 'PROACTIVE'}`
                                    )
                                }
                                className={`text-xs font-bold uppercase px-2.5 py-0.5 cursor-pointer transition-opacity hover:opacity-80 ${
                                    isStructure
                                        ? 'rounded-md border font-mono'
                                        : 'rounded-full border'
                                } ${
                                    isProactive
                                        ? 'bg-sage-tint border-sage-edge text-sage-800'
                                        : 'bg-ember-tint border-ember-edge text-ember-800'
                                }`}
                                title="Click to toggle Proactive / Reactive scene type"
                            >
                                {isProactive
                                    ? isStructure
                                        ? 'Proactive Scene (Action)'
                                        : 'Proactive Scene'
                                    : isStructure
                                      ? 'Reactive Sequel (Reflection)'
                                      : 'Reactive Sequel'}
                            </button>
                            <span className="inline-flex items-center gap-1 max-w-full min-w-0 text-xs font-medium text-ink-700 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono">
                                <span className="shrink-0">POV:</span>
                                {openEditModal ? (
                                    <InlineChoiceField
                                        label="POV character"
                                        value={s.pov_character || ''}
                                        placeholder="Unset"
                                        allowEmpty
                                        options={castList.map((name) => ({
                                            value: name,
                                            label: name
                                        }))}
                                        onCommit={(val) =>
                                            applyPatch(
                                                { pov_character: val },
                                                'Updated POV Character'
                                            )
                                        }
                                    />
                                ) : (
                                    <span>{s.pov_character || 'Unset'}</span>
                                )}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-700 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono max-w-[16.25rem]">
                                <span>Setting:</span>
                                {openEditModal ? (
                                    <InlineChoiceField
                                        label="Setting"
                                        value={s.setting || ''}
                                        placeholder="Unset"
                                        allowEmpty
                                        onCommit={(val) =>
                                            applyPatch({ setting: val }, 'Updated Setting')
                                        }
                                        className="[&>span]:truncate"
                                    />
                                ) : (
                                    <span className="truncate">{s.setting || 'Unset'}</span>
                                )}
                            </span>
                            {vsLabel && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-700 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono">
                                    <span>Shift: {vsLabel}</span>
                                </span>
                            )}
                            {(s.transition_jump || openEditModal) && (
                                <span
                                    className={
                                        isStructure
                                            ? 'inline-flex items-center gap-1 text-xs font-medium text-ink-600 bg-mist-100 border border-edge-strong px-2 py-0.5 rounded-md font-mono'
                                            : 'inline-flex items-center gap-1 text-xs font-medium text-ink-600 bg-mist-100 border border-edge-strong px-2.5 py-0.5 rounded-full font-mono'
                                    }
                                >
                                    <span>Jump: {s.transition_jump || 'Unset'}</span>
                                    {openEditModal && (
                                        <EditButton
                                            title="Transition Jump"
                                            value={s.transition_jump}
                                            onSave={() =>
                                                openFieldEdit(
                                                    'Transition Jump',
                                                    s.transition_jump,
                                                    (val) => ({ transition_jump: val })
                                                )
                                            }
                                        />
                                    )}
                                </span>
                            )}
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

                <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 self-end xl:self-auto shrink-0">
                    {hasProse &&
                        (() => {
                            const rawAudioStatus =
                                typeof getSceneAudioStatus === 'function'
                                    ? getSceneAudioStatus(seqIdx, si)
                                    : availableSceneAudioMap?.[`${seqIdx}-${si}`]
                                      ? 'ready'
                                      : 'none';
                            const audioStatus =
                                typeof rawAudioStatus === 'string'
                                    ? rawAudioStatus
                                    : rawAudioStatus?.status || 'none';
                            const hasSaved = audioStatus !== 'none';
                            const isStale = audioStatus === 'stale';
                            return (
                                <div className="flex items-center gap-1.5">
                                    {playStoredOrLiveSceneAudio && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                isAnyAudioPlaying && stopAllAudioPlayback
                                                    ? stopAllAudioPlayback()
                                                    : playStoredOrLiveSceneAudio(seqIdx, si, {
                                                          enterReader: true,
                                                          syncView: true
                                                      })
                                            }
                                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer border ${
                                                isAnyAudioPlaying
                                                    ? 'bg-gold-tint hover:bg-gold-tint/80 border-gold-edge text-gold-ink'
                                                    : isStale
                                                      ? 'bg-amber-50/90 hover:bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950/30 dark:border-amber-700/60 dark:text-amber-300'
                                                      : hasSaved
                                                        ? 'bg-sage-tint hover:bg-sage-tint-strong border-sage-edge text-sage-800'
                                                        : 'bg-surface hover:bg-lift border-edge-strong text-ink-700 hover:text-ink-900'
                                            }`}
                                            title={
                                                isAnyAudioPlaying
                                                    ? 'Pause / Stop playing audio'
                                                    : isStale
                                                      ? 'Listen in Reader (saved audio is outdated — prose changed)'
                                                      : hasSaved
                                                        ? 'Listen in Reader (saved offline MP3 ready)'
                                                        : 'Listen in Reader'
                                            }
                                        >
                                            {isAnyAudioPlaying ? (
                                                <Pause
                                                    size={12}
                                                    className="fill-current text-gold-ink"
                                                />
                                            ) : (
                                                <Play
                                                    size={12}
                                                    className={`fill-current ${
                                                        isStale
                                                            ? 'text-amber-600'
                                                            : hasSaved
                                                              ? 'text-sage-700'
                                                              : 'text-gold-ink'
                                                    }`}
                                                />
                                            )}
                                            <span className="hidden sm:inline text-[0.6875rem]">
                                                {isAnyAudioPlaying ? 'Pause' : 'Listen'}
                                            </span>
                                        </button>
                                    )}
                                    {handleDownloadSceneAudio && (
                                        <button
                                            type="button"
                                            onClick={() => handleDownloadSceneAudio(seqIdx, si)}
                                            disabled={isExportingSceneAudio}
                                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all disabled:opacity-40 cursor-pointer border ${
                                                isStale
                                                    ? 'bg-amber-50/90 hover:bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950/30 dark:border-amber-700/60 dark:text-amber-300'
                                                    : hasSaved
                                                      ? 'bg-sage-tint hover:bg-sage-tint-strong border-sage-edge text-sage-800'
                                                      : 'bg-surface hover:bg-lift border-edge-strong text-ink-600 hover:text-ink-900'
                                            }`}
                                            title={
                                                isStale
                                                    ? 'Download saved MP3 (prose changed since generation — regenerate in Writer to update)'
                                                    : hasSaved
                                                      ? 'Download saved Scene MP3'
                                                      : 'Generate & Download Scene MP3'
                                            }
                                        >
                                            {isExportingSceneAudio ? (
                                                <Loader2
                                                    size={12}
                                                    className="animate-spin text-gold-ink"
                                                />
                                            ) : (
                                                <Download
                                                    size={12}
                                                    className={
                                                        isStale
                                                            ? 'text-amber-600'
                                                            : hasSaved
                                                              ? 'text-sage-700'
                                                              : 'text-gold-ink'
                                                    }
                                                />
                                            )}
                                            <span className="text-[0.6875rem] font-mono">
                                                {isStale ? 'MP3 ↻' : hasSaved ? 'MP3 ✓' : 'MP3'}
                                            </span>
                                        </button>
                                    )}
                                </div>
                            );
                        })()}
                    {onMoveScene && (
                        <div className="inline-flex items-center rounded-xl border border-edge-strong bg-surface overflow-hidden">
                            <button
                                type="button"
                                onClick={() => onMoveScene(seqIdx, si, -1)}
                                disabled={si === 0}
                                className="p-1.5 text-ink-500 hover:text-ink-900 hover:bg-lift disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                title="Move Scene Up"
                            >
                                <ChevronUp size={13} />
                            </button>
                            <button
                                type="button"
                                onClick={() => onMoveScene(seqIdx, si, 1)}
                                disabled={si >= totalScenes - 1}
                                className="p-1.5 text-ink-500 hover:text-ink-900 hover:bg-lift disabled:opacity-30 disabled:cursor-not-allowed transition-colors border-l border-edge cursor-pointer"
                                title="Move Scene Down"
                            >
                                <ChevronDown size={13} />
                            </button>
                        </div>
                    )}
                    {onAddSceneAfter && (
                        <button
                            type="button"
                            onClick={() => onAddSceneAfter(seqIdx, si + 1)}
                            className="p-1.5 text-ink-600 hover:text-gold-ink bg-surface hover:bg-gold-tint/30 border border-edge-strong rounded-xl transition-colors cursor-pointer"
                            title="Insert Scene Below"
                        >
                            <Plus size={14} />
                        </button>
                    )}
                    <button
                        onClick={() => openWriter(si)}
                        className={
                            isStructure
                                ? 'text-ink-800 hover:text-ink-900 flex items-center gap-1.5 bg-surface border border-edge-strong hover:border-edge-300 px-3 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer'
                                : 'bg-surface hover:bg-lift border border-edge-strong text-ink-800 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all flex items-center gap-1.5 cursor-pointer'
                        }
                        title="Write Scene"
                    >
                        <Edit3 size={13} className="text-gold-ink" /> Write
                    </button>
                    <button
                        onClick={() => handleDeleteScene(seqIdx, si)}
                        className="text-ink-400 hover:text-blush-600 p-1.5 rounded-lg hover:bg-blush-tint transition-colors cursor-pointer"
                        title="Delete Scene"
                    >
                        <Trash2 size={15} />
                    </button>
                </div>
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
