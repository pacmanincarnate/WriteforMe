/**
 * @module views/pipeline/PipelineAudioHero
 * Audio production hero card: overall progress, autopilot state, and studio controls.
 */

import React from 'react';
import { BookOpen, Clock, Headphones, Mic, Pause, Radio, Settings, Sparkles, X } from '@/components';
import { formatAudioDuration } from '@/domain/story';
import type { PipelineAudioModeProps } from './pipelineTypes';

type PipelineAudioHeroProps = Pick<
    PipelineAudioModeProps,
    | 'audioProgress'
    | 'isAudioAutopilotRunning'
    | 'isAudioAutopilotQueued'
    | 'audioAutopilotProgress'
    | 'continuousAutopilot'
    | 'handleToggleAudioAutopilot'
    | 'enterReaderMode'
    | 'setPipelineDisplayMode'
    | 'setSettingsTab'
    | 'setView'
>;

export const PipelineAudioHero: React.FC<PipelineAudioHeroProps> = ({
    audioProgress,
    isAudioAutopilotRunning,
    isAudioAutopilotQueued,
    audioAutopilotProgress,
    continuousAutopilot,
    handleToggleAudioAutopilot,
    enterReaderMode,
    setPipelineDisplayMode,
    setSettingsTab,
    setView,
}) => {
    return (
            <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-edge shadow-sm space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <div className="relative flex items-center justify-center w-4 h-4 shrink-0">
                                <span
                                    className={`animate-ping absolute inline-flex h-full w-full rounded-full ${
                                        isAudioAutopilotRunning ? 'bg-gold opacity-75' : 'bg-emerald-500 opacity-30'
                                    }`}
                                />
                                <span
                                    className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                                        isAudioAutopilotRunning ? 'bg-gold' : 'bg-emerald-500'
                                    }`}
                                />
                            </div>
                            <span className="font-mono text-xs font-bold uppercase tracking-wider text-ink-600">
                                {isAudioAutopilotRunning
                                    ? 'Audio Autopilot Active'
                                    : isAudioAutopilotQueued
                                      ? 'Audio Autopilot Queued Behind Novel Autopilot'
                                      : audioProgress.allAudioComplete
                                        ? 'Full Audio Library Ready'
                                        : 'Audio Studio Standing By'}
                            </span>
                            <span className="text-[0.625rem] font-mono font-bold px-2.5 py-0.5 rounded-full bg-plum-tint border border-plum-edge text-plum-800">
                                {audioProgress.backendLabel}
                            </span>
                        </div>
                        <h3 className="font-serif font-bold text-xl sm:text-2xl text-ink-900 tracking-tight">
                            Multi-Voice Audio Drama Production
                        </h3>
                    </div>

                    <div className="flex items-baseline gap-2 bg-inset border border-edge-strong rounded-2xl px-4 py-3 shrink-0">
                        <span className="text-3xl sm:text-4xl font-serif font-bold text-gold-ink tabular-nums">
                            {audioProgress.overallPct}%
                        </span>
                        <span className="text-[0.6875rem] font-mono uppercase tracking-wider text-ink-500 font-semibold">
                            Mastered
                        </span>
                    </div>
                </div>

                {/* Overall Audio Progress Bar & KPI Row */}
                <div className="space-y-2">
                    <div className="w-full h-2.5 bg-mist-200 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-gold rounded-full transition-all duration-700 ease-out"
                            style={{
                                width: `${Math.max(audioProgress.overallPct, audioProgress.overallPct > 0 ? 3 : 0)}%`
                            }}
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        <div className="p-3 rounded-xl bg-inset border border-edge">
                            <div className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold">
                                Scenes Ready
                            </div>
                            <div className="text-sm font-serif font-bold text-ink-900 mt-0.5 tabular-nums">
                                {audioProgress.readyCount} / {audioProgress.totalDrafted}
                            </div>
                        </div>
                        <div
                            className={`p-3 rounded-xl border ${
                                audioProgress.staleCount > 0
                                    ? 'bg-ember-tint/60 border-ember-edge'
                                    : 'bg-inset border-edge'
                            }`}
                        >
                            <div className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold">
                                Needs Refresh
                            </div>
                            <div
                                className={`text-sm font-serif font-bold mt-0.5 tabular-nums ${
                                    audioProgress.staleCount > 0 ? 'text-ember-800' : 'text-ink-900'
                                }`}
                            >
                                {audioProgress.staleCount} stale
                            </div>
                        </div>
                        <div className="p-3 rounded-xl bg-inset border border-edge">
                            <div className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold">
                                Total Runtime
                            </div>
                            <div className="text-sm font-serif font-bold text-ink-900 mt-0.5 tabular-nums">
                                {formatAudioDuration(audioProgress.totalDurationSec)}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Currently Producing Focus Panel */}
                {isAudioAutopilotRunning && audioAutopilotProgress ? (
                    <div className="p-4 rounded-xl bg-gold-tint/35 border border-gold-edge space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[0.625rem] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-gold-tint text-gold-ink border border-gold-edge">
                                    <Radio size={10} className="animate-pulse" />
                                    Synthesizing Now
                                </span>
                                {(audioAutopilotProgress.currentSceneOrder || 0) > 0 && (
                                    <span className="text-xs font-mono font-bold text-ink-700">
                                        Scene {audioAutopilotProgress.currentSceneOrder} of{' '}
                                        {audioAutopilotProgress.totalEligibleScenes}
                                    </span>
                                )}
                            </div>
                            <span className="text-xs font-mono font-bold text-gold-ink">
                                {audioAutopilotProgress.stageLabel} · {audioAutopilotProgress.stagePct || 0}%
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-serif font-bold text-base text-ink-900">
                                {audioAutopilotProgress.currentSeqIdx !== null &&
                                audioAutopilotProgress.currentSeqIdx !== undefined
                                    ? `Seq ${audioAutopilotProgress.currentSeqIdx + 1}: ${audioAutopilotProgress.currentSeqTitle} › ${audioAutopilotProgress.currentSceneLabel}: ${audioAutopilotProgress.currentSceneTitle}`
                                    : 'Scanning Story Scenes...'}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {audioAutopilotProgress.activeSpeaker && (
                                    <span className="inline-flex items-center gap-1 text-[0.6875rem] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-surface border border-gold-edge text-ink-800">
                                        <Mic size={11} className="text-gold-ink" />
                                        <span>{audioAutopilotProgress.activeSpeaker}</span>
                                    </span>
                                )}
                                {audioAutopilotProgress.chunkCurrent && audioAutopilotProgress.chunkTotal && (
                                    <span className="text-[0.6875rem] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-surface border border-edge-strong text-ink-700">
                                        Chunk {audioAutopilotProgress.chunkCurrent}/{audioAutopilotProgress.chunkTotal}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="w-full h-1.5 bg-mist-200 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-gold rounded-full transition-all duration-500"
                                style={{ width: `${Math.max(audioAutopilotProgress.stagePct || 0, 5)}%` }}
                            />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600">
                            <span className="truncate">
                                {audioAutopilotProgress.stageMessage || 'Synthesizing scene audio...'}
                            </span>
                            <span className="font-mono text-[0.6875rem] text-ink-500 shrink-0">
                                {audioAutopilotProgress.generatedScenes} newly mastered ·{' '}
                                {audioAutopilotProgress.alreadyCachedScenes} cached skipped
                                {(audioAutopilotProgress.failedScenes || 0) > 0
                                    ? ` · ${audioAutopilotProgress.failedScenes} error(s)`
                                    : ''}
                            </span>
                        </div>
                    </div>
                ) : isAudioAutopilotQueued ? (
                    <div className="p-4 rounded-xl bg-ember-tint/50 border border-ember-edge flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                            <div className="text-[0.625rem] font-mono font-bold uppercase tracking-wider text-ember-800">
                                Queued
                            </div>
                            <div className="font-serif font-bold text-base text-ink-900">
                                Audio Autopilot Will Begin Automatically
                            </div>
                            <div className="text-xs text-ink-600">
                                Waiting for Novel Autopilot to finish drafting and polishing remaining scenes before
                                generating scene MP3s.
                            </div>
                        </div>
                    </div>
                ) : (
                    <div
                        className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                            audioProgress.allAudioComplete
                                ? 'bg-sage-tint/40 border-sage-edge'
                                : 'bg-inset border-edge-strong'
                        }`}
                    >
                        <div className="space-y-1 min-w-0">
                            <div className="text-[0.625rem] font-mono font-bold uppercase tracking-wider text-ink-500">
                                {audioProgress.totalDrafted === 0
                                    ? 'Awaiting Drafted Prose'
                                    : audioProgress.allAudioComplete
                                      ? 'Audio Production Complete'
                                      : 'Next Scene for Audio'}
                            </div>
                            <div className="font-serif font-bold text-base text-ink-900 truncate">
                                {audioProgress.totalDrafted === 0
                                    ? 'Draft at least one scene before running Audio Autopilot'
                                    : audioProgress.allAudioComplete
                                      ? `All ${audioProgress.totalDrafted} drafted scenes ready for offline playback`
                                      : audioProgress.nextAudioScene
                                        ? `${audioProgress.nextAudioScene.label}: ${audioProgress.nextAudioScene.title} (${
                                              audioProgress.nextAudioScene.status === 'stale'
                                                  ? 'Needs refresh'
                                                  : 'Pending'
                                          })`
                                        : 'All drafted scenes processed'}
                            </div>
                            {audioProgress.nextAudioScene && (
                                <div className="text-xs text-ink-500">
                                    Seq {audioProgress.nextAudioScene.seqIdx + 1}:{' '}
                                    {audioProgress.nextAudioScene.seqTitle}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Audio Controls Bar */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-edge-subtle">
                    <button
                        type="button"
                        onClick={handleToggleAudioAutopilot}
                        disabled={
                            !isAudioAutopilotRunning &&
                            !isAudioAutopilotQueued &&
                            !continuousAutopilot &&
                            audioProgress.totalDrafted === 0
                        }
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-2xs active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            isAudioAutopilotRunning
                                ? 'bg-blush-tint border border-blush-edge text-blush-800'
                                : 'bg-btn hover:bg-btn-hover text-btn-ink'
                        }`}
                    >
                        {isAudioAutopilotRunning ? (
                            <>
                                <Pause size={13} className="text-blush-600" />
                                <span>Pause Audio Autopilot</span>
                            </>
                        ) : isAudioAutopilotQueued ? (
                            <>
                                <X size={13} />
                                <span>Cancel Queued Audio</span>
                            </>
                        ) : continuousAutopilot ? (
                            <>
                                <Clock size={13} className="text-amber-300" />
                                <span>Queue Audio After Novel</span>
                            </>
                        ) : (
                            <>
                                <Headphones size={13} className="text-amber-300" />
                                <span>
                                    {audioProgress.readyCount > 0 && !audioProgress.allAudioComplete
                                        ? 'Resume Audio Autopilot'
                                        : 'Start Audio Autopilot'}
                                </span>
                            </>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => enterReaderMode()}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface hover:bg-wash border border-edge-strong text-ink-800 transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                    >
                        <BookOpen size={13} />
                        <span>Listen in Reading Room</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setSettingsTab('audio_drama');
                            setView('settings');
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface hover:bg-wash border border-edge-strong text-ink-700 transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                    >
                        <Settings size={13} />
                        <span>Audio Settings</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setPipelineDisplayMode('stage')}
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-ink-600 hover:text-ink-900 transition-colors ml-auto flex items-center gap-1 cursor-pointer"
                    >
                        <Sparkles size={13} />
                        <span>Novel Control Center</span>
                    </button>
                </div>
            </div>
    );
};
