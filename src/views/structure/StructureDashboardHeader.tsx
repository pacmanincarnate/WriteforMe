/**
 * @module views/structure/StructureDashboardHeader
 * Sequence / chapter dashboard header: progress, playback, export, and weaving controls.
 */

import { VIEW_LABELS } from '@/config';
import { ArrowLeft, BookOpen, Download, EditButton, Feather, Headphones, Loader2, Pause, RefreshCw } from '@/components';
import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import { parseMarkdown } from '@/utils';
import type { StructureSceneItem, StructureSequenceItem, StructureViewProps } from './structureViewTypes';

type StructureDashboardHeaderProps = Pick<
    StructureViewProps,
    | 'setView'
    | 'story'
    | 'setStory'
    | 'selectedSequence'
    | 'loading'
    | 'isAnyAudioPlaying'
    | 'isExportingSceneAudio'
    | 'isExportingSequenceAudio'
    | 'isExportingStoryAudio'
    | 'enterReaderMode'
    | 'handleDownloadSequenceAudio'
    | 'playSceneAudio'
    | 'stopAllAudioPlayback'
    | 'requestSceneWeaving'
    | 'openEditModal'
> & {
    sequence: StructureSequenceItem;
    dashScenes: StructureSceneItem[];
    dashDrafted: number;
    dashReady: number;
    firstPlayableIdx: number;
    hasAudioOrProse: boolean;
    allReady: boolean;
};

export function StructureDashboardHeader({
    setView,
    story,
    setStory,
    selectedSequence,
    loading,
    isAnyAudioPlaying,
    isExportingSceneAudio,
    isExportingSequenceAudio,
    isExportingStoryAudio,
    enterReaderMode,
    handleDownloadSequenceAudio,
    playSceneAudio,
    stopAllAudioPlayback,
    requestSceneWeaving,
    openEditModal,
    sequence,
    dashScenes,
    dashDrafted,
    dashReady,
    firstPlayableIdx,
    hasAudioOrProse,
    allReady,
}: StructureDashboardHeaderProps) {
    if (selectedSequence === null) return null;

    return (
                <div className="bg-surface p-6 sm:p-8 rounded-2xl border border-edge shadow-sm flex flex-col">
                    <div className="contents xl:flex xl:items-center xl:justify-between xl:gap-4 xl:mb-5">
                        <button
                            onClick={() => setView('structure')}
                            className="text-xs text-ink-500 flex items-center gap-1.5 hover:text-ink-900 transition-colors font-medium self-start max-xl:mb-4 xl:self-auto"
                        >
                            <ArrowLeft size={13} /> {VIEW_LABELS.structure}
                        </button>
                        <div className="flex items-center gap-2 flex-wrap max-xl:order-1 max-xl:mt-4">
                            <button
                                onClick={() => enterReaderMode(selectedSequence, 0)}
                                className={`px-3.5 py-2.5 rounded-xl font-bold text-xs transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                                    dashScenes.length > 0
                                        ? 'bg-btn hover:bg-btn-hover text-btn-ink shadow-sm'
                                        : 'bg-surface hover:bg-lift text-ink-800 border border-edge-strong shadow-2xs'
                                }`}
                            >
                                <BookOpen
                                    size={13}
                                    className={
                                        dashScenes.length > 0 ? 'text-btn-accent' : 'text-gold-ink'
                                    }
                                />{' '}
                                Read Sequence
                            </button>
                            {hasAudioOrProse && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (isAnyAudioPlaying) {
                                            stopAllAudioPlayback();
                                            return;
                                        }
                                        enterReaderMode(selectedSequence, firstPlayableIdx);
                                        setTimeout(
                                            () =>
                                                playSceneAudio(selectedSequence, firstPlayableIdx, {
                                                    autoplay: true,
                                                    follow: true
                                                }),
                                            80
                                        );
                                    }}
                                    className={`border px-3.5 py-2.5 rounded-xl font-bold text-xs shadow-2xs transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                                        isAnyAudioPlaying
                                            ? 'bg-gold-tint hover:bg-gold/25 border-gold-edge text-gold-ink'
                                            : dashReady > 0
                                              ? 'bg-sage-tint hover:bg-sage-tint-strong border-sage-edge text-sage-900'
                                              : 'bg-gold-tint hover:bg-gold/25 border-gold-edge text-gold-ink'
                                    }`}
                                    title={
                                        isAnyAudioPlaying
                                            ? 'Pause / Stop playing audio'
                                            : dashReady > 0
                                              ? 'Listen to Sequence starting with saved audio'
                                              : 'Listen to Sequence with live narration'
                                    }
                                >
                                    {isAnyAudioPlaying ? (
                                        <Pause size={13} className="fill-current text-gold-ink" />
                                    ) : (
                                        <Headphones
                                            size={13}
                                            className={
                                                dashReady > 0 ? 'text-sage-800' : 'text-gold-ink'
                                            }
                                        />
                                    )}
                                    <span>{isAnyAudioPlaying ? 'Pause' : 'Listen'}</span>
                                </button>
                            )}
                            {hasAudioOrProse && (
                                <button
                                    onClick={() => handleDownloadSequenceAudio(selectedSequence)}
                                    disabled={
                                        isExportingSequenceAudio ||
                                        isExportingSceneAudio ||
                                        isExportingStoryAudio
                                    }
                                    className={`border px-3.5 py-2.5 rounded-xl font-bold text-xs shadow-2xs transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                                        allReady
                                            ? 'bg-sage-tint hover:bg-sage-tint-strong border-sage-edge text-sage-800'
                                            : 'bg-surface hover:bg-lift text-ink-800 border-edge-strong'
                                    }`}
                                    title={
                                        dashReady > 0
                                            ? `Stitch saved scene audio (${dashReady}/${dashDrafted || dashScenes.length}) into a Sequence MP3`
                                            : 'Generate & export Sequence MP3'
                                    }
                                >
                                    {isExportingSequenceAudio ? (
                                        <Loader2 size={13} className="animate-spin text-gold" />
                                    ) : (
                                        <Download
                                            size={13}
                                            className={allReady ? 'text-sage-700' : 'text-gold'}
                                        />
                                    )}
                                    <span>
                                        {isExportingSequenceAudio
                                            ? 'Exporting MP3...'
                                            : dashReady > 0
                                              ? `Sequence MP3 (${dashReady}/${dashDrafted || dashScenes.length})`
                                              : 'Sequence MP3'}
                                    </span>
                                </button>
                            )}
                            <button
                                onClick={() => requestSceneWeaving(selectedSequence)}
                                disabled={loading}
                                className={`shrink-0 px-3.5 py-2.5 rounded-xl font-bold text-xs transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
                                    dashScenes.length > 0
                                        ? 'bg-surface hover:bg-lift text-ink-800 border border-edge-strong shadow-2xs'
                                        : 'bg-btn hover:bg-btn-hover text-btn-ink shadow-sm'
                                }`}
                            >
                                {dashScenes.length > 0 ? (
                                    <RefreshCw size={13} className="text-gold-ink" />
                                ) : (
                                    <Feather size={13} className="text-btn-accent" />
                                )}{' '}
                                {dashScenes.length > 0 ? 'Re-Weave Scenes' : 'Weave Scenes'}
                            </button>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="text-xs font-mono font-bold text-gold-ink uppercase bg-gold-tint border border-gold-edge px-2.5 py-0.5 rounded-full">
                            Act{' '}
                            {parseActNumber(
                                sequence.parent_act,
                                actForSequence(sequence.number || selectedSequence + 1, formOf(story))
                            )}{' '}
                            — Sequence {sequence.number || selectedSequence + 1}
                        </span>
                        {sequence.sequence_function && (
                            <span className="text-xs font-bold text-ink-700 bg-mist-100 border border-edge-strong px-2.5 py-0.5 rounded-full">
                                {sequence.sequence_function}
                            </span>
                        )}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-serif font-bold text-ink-900 flex items-center gap-2 tracking-tight">
                        {sequence.title}
                        <EditButton
                            title="Sequence Title"
                            value={sequence.title || ''}
                            onSave={() =>
                                openEditModal('Sequence Title', sequence.title || '', (val) => {
                                    setStory((prev) => {
                                        const newSeqs = [...(prev.sequences || [])];
                                        newSeqs[selectedSequence] = {
                                            ...(newSeqs[selectedSequence] || {}),
                                            title: val
                                        };
                                        return { ...prev, sequences: newSeqs };
                                    });
                                })
                            }
                        />
                    </h2>
                    {(sequence.tactical_question || sequence.four_corner_movement) && (
                        <div className="grid gap-3 mt-4 items-start max-xl:order-1 xl:grid-flow-col xl:auto-cols-fr">
                            {sequence.tactical_question && (
                                <div className="text-xs text-ember-900 bg-ember-tint border border-ember-edge p-3 rounded-xl italic">
                                    <span className="font-bold uppercase text-xs not-italic text-ember-800 font-mono mr-1.5">
                                        Tactical Question:
                                    </span>
                                    {sequence.tactical_question}
                                </div>
                            )}
                            {sequence.four_corner_movement && (
                                <div className="text-xs text-gold-ink bg-gold-tint/40 border border-gold-edge/60 p-3 rounded-xl flex items-start gap-2">
                                    <p className="flex-1 min-w-0 font-serif italic text-ink-800 break-words">
                                        <span className="font-bold uppercase not-italic text-gold-ink font-mono mr-1.5">
                                            ⚖️ Four-Corner Dialectic:
                                        </span>
                                        {sequence.four_corner_movement}
                                    </p>
                                    <EditButton
                                        title="Sequence Four-Corner Dialectic"
                                        value={sequence.four_corner_movement}
                                        onSave={() =>
                                            openEditModal(
                                                'Sequence Four-Corner Dialectic',
                                                sequence.four_corner_movement || '',
                                                (val) => {
                                                    setStory((prev) => {
                                                        const newSeqs = [...(prev.sequences || [])];
                                                        newSeqs[selectedSequence] = {
                                                            ...(newSeqs[selectedSequence] || {}),
                                                            four_corner_movement: val
                                                        };
                                                        return { ...prev, sequences: newSeqs };
                                                    });
                                                }
                                            )
                                        }
                                    />
                                </div>
                            )}
                        </div>
                    )}
                    {(sequence.description || sequence.summary) && (
                        <div className="text-base text-ink-800 mt-5 flex items-start gap-3 leading-relaxed max-xl:order-1">
                            <div
                                className="prose dark:prose-invert max-w-none xl:columns-2 xl:gap-x-10 [&>:first-child]:mt-0 [&_ul_ul]:pl-0 [&_ul_ul]:-ml-[0.125em] [&_li:not(:has(ul))]:break-inside-avoid [&_p]:break-inside-avoid flex-1 min-w-0 text-[0.9375rem] sm:text-base text-ink-800 font-serif leading-relaxed break-words"
                                dangerouslySetInnerHTML={{
                                    __html: parseMarkdown(
                                        sequence.description || sequence.summary || ''
                                    )
                                }}
                            />
                            <EditButton
                                title="Sequence Description"
                                value={sequence.description || sequence.summary || ''}
                                onSave={() =>
                                    openEditModal(
                                        'Sequence Description',
                                        sequence.description || sequence.summary || '',
                                        (val) => {
                                            setStory((prev) => {
                                                const newSeqs = [...(prev.sequences || [])];
                                                newSeqs[selectedSequence] = {
                                                    ...(newSeqs[selectedSequence] || {}),
                                                    description: val,
                                                    summary: val
                                                };
                                                return { ...prev, sequences: newSeqs };
                                            });
                                        }
                                    )
                                }
                            />
                        </div>
                    )}
                </div>
    );
}
