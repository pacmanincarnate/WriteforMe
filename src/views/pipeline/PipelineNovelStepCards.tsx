/**
 * @module views/pipeline/PipelineNovelStepCards
 * The five creative journey phase cards with per-phase progress and drill-in navigation.
 */

import React from 'react';
import { ChevronRight, Headphones } from '@/components';
import type { PipelineNovelModeProps } from './pipelineTypes';

type PipelineNovelStepCardsProps = Pick<
    PipelineNovelModeProps,
    | 'story'
    | 'stats'
    | 'isNovelGenerating'
    | 'activePhaseNum'
    | 'novelProgress'
    | 'audioProgress'
    | 'setPipelineDisplayMode'
    | 'setView'
>;

export const PipelineNovelStepCards: React.FC<PipelineNovelStepCardsProps> = ({
    story,
    stats,
    isNovelGenerating,
    activePhaseNum,
    novelProgress,
    audioProgress,
    setPipelineDisplayMode,
    setView,
}) => {
    return (
                <div className="lg:col-span-5 space-y-4">
                    <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-500">
                            Story Creation Phases
                        </span>
                        <span className="text-xs font-mono font-semibold text-gold-ink">5 Editorial Stages</span>
                    </div>

                    {/* Phase 1: Concept & Thematic Arc */}
                    {(() => {
                        const ph = novelProgress.phases[1];
                        const isActive = isNovelGenerating && activePhaseNum === 1;
                        return (
                            <div
                                className={`p-4 rounded-2xl border transition-all shadow-2xs ${
                                    isActive
                                        ? 'border-gold bg-gold-tint/20 ring-2 ring-gold/20'
                                        : 'bg-surface border-edge'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-6 h-6 rounded-full bg-gold-tint text-gold-ink font-mono font-bold text-xs flex items-center justify-center border border-gold-edge shrink-0">
                                            1
                                        </span>
                                        <h4 className="font-serif font-bold text-sm text-ink-900">
                                            Concept &amp; Thematic Heart
                                        </h4>
                                    </div>
                                    <span
                                        className={`text-[0.625rem] font-mono uppercase px-2 py-0.5 rounded-full font-bold border ${
                                            isActive
                                                ? 'bg-gold-tint border-gold-edge text-gold-ink animate-pulse'
                                                : ph.status === 'complete'
                                                  ? 'bg-sage-tint border-sage-edge text-sage-800'
                                                  : ph.status === 'in_progress'
                                                    ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                                    : 'bg-mist-100 border-edge text-ink-500'
                                        }`}
                                    >
                                        {isActive ? 'Active' : `${ph.pct}% · ${ph.label}`}
                                    </span>
                                </div>
                                <p className="text-xs text-ink-600 line-clamp-2 mb-2.5">
                                    {story.core_thematic_argument ||
                                        story.concept ||
                                        'Initial premise, status quo, and thematic thesis guiding the novel.'}
                                </p>
                                <div className="w-full h-1 bg-mist-200 rounded-full overflow-hidden mb-2.5">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${
                                            ph.status === 'complete' ? 'bg-emerald-500' : 'bg-gold'
                                        }`}
                                        style={{ width: `${ph.pct}%` }}
                                    />
                                </div>
                                <div className="flex items-center justify-between text-xs pt-2 border-t border-edge-subtle/50">
                                    <span className="text-ink-400 font-mono text-[0.6875rem]">
                                        {story.core_thematic_argument
                                            ? 'Story Arc Established'
                                            : story.status_quo
                                              ? 'Bible Initialized'
                                              : 'Awaiting Initialization'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setView('dashboard')}
                                        className="text-gold-ink hover:underline font-semibold flex items-center gap-1 text-[0.6875rem] cursor-pointer"
                                    >
                                        <span>Overview</span>
                                        <ChevronRight size={11} />
                                    </button>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Phase 2: Cast & World Bible */}
                    {(() => {
                        const ph = novelProgress.phases[2];
                        const isActive = isNovelGenerating && activePhaseNum === 2;
                        return (
                            <div
                                className={`p-4 rounded-2xl border transition-all shadow-2xs ${
                                    isActive
                                        ? 'border-gold bg-gold-tint/20 ring-2 ring-gold/20'
                                        : 'bg-surface border-edge'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-6 h-6 rounded-full bg-gold-tint text-gold-ink font-mono font-bold text-xs flex items-center justify-center border border-gold-edge shrink-0">
                                            2
                                        </span>
                                        <h4 className="font-serif font-bold text-sm text-ink-900">
                                            Cast &amp; World Bible
                                        </h4>
                                    </div>
                                    <span
                                        className={`text-[0.625rem] font-mono uppercase px-2 py-0.5 rounded-full font-bold border ${
                                            isActive
                                                ? 'bg-gold-tint border-gold-edge text-gold-ink animate-pulse'
                                                : ph.status === 'complete'
                                                  ? 'bg-sage-tint border-sage-edge text-sage-800'
                                                  : ph.status === 'in_progress'
                                                    ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                                    : 'bg-mist-100 border-edge text-ink-500'
                                        }`}
                                    >
                                        {isActive ? 'Active' : `${ph.pct}% · ${ph.label}`}
                                    </span>
                                </div>
                                <p className="text-xs text-ink-600 mb-2.5">
                                    {novelProgress.castCount > 0
                                        ? `${novelProgress.castCount} cast member(s) (${novelProgress.interviewedCount} interviewed), ${Object.keys(story.relationships || {}).length} dynamic axes & ${((story as { memory?: import('@/types').UnifiedStoryMemory }).memory?.version === 1 ? (story as { memory: import('@/types').UnifiedStoryMemory }).memory.canon_entries.filter((c) => c.status === 'active').length : (story.lore || []).length)} world archives.`
                                        : 'Cast development, four-corner role allocation, voice profiles, and world archives.'}
                                </p>
                                <div className="w-full h-1 bg-mist-200 rounded-full overflow-hidden mb-2.5">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${
                                            ph.status === 'complete' ? 'bg-emerald-500' : 'bg-gold'
                                        }`}
                                        style={{ width: `${ph.pct}%` }}
                                    />
                                </div>
                                <div className="flex items-center justify-between text-xs pt-2 border-t border-edge-subtle/50">
                                    <span className="text-ink-400 font-mono text-[0.6875rem]">
                                        {((story as { memory?: import('@/types').UnifiedStoryMemory }).memory?.version === 1 ? (story as { memory: import('@/types').UnifiedStoryMemory }).memory.canon_entries.filter((c) => c.status === 'active').length : (story.lore || []).length)} World Archives
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setView('cast')}
                                        className="text-gold-ink hover:underline font-semibold flex items-center gap-1 text-[0.6875rem] cursor-pointer"
                                    >
                                        <span>Cast Bible</span>
                                        <ChevronRight size={11} />
                                    </button>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Phase 3: Story Architecture */}
                    {(() => {
                        const ph = novelProgress.phases[3];
                        const isActive = isNovelGenerating && activePhaseNum === 3;
                        return (
                            <div
                                className={`p-4 rounded-2xl border transition-all shadow-2xs ${
                                    isActive
                                        ? 'border-gold bg-gold-tint/20 ring-2 ring-gold/20'
                                        : 'bg-surface border-edge'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-6 h-6 rounded-full bg-gold-tint text-gold-ink font-mono font-bold text-xs flex items-center justify-center border border-gold-edge shrink-0">
                                            3
                                        </span>
                                        <h4 className="font-serif font-bold text-sm text-ink-900">
                                            Story Architecture
                                        </h4>
                                    </div>
                                    <span
                                        className={`text-[0.625rem] font-mono uppercase px-2 py-0.5 rounded-full font-bold border ${
                                            isActive
                                                ? 'bg-gold-tint border-gold-edge text-gold-ink animate-pulse'
                                                : ph.status === 'complete'
                                                  ? 'bg-sage-tint border-sage-edge text-sage-800'
                                                  : ph.status === 'in_progress'
                                                    ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                                    : 'bg-mist-100 border-edge text-ink-500'
                                        }`}
                                    >
                                        {isActive ? 'Active' : `${ph.pct}% · ${ph.label}`}
                                    </span>
                                </div>
                                <p className="text-xs text-ink-600 mb-2.5">
                                    {novelProgress.actsCount > 0 || novelProgress.seqCount > 0
                                        ? `${novelProgress.actsCount} acts, ${novelProgress.seqCount}/${novelProgress.formSeqCount} sequences mapped, and ${novelProgress.wovenSeqCount}/${novelProgress.formSeqCount} sequences woven (${novelProgress.plannedTotalScenes} scene blueprints).`
                                        : `Act milestones, ${novelProgress.formSeqCount} chapter sequences, and rich scene-by-scene blueprints.`}
                                </p>
                                <div className="w-full h-1 bg-mist-200 rounded-full overflow-hidden mb-2.5">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${
                                            ph.status === 'complete' ? 'bg-emerald-500' : 'bg-gold'
                                        }`}
                                        style={{ width: `${ph.pct}%` }}
                                    />
                                </div>
                                <div className="flex items-center justify-between text-xs pt-2 border-t border-edge-subtle/50">
                                    <span className="text-ink-400 font-mono text-[0.6875rem]">
                                        {novelProgress.plannedTotalScenes} Planned Scenes
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setView('structure')}
                                        className="text-gold-ink hover:underline font-semibold flex items-center gap-1 text-[0.6875rem] cursor-pointer"
                                    >
                                        <span>Story Outline</span>
                                        <ChevronRight size={11} />
                                    </button>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Phase 4: Drafting the Manuscript */}
                    {(() => {
                        const ph = novelProgress.phases[4];
                        const isActive = isNovelGenerating && activePhaseNum === 4;
                        return (
                            <div
                                className={`p-4 rounded-2xl border transition-all shadow-2xs ${
                                    isActive
                                        ? 'border-gold bg-gold-tint/20 ring-2 ring-gold/20'
                                        : 'bg-surface border-edge'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-6 h-6 rounded-full bg-gold-tint text-gold-ink font-mono font-bold text-xs flex items-center justify-center border border-gold-edge shrink-0">
                                            4
                                        </span>
                                        <h4 className="font-serif font-bold text-sm text-ink-900">
                                            Drafting the Manuscript
                                        </h4>
                                    </div>
                                    <span
                                        className={`text-[0.625rem] font-mono uppercase px-2 py-0.5 rounded-full font-bold border ${
                                            isActive
                                                ? 'bg-gold-tint border-gold-edge text-gold-ink animate-pulse'
                                                : ph.status === 'complete'
                                                  ? 'bg-sage-tint border-sage-edge text-sage-800'
                                                  : stats.words > 0
                                                    ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                                    : 'bg-mist-100 border-edge text-ink-500'
                                        }`}
                                    >
                                        {isActive ? 'Drafting' : `${novelProgress.wordsWritten.toLocaleString()} Words`}
                                    </span>
                                </div>
                                <p className="text-xs text-ink-600 mb-2.5">
                                    {novelProgress.completedScenes > 0
                                        ? `${novelProgress.completedScenes} of ${novelProgress.isSceneCountEstimated ? '~' : ''}${novelProgress.estimatedTotalScenes} estimated scenes fully drafted (${novelProgress.plannedTotalScenes} planned so far).`
                                        : 'Scene-by-scene prose drafting with Continuity Bridge, Style Polish, and Continuity Auditor.'}
                                </p>
                                <div className="space-y-1.5 pt-2 border-t border-edge-subtle/50">
                                    <div className="flex items-center justify-between text-[0.6875rem] font-mono text-ink-500">
                                        <span>Estimated Prose Completion</span>
                                        <span>{ph.pct}%</span>
                                    </div>
                                    <div className="w-full h-1.5 bg-mist-200 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full rounded-full transition-all duration-500 ${
                                                ph.status === 'complete' ? 'bg-emerald-500' : 'bg-gold'
                                            }`}
                                            style={{ width: `${ph.pct > 0 ? Math.max(ph.pct, 3) : 0}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Phase 5: Editorial Polish & Audio */}
                    {(() => {
                        const ph = novelProgress.phases[5];
                        const isActive = isNovelGenerating && activePhaseNum === 5;
                        return (
                            <div
                                className={`p-4 rounded-2xl border transition-all shadow-2xs ${
                                    isActive
                                        ? 'border-gold bg-gold-tint/20 ring-2 ring-gold/20'
                                        : 'bg-surface border-edge'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-6 h-6 rounded-full bg-gold-tint text-gold-ink font-mono font-bold text-xs flex items-center justify-center border border-gold-edge shrink-0">
                                            5
                                        </span>
                                        <h4 className="font-serif font-bold text-sm text-ink-900">
                                            Editorial Polish &amp; Audio
                                        </h4>
                                    </div>
                                    <span
                                        className={`text-[0.625rem] font-mono uppercase px-2 py-0.5 rounded-full font-bold border ${
                                            isActive
                                                ? 'bg-gold-tint border-gold-edge text-gold-ink animate-pulse'
                                                : ph.status === 'complete'
                                                  ? 'bg-sage-tint border-sage-edge text-sage-800'
                                                  : 'bg-mist-100 border-edge text-ink-500'
                                        }`}
                                    >
                                        {isActive ? `${ph.pct}% Running` : ph.label}
                                    </span>
                                </div>
                                <p className="text-xs text-ink-600 mb-2.5">
                                    5-Phase Autonomous Editorial Harness &amp; 3-Wave Literary CI/CD, plus optional
                                    Multi-Voice Audio Production.
                                </p>
                                <div className="w-full h-1 bg-mist-200 rounded-full overflow-hidden mb-2.5">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${
                                            ph.status === 'complete' ? 'bg-emerald-500' : 'bg-gold'
                                        }`}
                                        style={{ width: `${ph.pct}%` }}
                                    />
                                </div>
                                <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-edge-subtle/50">
                                    <button
                                        type="button"
                                        onClick={() => setPipelineDisplayMode('audio')}
                                        className="text-plum-700 hover:underline font-semibold flex items-center gap-1 text-[0.6875rem] cursor-pointer"
                                    >
                                        <Headphones size={11} />
                                        <span>
                                            Audio Studio ({audioProgress.readyCount}/{audioProgress.totalDrafted})
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setView('editorial')}
                                        className="text-gold-ink hover:underline font-semibold flex items-center gap-1 text-[0.6875rem] cursor-pointer"
                                    >
                                        <span>Editorial Studio</span>
                                        <ChevronRight size={11} />
                                    </button>
                                </div>
                            </div>
                        );
                    })()}
                </div>
    );
};
