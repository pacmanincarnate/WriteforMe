/**
 * @module views/pipeline/PipelineNovelHero
 * Hero control card: full novel progress, current work, autopilot controls, and next-up actions.
 */

import React from 'react';
import { ArrowUpRight, BookOpen, ChevronRight, Feather, GitBranch, Headphones, Loader2, Pause } from '@/components';
import type { PipelineNextUp, PipelineNovelModeProps } from './pipelineTypes';

type PipelineNovelHeroProps = Pick<
    PipelineNovelModeProps,
    | 'story'
    | 'activeInfo'
    | 'activeWorkBreadcrumb'
    | 'isNovelGenerating'
    | 'loadingStep'
    | 'activePipelineWork'
    | 'continuousAutopilot'
    | 'novelProgress'
    | 'isAudioAutopilotRunning'
    | 'isAudioAutopilotQueued'
    | 'inspectActiveElement'
    | 'inspectNextUpElement'
    | 'handleAutopilot'
    | 'toggleContinuousAutopilot'
    | 'handleToggleAudioAutopilot'
    | 'enterReaderMode'
    | 'setPipelineDisplayMode'
> & {
    nextUp: PipelineNextUp | undefined;
};

export const PipelineNovelHero: React.FC<PipelineNovelHeroProps> = ({
    story,
    activeInfo,
    activeWorkBreadcrumb,
    isNovelGenerating,
    loadingStep,
    activePipelineWork,
    continuousAutopilot,
    novelProgress,
    isAudioAutopilotRunning,
    isAudioAutopilotQueued,
    inspectActiveElement,
    inspectNextUpElement,
    handleAutopilot,
    toggleContinuousAutopilot,
    handleToggleAudioAutopilot,
    enterReaderMode,
    setPipelineDisplayMode,
    nextUp,
}) => {
    return (
            <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-edge shadow-sm space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                            <div className="relative flex items-center justify-center w-4 h-4 shrink-0">
                                <span
                                    className={`animate-ping absolute inline-flex h-full w-full rounded-full ${
                                        isNovelGenerating ? 'bg-gold opacity-75' : 'bg-emerald-500 opacity-30'
                                    }`}
                                />
                                <span
                                    className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                                        isNovelGenerating ? 'bg-gold' : 'bg-emerald-500'
                                    }`}
                                />
                            </div>
                            <span className="font-mono text-xs font-bold uppercase tracking-wider text-ink-600">
                                {continuousAutopilot
                                    ? 'Novel Autopilot Running · View Locked Here'
                                    : isNovelGenerating
                                      ? 'Generation Step Active'
                                      : novelProgress.overallPct >= 100
                                        ? 'Novel Complete'
                                        : 'Control Center Standing By'}
                            </span>
                        </div>
                        <h3 className="font-serif font-bold text-xl sm:text-2xl text-ink-900 tracking-tight">
                            {story.title || 'Untitled Novel'}
                        </h3>
                        <p className="text-xs text-ink-500">
                            Estimated Full Novel Completion — weighted across Concept &amp; Arc, Cast Bible, Story
                            Architecture, Scene Drafting
                            {novelProgress.enableEditorialHarness ? ', and Editorial Polish' : ''}.
                        </p>
                    </div>

                    <div className="flex items-baseline gap-2 bg-inset border border-edge-strong rounded-2xl px-4 py-3 shrink-0">
                        <span className="text-3xl sm:text-4xl font-serif font-bold text-gold-ink tabular-nums">
                            {novelProgress.overallPct}%
                        </span>
                        <span className="text-[0.6875rem] font-mono uppercase tracking-wider text-ink-500 font-semibold">
                            Complete
                        </span>
                    </div>
                </div>

                {/* Overall Novel Progress Bar */}
                <div className="space-y-2">
                    <div className="w-full h-2.5 bg-mist-200 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-gold rounded-full transition-all duration-700 ease-out"
                            style={{
                                width: `${Math.max(novelProgress.overallPct, novelProgress.overallPct > 0 ? 3 : 0)}%`
                            }}
                        />
                    </div>

                    {/* 4 KPI Summary Pills */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                        <div className="p-3 rounded-xl bg-inset border border-edge">
                            <div className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold">
                                Scenes Drafted
                            </div>
                            <div className="text-sm font-serif font-bold text-ink-900 mt-0.5 tabular-nums">
                                {novelProgress.completedScenes} / {novelProgress.isSceneCountEstimated ? '~' : ''}
                                {novelProgress.estimatedTotalScenes}
                            </div>
                            <div className="text-[0.6875rem] text-ink-500 font-mono">
                                {novelProgress.plannedTotalScenes} planned
                                {novelProgress.isSceneCountEstimated ? ' · est. total' : ''}
                            </div>
                        </div>
                        <div className="p-3 rounded-xl bg-inset border border-edge">
                            <div className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold">
                                Manuscript Words
                            </div>
                            <div className="text-sm font-serif font-bold text-ink-900 mt-0.5 tabular-nums">
                                {novelProgress.wordsWritten.toLocaleString()}
                            </div>
                            <div className="text-[0.6875rem] text-ink-500 font-mono">
                                of {novelProgress.targetWords.toLocaleString()} target
                            </div>
                        </div>
                        <div className="p-3 rounded-xl bg-inset border border-edge">
                            <div className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold">
                                Story Sequences
                            </div>
                            <div className="text-sm font-serif font-bold text-ink-900 mt-0.5 tabular-nums">
                                {novelProgress.wovenSeqCount} / {novelProgress.formSeqCount} woven
                            </div>
                            <div className="text-[0.6875rem] text-ink-500 font-mono">
                                {novelProgress.actsCount} Acts · {novelProgress.seqCount}/{novelProgress.formSeqCount} mapped
                            </div>
                        </div>
                        <div className="p-3 rounded-xl bg-inset border border-edge">
                            <div className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold">
                                Cast &amp; Bible
                            </div>
                            <div className="text-sm font-serif font-bold text-ink-900 mt-0.5 tabular-nums">
                                {novelProgress.castCount} Cast
                            </div>
                            <div className="text-[0.6875rem] text-ink-500 font-mono">
                                {novelProgress.interviewedCount} profiled · {(() => {
                                    const mem = (story as { memory?: import('@/types').UnifiedStoryMemory }).memory;
                                    return mem?.version === 1
                                        ? mem.canon_entries.filter((c) => c.status === 'active').length
                                        : (story.lore || []).length;
                                })()} lore
                            </div>
                        </div>
                    </div>
                </div>

                {/* Working On Right Now / Next Up Focus Box */}
                {isNovelGenerating ? (
                    <div className="p-4 rounded-xl bg-gold-tint/35 border border-gold-edge flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[0.625rem] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-gold-tint text-gold-ink border border-gold-edge">
                                    <Loader2 size={10} className="animate-spin" />
                                    Working On Right Now
                                </span>
                                <span className="text-[0.6875rem] font-mono font-semibold text-gold-ink">
                                    {activeInfo.phaseLabel}
                                </span>
                            </div>
                            <div className="font-serif font-bold text-base text-ink-900 truncate">
                                {activeWorkBreadcrumb}
                            </div>
                            <div className="text-xs text-ink-600 flex flex-wrap items-center gap-2">
                                {activePipelineWork?.subStep && (
                                    <span className="font-semibold text-ink-800">{activePipelineWork.subStep}</span>
                                )}
                                {loadingStep && <span className="text-ink-500 truncate">{loadingStep}</span>}
                            </div>
                        </div>
                        {activePipelineWork && (
                            <button
                                type="button"
                                onClick={inspectActiveElement}
                                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface hover:bg-wash border border-gold-edge text-gold-ink flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-2xs"
                            >
                                <span>Inspect Element</span>
                                <ArrowUpRight size={12} />
                            </button>
                        )}
                    </div>
                ) : (
                    <div
                        className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                            nextUp?.elementType === 'complete'
                                ? 'bg-sage-tint/40 border-sage-edge'
                                : 'bg-inset border-edge-strong'
                        }`}
                    >
                        <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                                <span
                                    className={`text-[0.625rem] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                        nextUp?.elementType === 'complete'
                                            ? 'bg-sage-tint text-sage-800 border-sage-edge'
                                            : 'bg-surface text-ink-600 border-edge-strong'
                                    }`}
                                >
                                    {nextUp?.elementType === 'complete' ? 'All Stages Finished' : 'Next Up in Autopilot'}
                                </span>
                            </div>
                            <div className="font-serif font-bold text-base text-ink-900 truncate">
                                {nextUp?.title || 'Ready to Draft'}
                            </div>
                            <div className="text-xs text-ink-500">
                                {nextUp?.detail ||
                                    'Start Autopilot to continue generating from the current checkpoint.'}
                            </div>
                        </div>
                        {nextUp?.elementType !== 'complete' && (
                            <button
                                type="button"
                                onClick={inspectNextUpElement}
                                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface hover:bg-wash border border-edge-strong text-ink-700 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-2xs"
                            >
                                <span>Open Target</span>
                                <ChevronRight size={12} />
                            </button>
                        )}
                    </div>
                )}

                {/* Primary Control Actions */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-edge-subtle">
                    <button
                        type="button"
                        onClick={() =>
                            continuousAutopilot ? toggleContinuousAutopilot() : handleAutopilot({ fromSetup: false })
                        }
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-2xs active:scale-95 cursor-pointer ${
                            continuousAutopilot
                                ? 'bg-blush-tint border border-blush-edge text-blush-800'
                                : 'bg-btn hover:bg-btn-hover text-btn-ink'
                        }`}
                    >
                        {continuousAutopilot ? (
                            <>
                                <Pause size={13} className="text-blush-600" />
                                <span>Pause Autopilot</span>
                            </>
                        ) : (
                            <>
                                <Feather size={13} className="text-amber-300" />
                                <span>
                                    {novelProgress.overallPct > 0 && novelProgress.overallPct < 100
                                        ? 'Resume Autopilot'
                                        : 'Start Continuous Autopilot'}
                                </span>
                            </>
                        )}
                    </button>

                    {isAudioAutopilotRunning ? (
                        <button
                            type="button"
                            onClick={() => setPipelineDisplayMode('audio')}
                            className="px-4 py-2 rounded-xl text-xs font-bold bg-gold-tint hover:bg-gold-tint-strong border border-gold-edge text-gold-ink transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        >
                            <Headphones size={13} />
                            <span>Watch Audio Production</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handleToggleAudioAutopilot}
                            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer ${
                                isAudioAutopilotQueued
                                    ? 'bg-ember-tint border-ember-edge text-ember-800'
                                    : 'bg-surface hover:bg-wash border-edge-strong text-ink-800'
                            }`}
                        >
                            <Headphones size={13} className="text-plum-600" />
                            <span>
                                {isAudioAutopilotQueued
                                    ? 'Audio Queued (Click to Cancel)'
                                    : continuousAutopilot
                                      ? 'Queue Audio After Novel'
                                      : 'Audio Autopilot'}
                            </span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => enterReaderMode()}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface hover:bg-wash border border-edge-strong text-ink-800 transition-all flex items-center gap-1.5 active:scale-95 shadow-2xs cursor-pointer"
                    >
                        <BookOpen size={13} />
                        <span>Reading Room</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setPipelineDisplayMode('graph')}
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-ink-600 hover:text-ink-900 transition-colors ml-auto flex items-center gap-1 cursor-pointer"
                    >
                        <GitBranch size={13} />
                        <span>View 22-Step Graph</span>
                    </button>
                </div>
            </div>
    );
};
