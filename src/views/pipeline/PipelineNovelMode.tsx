/**
 * @module views/pipeline/PipelineNovelMode
 * Mode 1 of PipelineView: Novel Creation Control Center with hero completion card,
 * Act and sequence production map, 5 creative phases, recent telemetry, and artifact feed.
 */

import React from 'react';
import { CheckCircle2, Compass } from '@/components';
import type { ExtendedCastArtifact, PipelineLatestSequence, PipelineNextUp, PipelineNovelModeProps } from './pipelineTypes';
import { PipelineNovelActivityFeed } from './PipelineNovelActivityFeed';
import { PipelineNovelHero } from './PipelineNovelHero';
import { PipelineNovelStepCards } from './PipelineNovelStepCards';

export const PipelineNovelMode: React.FC<PipelineNovelModeProps> = ({
    story,
    activeInfo,
    stats,
    artifacts,
    activeWorkBreadcrumb,
    isNovelGenerating,
    activePhaseNum,
    loadingStep,
    activePipelineWork,
    promptLog,
    continuousAutopilot,
    novelProgress,
    audioProgress,
    isAudioAutopilotRunning,
    isAudioAutopilotQueued,
    inspectActiveElement,
    inspectNextUpElement,
    handleAutopilot,
    toggleContinuousAutopilot,
    handleToggleAudioAutopilot,
    enterReaderMode,
    setPipelineDisplayMode,
    setSelectedSequence,
    setSelectedScene,
    setView
}) => {
    const nextUp = novelProgress.nextUp as PipelineNextUp | undefined;
    const latestChar = artifacts.latestCharacter as ExtendedCastArtifact | null;
    const latestSeq = artifacts.latestSequence as PipelineLatestSequence | null;

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Hero Control Card: Full Novel Progress + Working On Right Now + Controls */}
            <PipelineNovelHero
                story={story}
                activeInfo={activeInfo}
                activeWorkBreadcrumb={activeWorkBreadcrumb}
                isNovelGenerating={isNovelGenerating}
                loadingStep={loadingStep}
                activePipelineWork={activePipelineWork}
                continuousAutopilot={continuousAutopilot}
                novelProgress={novelProgress}
                isAudioAutopilotRunning={isAudioAutopilotRunning}
                isAudioAutopilotQueued={isAudioAutopilotQueued}
                inspectActiveElement={inspectActiveElement}
                inspectNextUpElement={inspectNextUpElement}
                handleAutopilot={handleAutopilot}
                toggleContinuousAutopilot={toggleContinuousAutopilot}
                handleToggleAudioAutopilot={handleToggleAudioAutopilot}
                enterReaderMode={enterReaderMode}
                setPipelineDisplayMode={setPipelineDisplayMode}
                nextUp={nextUp}
            />

            {/* Act and sequence production map */}
            <div className="p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Compass size={15} className="text-gold-ink" />
                        <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-700">
                            Novel Structure Map · {novelProgress.formActCount} Acts · {novelProgress.formSeqCount} Sequences
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[0.6875rem] font-mono text-ink-500">
                        <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" /> Complete
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-gold" /> Working
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-mist-300" /> Planned / Pending
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                    {novelProgress.sequences.map((seqItem) => {
                        const isWorkingSeq = Boolean(isNovelGenerating && activePipelineWork?.seqIdx === seqItem.index);
                        const tileBorder = isWorkingSeq
                            ? 'border-gold bg-gold-tint/25 ring-2 ring-gold/25'
                            : seqItem.status === 'complete'
                              ? 'border-sage-edge bg-sage-tint/30 hover:border-sage-600'
                              : seqItem.status === 'in_progress'
                                ? 'border-gold-edge bg-gold-tint/15 hover:border-gold'
                                : seqItem.status === 'planned'
                                  ? 'border-edge-strong bg-inset hover:border-gold-edge'
                                  : 'border-edge bg-canvas/60 opacity-75';

                        return (
                            <button
                                key={seqItem.index}
                                type="button"
                                onClick={() => {
                                    if (seqItem.isWoven || seqItem.index < novelProgress.seqCount) {
                                        setSelectedSequence(seqItem.index);
                                        setView('sequence_dashboard');
                                    } else {
                                        setView('structure');
                                    }
                                }}
                                className={`text-left p-2.5 rounded-xl border transition-all flex flex-col justify-between gap-2 cursor-pointer ${tileBorder}`}
                                title={`Act ${seqItem.actNumber} · Seq ${seqItem.number}: ${seqItem.title}`}
                            >
                                <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="text-[0.625rem] font-mono font-bold text-ink-500">
                                            Act {seqItem.actNumber} · S{seqItem.number}
                                        </span>
                                        {isWorkingSeq ? (
                                            <span className="w-2 h-2 rounded-full bg-gold animate-ping shrink-0" />
                                        ) : seqItem.status === 'complete' ? (
                                            <CheckCircle2 size={12} className="text-sage-700 shrink-0" />
                                        ) : null}
                                    </div>
                                    <div className="font-serif font-bold text-xs text-ink-900 truncate">
                                        {seqItem.title}
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[0.625rem] font-mono text-ink-600">
                                        <span>
                                            {seqItem.completedScenes}/
                                            {seqItem.isWoven ? seqItem.plannedScenes : `~${seqItem.estimatedScenes}`}
                                        </span>
                                        {isWorkingSeq && activePipelineWork?.sceneLabel ? (
                                            <span className="text-gold-ink font-bold">
                                                Sc {activePipelineWork.sceneLabel}
                                            </span>
                                        ) : (
                                            <span>{seqItem.pct}%</span>
                                        )}
                                    </div>
                                    <div className="w-full h-1 bg-mist-200 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full rounded-full transition-all duration-500 ${
                                                seqItem.status === 'complete' ? 'bg-emerald-500' : 'bg-gold'
                                            }`}
                                            style={{
                                                width: `${seqItem.pct > 0 ? Math.max(seqItem.pct, 8) : isWorkingSeq ? 15 : 0}%`
                                            }}
                                        />
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 2-Column Detail Grid: 5 Creation Phases + Activity & Live Artifacts */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column (5 Cols): The 5 Creative Journey Phases */}
                <PipelineNovelStepCards
                    story={story}
                    stats={stats}
                    isNovelGenerating={isNovelGenerating}
                    activePhaseNum={activePhaseNum}
                    novelProgress={novelProgress}
                    audioProgress={audioProgress}
                    setPipelineDisplayMode={setPipelineDisplayMode}
                    setView={setView}
                />

                {/* Right Column (7 Cols): Recent Pipeline Activity & Live Artifact Feed */}
                <PipelineNovelActivityFeed
                    artifacts={artifacts}
                    promptLog={promptLog}
                    enterReaderMode={enterReaderMode}
                    setSelectedSequence={setSelectedSequence}
                    setSelectedScene={setSelectedScene}
                    setView={setView}
                    latestChar={latestChar}
                    latestSeq={latestSeq}
                />
            </div>
        </div>
    );
};
