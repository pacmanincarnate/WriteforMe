/**
 * @module views/structure/StructureActSequenceList
 * Accordion sequence list: sequence headers, scene rows, audio export, and expanded scene editing.
 */

import type React from 'react';
import { ChevronDown, ChevronRight, Download, EditButton, Loader2, Plus, SceneRow, Sparkles } from '@/components';
import { getStaleMeta, hasSceneProseEntry } from './structureViewHelpers';
import type { StructureSceneItem, StructureSequenceItem, StructureViewProps } from './structureViewTypes';

type StructureActSequenceListProps = Pick<
    StructureViewProps,
    | 'setView' | 'story' | 'setStory' | 'setSelectedSequence'
    | 'setSelectedScene' | 'expandedSequences' | 'toggleSequence' | 'loading'
    | 'enableNarrativeLenses' | 'allNarrativeModes' | 'getModeIcon' | 'getSceneProseText'
    | 'getSceneAudioStatus' | 'availableSceneAudioMap' | 'availableSequenceAudioMap' | 'isAnyAudioPlaying'
    | 'isExportingSceneAudio' | 'isExportingSequenceAudio' | 'isExportingStoryAudio' | 'handleAddScene'
    | 'handleDeleteScene' | 'handleMoveScene' | 'handleDownloadSceneAudio' | 'handleDownloadSequenceAudio'
    | 'playStoredOrLiveSceneAudio' | 'stopAllAudioPlayback' | 'requestSceneWeaving' | 'updateSceneBlueprint'
    | 'openEditModal' | 'showToast'
> & {
    actSequences: Array<StructureSequenceItem & { origIdx: number }>;
};

export function StructureActSequenceList({
    setView,
    story,
    setStory,
    setSelectedSequence,
    setSelectedScene,
    expandedSequences,
    toggleSequence,
    loading,
    enableNarrativeLenses,
    allNarrativeModes,
    getModeIcon,
    getSceneProseText,
    getSceneAudioStatus,
    availableSceneAudioMap,
    availableSequenceAudioMap,
    isAnyAudioPlaying,
    isExportingSceneAudio,
    isExportingSequenceAudio,
    isExportingStoryAudio,
    handleAddScene,
    handleDeleteScene,
    handleMoveScene,
    handleDownloadSceneAudio,
    handleDownloadSequenceAudio,
    playStoredOrLiveSceneAudio,
    stopAllAudioPlayback,
    requestSceneWeaving,
    updateSceneBlueprint,
    openEditModal,
    showToast,
    actSequences,
}: StructureActSequenceListProps) {
    return (
        <>
                                {/* Vertical Sequences Stack (Accordion) */}
                                <div className="divide-y divide-edge">
                                    {actSequences.map((sequence) => {
                                        const seqIdx = sequence.origIdx;
                                        const seqScenes = (story.scenes?.[String(seqIdx)] ||
                                            []) as StructureSceneItem[];
                                        const isExpanded = !!expandedSequences[seqIdx];

                                        let seqDrafted = 0;
                                        let seqReady = 0;
                                        seqScenes.forEach((_, sIdx) => {
                                            if (getSceneProseText(story, seqIdx, sIdx))
                                                seqDrafted++;
                                            if (
                                                getSceneAudioStatus(seqIdx, sIdx).status === 'ready'
                                            )
                                                seqReady++;
                                        });
                                        const showSeqAudioBtn =
                                            seqDrafted > 0 ||
                                            seqReady > 0 ||
                                            Boolean(availableSequenceAudioMap?.[String(seqIdx)]);

                                        return (
                                            <div
                                                key={seqIdx}
                                                className={`transition-colors ${
                                                    isExpanded
                                                        ? 'bg-surface border-l-4 border-gold'
                                                        : 'bg-inset hover:bg-lift border-l-4 border-transparent'
                                                }`}
                                            >
                                                <div
                                                    onClick={() => toggleSequence(seqIdx)}
                                                    className="p-5 cursor-pointer flex flex-col xl:flex-row xl:justify-between xl:items-center gap-3 select-none"
                                                >
                                                    <div className="flex items-start gap-3.5 flex-1 min-w-0">
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                toggleSequence(seqIdx);
                                                            }}
                                                            className="text-ink-400 hover:text-ink-800 p-1 rounded-lg hover:bg-wash transition-colors shrink-0 mt-0.5"
                                                        >
                                                            {isExpanded ? (
                                                                <ChevronDown size={17} />
                                                            ) : (
                                                                <ChevronRight size={17} />
                                                            )}
                                                        </button>
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex flex-wrap items-center gap-2 mb-1">
                                                                <span className="text-xs font-bold text-gold-ink uppercase bg-gold-tint border border-gold-edge px-2.5 py-0.5 rounded-full font-mono">
                                                                    Sequence{' '}
                                                                    {sequence.number || seqIdx + 1}
                                                                </span>
                                                                {sequence.sequence_function && (
                                                                    <span className="text-xs font-medium text-ink-600 bg-mist-100 border border-edge-strong px-2.5 py-0.5 rounded-md font-mono">
                                                                        {sequence.sequence_function}
                                                                    </span>
                                                                )}
                                                                {seqScenes.length > 0 && (
                                                                    <span className="text-xs font-semibold bg-mist-100 text-ink-600 px-2.5 py-0.5 rounded-full border border-edge-strong">
                                                                        {seqScenes.length}{' '}
                                                                        {seqScenes.length === 1
                                                                            ? 'scene'
                                                                            : 'scenes'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <h4 className="font-serif font-bold text-base text-ink-900 flex items-start gap-2">
                                                                <span className="min-w-0 break-words">
                                                                    {sequence.title}
                                                                </span>
                                                                <span
                                                                    onClick={(e) =>
                                                                        e.stopPropagation()
                                                                    }
                                                                >
                                                                    <EditButton
                                                                        title={`Sequence ${sequence.number || seqIdx + 1} Title`}
                                                                        value={sequence.title || ''}
                                                                        onSave={() =>
                                                                            openEditModal(
                                                                                `Sequence ${sequence.number || seqIdx + 1} Title`,
                                                                                sequence.title ||
                                                                                    '',
                                                                                (val) => {
                                                                                    setStory(
                                                                                        (prev) => {
                                                                                            const newSeqs =
                                                                                                [
                                                                                                    ...(prev.sequences ||
                                                                                                        [])
                                                                                                ];
                                                                                            newSeqs[
                                                                                                seqIdx
                                                                                            ] = {
                                                                                                ...(newSeqs[
                                                                                                    seqIdx
                                                                                                ] ||
                                                                                                    {}),
                                                                                                title: val
                                                                                            };
                                                                                            return {
                                                                                                ...prev,
                                                                                                sequences:
                                                                                                    newSeqs
                                                                                            };
                                                                                        }
                                                                                    );
                                                                                }
                                                                            )
                                                                        }
                                                                    />
                                                                </span>
                                                            </h4>
                                                            {sequence.tactical_question && (
                                                                <div className="text-xs text-ember-900 bg-ember-tint border border-ember-edge p-2.5 rounded-xl italic mt-1.5">
                                                                    <span className="font-bold uppercase text-xs not-italic text-ember-800 font-mono mr-1.5">
                                                                        Tactical Question:
                                                                    </span>
                                                                    {sequence.tactical_question}
                                                                </div>
                                                            )}
                                                            {sequence.four_corner_movement && (
                                                                <div className="text-xs text-gold-ink bg-gold-tint/40 border border-gold-edge/60 p-2.5 rounded-xl mt-1.5 flex items-start gap-2">
                                                                    <p className="flex-1 min-w-0 font-serif italic text-ink-800 break-words">
                                                                        <span className="font-bold uppercase not-italic text-gold-ink font-mono mr-1.5">
                                                                            ⚖️ Four-Corner
                                                                            Dialectic:
                                                                        </span>
                                                                        {
                                                                            sequence.four_corner_movement
                                                                        }
                                                                    </p>
                                                                    <span
                                                                        onClick={(e) =>
                                                                            e.stopPropagation()
                                                                        }
                                                                    >
                                                                        <EditButton
                                                                            title={`Sequence ${sequence.number || seqIdx + 1} Four-Corner Dialectic`}
                                                                            value={
                                                                                sequence.four_corner_movement
                                                                            }
                                                                            onSave={() =>
                                                                                openEditModal(
                                                                                    `Sequence ${sequence.number || seqIdx + 1} Four-Corner Dialectic`,
                                                                                    sequence.four_corner_movement ||
                                                                                        '',
                                                                                    (val) => {
                                                                                        setStory(
                                                                                            (
                                                                                                prev
                                                                                            ) => {
                                                                                                const newSeqs =
                                                                                                    [
                                                                                                        ...(prev.sequences ||
                                                                                                            [])
                                                                                                    ];
                                                                                                newSeqs[
                                                                                                    seqIdx
                                                                                                ] =
                                                                                                    {
                                                                                                        ...(newSeqs[
                                                                                                            seqIdx
                                                                                                        ] ||
                                                                                                            {}),
                                                                                                        four_corner_movement:
                                                                                                            val
                                                                                                    };
                                                                                                return {
                                                                                                    ...prev,
                                                                                                    sequences:
                                                                                                        newSeqs
                                                                                                };
                                                                                            }
                                                                                        );
                                                                                    }
                                                                                )
                                                                            }
                                                                        />
                                                                    </span>
                                                                </div>
                                                            )}
                                                            {(sequence.description ||
                                                                sequence.summary) && (
                                                                <p className="text-sm sm:text-[0.9375rem] text-ink-700 mt-2 line-clamp-3 leading-relaxed font-serif">
                                                                    {sequence.description ||
                                                                        sequence.summary}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div
                                                        className="flex items-center gap-2 shrink-0 self-end xl:self-auto"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        {showSeqAudioBtn && (
                                                            <button
                                                                onClick={() =>
                                                                    handleDownloadSequenceAudio(
                                                                        seqIdx
                                                                    )
                                                                }
                                                                disabled={
                                                                    isExportingSequenceAudio ||
                                                                    isExportingSceneAudio ||
                                                                    isExportingStoryAudio
                                                                }
                                                                className={`flex items-center gap-1 border px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all disabled:opacity-40 cursor-pointer ${
                                                                    seqDrafted > 0 &&
                                                                    seqReady >= seqDrafted
                                                                        ? 'bg-sage-tint hover:bg-sage-tint-strong border-sage-edge text-sage-800'
                                                                        : 'text-ink-600 hover:text-ink-900 bg-surface border-edge-strong hover:border-edge-300'
                                                                }`}
                                                                title={
                                                                    seqReady > 0
                                                                        ? `Stitch saved scene audio (${seqReady}/${seqDrafted || seqScenes.length}) and export Sequence ${sequence.number || seqIdx + 1} MP3`
                                                                        : `Generate & export Sequence ${sequence.number || seqIdx + 1} MP3`
                                                                }
                                                            >
                                                                {isExportingSequenceAudio ? (
                                                                    <Loader2
                                                                        size={12}
                                                                        className="animate-spin text-gold"
                                                                    />
                                                                ) : (
                                                                    <Download
                                                                        size={12}
                                                                        className={
                                                                            seqDrafted > 0 &&
                                                                            seqReady >= seqDrafted
                                                                                ? 'text-sage-700'
                                                                                : 'text-gold'
                                                                        }
                                                                    />
                                                                )}
                                                                <span>
                                                                    {seqReady > 0
                                                                        ? `MP3 ${seqReady}/${seqDrafted || seqScenes.length}`
                                                                        : 'MP3'}
                                                                </span>
                                                            </button>
                                                        )}
                                                        <button
                                                            onClick={() => {
                                                                setSelectedSequence(seqIdx);
                                                                setView('sequence_dashboard');
                                                            }}
                                                            className="bg-surface hover:bg-wash border border-edge-strong text-ink-700 px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all shadow-2xs cursor-pointer"
                                                        >
                                                            Dashboard
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (!isExpanded)
                                                                    toggleSequence(seqIdx);
                                                                handleAddScene(seqIdx);
                                                            }}
                                                            className="bg-surface hover:bg-wash border border-edge-strong text-ink-700 px-3 py-1.5 rounded-xl font-bold text-xs transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                                                            title="Add a new scene at the end of this sequence"
                                                        >
                                                            <Plus
                                                                size={12}
                                                                className="text-gold-ink"
                                                            />{' '}
                                                            Add Scene
                                                        </button>
                                                        {seqScenes.length === 0 && (
                                                            <button
                                                                onClick={() =>
                                                                    requestSceneWeaving(seqIdx)
                                                                }
                                                                disabled={loading}
                                                                className="shrink-0 bg-[#5B8A72] hover:bg-[#4a725e] px-3.5 py-1.5 rounded-xl font-bold text-xs text-white shadow-2xs transition-all active:scale-95 flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                                            >
                                                                <Sparkles
                                                                    size={11}
                                                                    fill="currentColor"
                                                                />{' '}
                                                                Weave Scenes
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Expanded Sequence View with Numbered Scene Rows */}
                                                {isExpanded && seqScenes.length > 0 && (
                                                    <div className="animate-fade-in border-t border-edge bg-surface">
                                                        <div className="divide-y divide-edge">
                                                            {seqScenes.map((s, si) => (
                                                                <SceneRow
                                                                    key={si}
                                                                    variant="structure"
                                                                    scene={s}
                                                                    sceneIdx={si}
                                                                    seqIdx={seqIdx}
                                                                    siblings={seqScenes}
                                                                    proseStale={getStaleMeta(
                                                                        story.prose?.[
                                                                            `${seqIdx}-${si}`
                                                                        ]
                                                                    )}
                                                                    sequence={sequence}
                                                                    getModeIcon={getModeIcon}
                                                                    allNarrativeModes={
                                                                        allNarrativeModes
                                                                    }
                                                                    openEditModal={openEditModal}
                                                                    onUpdateField={
                                                                        updateSceneBlueprint
                                                                    }
                                                                    onMoveScene={handleMoveScene}
                                                                    onAddSceneAfter={handleAddScene}
                                                                    setStory={
                                                                        setStory as unknown as NonNullable<
                                                                            React.ComponentProps<
                                                                                typeof SceneRow
                                                                            >['setStory']
                                                                        >
                                                                    }
                                                                    showToast={showToast}
                                                                    setSelectedSequence={
                                                                        setSelectedSequence
                                                                    }
                                                                    setSelectedScene={
                                                                        setSelectedScene
                                                                    }
                                                                    setView={setView}
                                                                    handleDeleteScene={
                                                                        handleDeleteScene
                                                                    }
                                                                    enableNarrativeLenses={
                                                                        enableNarrativeLenses
                                                                    }
                                                                    handleDownloadSceneAudio={
                                                                        handleDownloadSceneAudio
                                                                    }
                                                                    isExportingSceneAudio={
                                                                        isExportingSceneAudio
                                                                    }
                                                                    hasProse={hasSceneProseEntry(
                                                                        story.prose?.[
                                                                            `${seqIdx}-${si}`
                                                                        ]
                                                                    )}
                                                                    availableSceneAudioMap={
                                                                        availableSceneAudioMap
                                                                    }
                                                                    getSceneAudioStatus={
                                                                        getSceneAudioStatus
                                                                    }
                                                                    playStoredOrLiveSceneAudio={
                                                                        playStoredOrLiveSceneAudio
                                                                    }
                                                                    isAnyAudioPlaying={
                                                                        isAnyAudioPlaying
                                                                    }
                                                                    stopAllAudioPlayback={
                                                                        stopAllAudioPlayback
                                                                    }
                                                                />
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
        </>
    );
}
