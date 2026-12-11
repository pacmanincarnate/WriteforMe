/**
 * @module views/pipeline/PipelineNovelActivityFeed
 * Recent pipeline activity timeline and live artifact feed (latest cast, sequence, and audio).
 */

import React from 'react';
import { Activity, BookOpen, History, Layers, PenTool, Sparkles } from '@/components';
import { LatestCastCard } from './LatestCastCard';
import type { ExtendedCastArtifact, PipelineLatestSequence, PipelineNovelModeProps } from './pipelineTypes';

type PipelineNovelActivityFeedProps = Pick<
    PipelineNovelModeProps,
    | 'artifacts'
    | 'promptLog'
    | 'enterReaderMode'
    | 'setSelectedSequence'
    | 'setSelectedScene'
    | 'setView'
> & {
    latestChar: ExtendedCastArtifact | null;
    latestSeq: PipelineLatestSequence | null;
};

export const PipelineNovelActivityFeed: React.FC<PipelineNovelActivityFeedProps> = ({
    artifacts,
    promptLog,
    enterReaderMode,
    setSelectedSequence,
    setSelectedScene,
    setView,
    latestChar,
    latestSeq,
}) => {
    return (
                <div className="lg:col-span-7 space-y-5">
                    {/* Compact Recent Pipeline Activity */}
                    <div className="p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Activity size={14} className="text-gold-ink" />
                                <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-700">
                                    Recent Pipeline Activity
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setView('logs')}
                                className="text-xs text-gold-ink hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                            >
                                <span>Author&apos;s Log</span>
                                <History size={12} />
                            </button>
                        </div>

                        {promptLog.length === 0 ? (
                            <div className="text-xs text-ink-400 italic py-3 text-center bg-inset rounded-xl border border-edge">
                                No step telemetry recorded yet. Start Autopilot or run any step to track live progress
                                here.
                            </div>
                        ) : (
                            <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                                {promptLog.slice(0, 6).map((entry) => (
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
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            {entry.durationSec && (
                                                <span className="text-[0.625rem] font-mono text-ink-500">
                                                    {entry.durationSec}s
                                                </span>
                                            )}
                                            <span
                                                className={`text-[0.625rem] font-mono font-bold px-2 py-0.5 rounded-full border ${
                                                    entry.status === 'success'
                                                        ? 'bg-sage-tint border-sage-edge text-sage-800'
                                                        : entry.status === 'error' ||
                                                            entry.status === 'validation_failed'
                                                          ? 'bg-blush-tint border-blush-edge text-blush-800'
                                                          : entry.status === 'delay'
                                                            ? 'bg-mist-100 border-edge text-ink-500'
                                                            : 'bg-ember-tint border-ember-edge text-ember-800'
                                                }`}
                                            >
                                                {entry.status === 'success'
                                                    ? 'PASS'
                                                    : entry.status === 'error'
                                                      ? 'FAIL'
                                                      : entry.status === 'validation_failed'
                                                        ? 'RETRY'
                                                        : entry.status === 'delay'
                                                          ? 'WAIT'
                                                          : 'RUN'}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Live Artifact Feed Heading */}
                    <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                            <Sparkles size={14} className="text-gold-ink" />
                            <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-700">
                                Live Artifact Feed
                            </span>
                        </div>
                        <span className="text-xs text-ink-400 font-sans">Newest creations in this story</span>
                    </div>

                    {/* Artifact 1: Latest Scene Manuscript Prose */}
                    {artifacts.latestProse ? (
                        <div className="p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <span className="text-[0.625rem] uppercase font-mono px-2 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink font-bold shrink-0">
                                        Latest Scene Prose
                                    </span>
                                    <span className="text-xs text-ink-500 font-mono font-medium truncate">
                                        {artifacts.latestProse.seqTitle} &middot; {artifacts.latestProse.sceneTitle}
                                    </span>
                                </div>
                                <span className="text-xs font-mono text-ink-500 font-semibold shrink-0">
                                    {artifacts.latestProse.wordCount.toLocaleString()} words
                                </span>
                            </div>

                            <div className="p-4 rounded-xl bg-canvas border border-edge-subtle">
                                <p className="font-serif text-ink-900 text-sm leading-relaxed italic line-clamp-4">
                                    &ldquo;{artifacts.latestProse.text.slice(0, 320)}...&rdquo;
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!artifacts.latestProse) return;
                                        setSelectedSequence(artifacts.latestProse.seqIdx);
                                        setSelectedScene(artifacts.latestProse.sceneIdx);
                                        setView('writer');
                                    }}
                                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-700 bg-surface hover:bg-wash border border-edge-strong flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                    <PenTool size={12} />
                                    <span>Open in Studio</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => enterReaderMode()}
                                    className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-gold-ink bg-gold-tint hover:bg-gold-tint-strong border border-gold-edge flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                                >
                                    <BookOpen size={12} />
                                    <span>Read in Reading Room</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="p-6 rounded-2xl bg-surface border border-edge text-center space-y-2">
                            <p className="font-serif text-ink-700 text-sm italic">No novel prose drafted yet.</p>
                            <p className="text-xs text-ink-400">
                                Launch Autopilot or draft scenes in Novel Structure to see live prose excerpts here.
                            </p>
                        </div>
                    )}

                    {/* Artifact 2: Newest Cast Member Profile */}
                    {latestChar && (
                        <LatestCastCard
                            character={latestChar}
                            onOpenCast={() => setView('cast')}
                        />
                    )}

                    {/* Artifact 3: Newest Sequence Blueprint */}
                    {latestSeq && (
                        <div className="p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[0.625rem] uppercase font-mono px-2 py-0.5 rounded-full bg-mist-200 border border-edge-strong text-ink-700 font-bold shrink-0">
                                        Sequence Blueprint
                                    </span>
                                    <span className="font-serif font-bold text-ink-900 text-sm truncate">
                                        {latestSeq.title || `Sequence ${latestSeq.number ?? ''}`}
                                    </span>
                                </div>
                                <span className="text-xs text-ink-500 font-mono shrink-0">
                                    {latestSeq.plannedScenesCount || 0} Scenes Planned
                                </span>
                            </div>

                            {(latestSeq.summary || latestSeq.dramatic_question) && (
                                <p className="text-xs text-ink-600 leading-relaxed font-sans line-clamp-3">
                                    {latestSeq.summary || latestSeq.dramatic_question}
                                </p>
                            )}

                            <div className="flex items-center justify-end pt-1">
                                <button
                                    type="button"
                                    onClick={() => setView('structure')}
                                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-700 bg-surface hover:bg-wash border border-edge-strong flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                    <Layers size={12} />
                                    <span>View Full Outline</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
    );
};
