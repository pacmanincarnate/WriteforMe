/**
 * @module views/pipeline/PipelineAudioMode
 * Mode 2 of PipelineView: Dedicated Audio Production Studio showing overall progress,
 * 5 audio stages, scene-by-scene offline audio matrix, latest mastered artifact, and telemetry.
 */

import React from 'react';
import { AlertTriangle, History, Layers, Loader2, Pause, PenTool, Play, Terminal, XCircle } from '@/components';
import { formatAudioDuration, formatBytesCompact } from '@/domain/story';
import type { PipelineAudioModeProps } from './pipelineTypes';
import { PipelineAudioHero } from './PipelineAudioHero';
import { PipelineAudioStageList } from './PipelineAudioStageList';

export const PipelineAudioMode: React.FC<PipelineAudioModeProps> = ({
    story,
    audioProgress,
    isAudioAutopilotRunning,
    isAudioAutopilotQueued,
    audioAutopilotProgress,
    continuousAutopilot,
    promptLog,
    isAnyAudioPlaying,
    handleToggleAudioAutopilot,
    enterReaderMode,
    playSceneAudio,
    stopAllAudioPlayback,
    setPipelineDisplayMode,
    setSelectedSequence,
    setSelectedScene,
    setSettingsTab,
    setView
}) => {

    const latestAudioArtifact = audioAutopilotProgress?.lastCompletedScene || audioProgress.latestSavedAudio;
    const audioLogEntries = promptLog.filter((e) => e && (e.isAudio || e.stepId === 22)).slice(0, 10);

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Audio Production Hero Card */}
            <PipelineAudioHero
                audioProgress={audioProgress}
                isAudioAutopilotRunning={isAudioAutopilotRunning}
                isAudioAutopilotQueued={isAudioAutopilotQueued}
                audioAutopilotProgress={audioAutopilotProgress}
                continuousAutopilot={continuousAutopilot}
                handleToggleAudioAutopilot={handleToggleAudioAutopilot}
                enterReaderMode={enterReaderMode}
                setPipelineDisplayMode={setPipelineDisplayMode}
                setSettingsTab={setSettingsTab}
                setView={setView}
            />

            {/* 2-Column Audio Studio Detail Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column (5 Cols): 5 Unique Audio Production Stages */}
                <PipelineAudioStageList
                    story={story}
                    audioProgress={audioProgress}
                    isAudioAutopilotRunning={isAudioAutopilotRunning}
                    audioAutopilotProgress={audioAutopilotProgress}
                    enterReaderMode={enterReaderMode}
                    setSettingsTab={setSettingsTab}
                    setView={setView}
                />

                {/* Right Column (7 Cols): Scene-by-Scene Audio Matrix, Latest Mastered Audio, & Audio Telemetry */}
                <div className="lg:col-span-7 space-y-5">
                    {/* Scene-by-Scene Audio Production Matrix */}
                    <div className="p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Layers size={14} className="text-gold-ink" />
                                <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-700">
                                    Scene-by-Scene Audio Matrix
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-[0.6875rem] font-mono text-ink-500">
                                <span className="inline-flex items-center gap-1">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> Ready
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="w-2 h-2 rounded-full bg-gold" /> Rendering
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="w-2 h-2 rounded-full bg-amber-500" /> Stale
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="w-2 h-2 rounded-full bg-mist-300" /> Pending
                                </span>
                            </div>
                        </div>

                        {audioProgress.sequences.length === 0 ? (
                            <div className="p-6 rounded-xl bg-inset border border-edge text-center space-y-1">
                                <p className="font-serif text-sm text-ink-700 italic">No drafted scenes yet.</p>
                                <p className="text-xs text-ink-400">
                                    Once scenes are drafted, each scene will appear here with its offline audio status.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-3 max-h-[22.5rem] overflow-y-auto custom-scrollbar pr-1">
                                {audioProgress.sequences.map((seqGrp) => (
                                    <div key={seqGrp.seqIdx} className="p-3 rounded-xl bg-inset border border-edge space-y-2">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                            <span className="font-serif font-bold text-ink-900 truncate">
                                                Seq {seqGrp.number}: {seqGrp.title}
                                            </span>
                                            <span className="font-mono text-[0.6875rem] text-ink-500 shrink-0">
                                                {seqGrp.scenes.filter((s) => s.status === 'ready').length}/
                                                {seqGrp.scenes.length} ready
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {seqGrp.scenes.map((sc) => {
                                                const chipCls =
                                                    sc.status === 'rendering'
                                                        ? 'bg-gold-tint border-gold text-gold-ink ring-2 ring-gold/25 animate-pulse'
                                                        : sc.status === 'ready'
                                                          ? 'bg-sage-tint border-sage-edge text-sage-800 hover:brightness-95'
                                                          : sc.status === 'stale'
                                                            ? 'bg-ember-tint border-ember-edge text-ember-800 hover:brightness-95'
                                                            : sc.status === 'error'
                                                              ? 'bg-blush-tint border-blush-edge text-blush-800'
                                                              : 'bg-surface border-edge-strong text-ink-600 hover:border-gold-edge';

                                                return (
                                                    <button
                                                        key={`${sc.seqIdx}-${sc.sceneIdx}`}
                                                        type="button"
                                                        onClick={() => {
                                                            if (sc.status === 'ready') {
                                                                if (isAnyAudioPlaying) {
                                                                    stopAllAudioPlayback();
                                                                } else {
                                                                    playSceneAudio(sc.seqIdx, sc.sceneIdx, {
                                                                        autoplay: true,
                                                                        follow: false
                                                                    });
                                                                }
                                                            } else {
                                                                setSelectedSequence(sc.seqIdx);
                                                                setSelectedScene(sc.sceneIdx);
                                                                setView('writer');
                                                            }
                                                        }}
                                                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono flex items-center gap-1.5 transition-all cursor-pointer ${chipCls}`}
                                                        title={
                                                            sc.status === 'ready'
                                                                ? isAnyAudioPlaying
                                                                    ? 'Pause / Stop playing audio'
                                                                    : `${sc.label} ${sc.title} (${formatAudioDuration(sc.durationSec)}) — Click to preview audio`
                                                                : `${sc.label} ${sc.title} (${sc.status}) — Click to open scene in Studio`
                                                        }
                                                    >
                                                        {sc.status === 'rendering' ? (
                                                            <Loader2 size={11} className="animate-spin shrink-0" />
                                                        ) : sc.status === 'ready' ? (
                                                            isAnyAudioPlaying ? (
                                                                <Pause size={10} className="fill-current shrink-0" />
                                                            ) : (
                                                                <Play size={10} className="fill-current shrink-0" />
                                                            )
                                                        ) : sc.status === 'stale' ? (
                                                            <AlertTriangle size={10} className="shrink-0" />
                                                        ) : sc.status === 'error' ? (
                                                            <XCircle size={10} className="shrink-0" />
                                                        ) : (
                                                            <span className="w-1.5 h-1.5 rounded-full bg-mist-300 shrink-0" />
                                                        )}
                                                        <span className="font-bold">{sc.label}</span>
                                                        {sc.durationSec > 0 && (
                                                            <span className="text-[0.625rem] opacity-80">
                                                                {formatAudioDuration(sc.durationSec)}
                                                            </span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Latest Mastered Scene Audio Artifact */}
                    {latestAudioArtifact && (
                        <div className="p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <span className="text-[0.625rem] uppercase font-mono px-2 py-0.5 rounded-full bg-sage-tint border border-sage-edge text-sage-800 font-bold shrink-0">
                                        Latest Mastered Audio
                                    </span>
                                    <span className="font-serif font-bold text-ink-900 text-sm truncate">
                                        Scene {latestAudioArtifact.label}: {latestAudioArtifact.sceneTitle}
                                    </span>
                                </div>
                                <span className="text-xs font-mono text-ink-500 shrink-0">
                                    {formatAudioDuration(latestAudioArtifact.durationSec)} ·{' '}
                                    {formatBytesCompact(latestAudioArtifact.sizeBytes)}
                                </span>
                            </div>

                            <div className="text-xs text-ink-600 font-mono">
                                {latestAudioArtifact.seqTitle}
                                {latestAudioArtifact.cueCount > 0
                                    ? ` · ${latestAudioArtifact.cueCount} synchronized cues`
                                    : ''}
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() =>
                                        isAnyAudioPlaying
                                            ? stopAllAudioPlayback()
                                            : playSceneAudio(latestAudioArtifact.seqIdx, latestAudioArtifact.sceneIdx, {
                                                  autoplay: true,
                                                  follow: false
                                              })
                                    }
                                    className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-gold-ink bg-gold-tint hover:bg-gold-tint-strong border border-gold-edge flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                                    title={
                                        isAnyAudioPlaying
                                            ? 'Pause / Stop playing audio'
                                            : 'Preview mastered scene audio'
                                    }
                                >
                                    {isAnyAudioPlaying ? (
                                        <>
                                            <Pause size={12} className="fill-current" />
                                            <span>Pause Audio</span>
                                        </>
                                    ) : (
                                        <>
                                            <Play size={12} className="fill-current" />
                                            <span>Preview Audio</span>
                                        </>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedSequence(latestAudioArtifact.seqIdx);
                                        setSelectedScene(latestAudioArtifact.sceneIdx);
                                        setView('writer');
                                    }}
                                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-700 bg-surface hover:bg-wash border border-edge-strong flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                    <PenTool size={12} />
                                    <span>Open Scene</span>
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Audio Errors & Telemetry Feed */}
                    <div className="p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Terminal size={14} className="text-gold-ink" />
                                <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-700">
                                    Audio Stage Telemetry
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setView('logs')}
                                className="text-xs text-gold-ink hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                            >
                                <span>Full Log</span>
                                <History size={12} />
                            </button>
                        </div>

                        {audioAutopilotProgress?.recentErrors && audioAutopilotProgress.recentErrors.length > 0 && (
                            <div className="space-y-1.5">
                                {audioAutopilotProgress.recentErrors.map((errItem, idx) => (
                                    <div
                                        key={idx}
                                        className="px-3 py-2 rounded-xl bg-blush-tint border border-blush-edge text-xs text-blush-800 flex items-center justify-between gap-2"
                                    >
                                        <span className="font-mono font-bold truncate">
                                            {errItem.sceneLabel}: {errItem.message}
                                        </span>
                                        <span className="text-[0.625rem] font-mono shrink-0">{errItem.timestamp}</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        {audioLogEntries.length === 0 ? (
                            <div className="text-xs text-ink-400 italic py-4 text-center bg-inset rounded-xl border border-edge">
                                No audio synthesis telemetry recorded in this session yet.
                            </div>
                        ) : (
                            <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                                {audioLogEntries.map((entry) => (
                                    <div
                                        key={entry.id}
                                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-inset border border-edge text-xs"
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-[0.6875rem] font-mono text-ink-400 shrink-0">
                                                {entry.timestamp}
                                            </span>
                                            <span className="font-mono font-bold text-ink-800 truncate">
                                                {entry.function}
                                            </span>
                                        </div>
                                        <span
                                            className={`text-[0.625rem] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                                                entry.status === 'success'
                                                    ? 'bg-sage-tint border-sage-edge text-sage-800'
                                                    : entry.status === 'error'
                                                      ? 'bg-blush-tint border-blush-edge text-blush-800'
                                                      : 'bg-gold-tint border-gold-edge text-gold-ink'
                                            }`}
                                        >
                                            {entry.status === 'success'
                                                ? 'DONE'
                                                : entry.status === 'error'
                                                  ? 'FAIL'
                                                  : 'RUN'}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
