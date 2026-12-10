/**
 * @module views/dashboard/FolioSidebarAudioStatus
 * Audio autopilot status bar in the folio sidebar: ready/outdated scene counts,
 * autopilot toggle, and offline audio progress arc.
 */

import { Headphones } from '@/components';
import type { DashboardAudioSummary } from './dashboardTypes';

interface FolioSidebarAudioStatusProps {
    storyAudioSummary: DashboardAudioSummary;
    isAudioAutopilotRunning: boolean;
    isAudioAutopilotQueued: boolean;
    handleToggleAudioAutopilot: () => void;
}

export function FolioSidebarAudioStatus({
    storyAudioSummary,
    isAudioAutopilotRunning,
    isAudioAutopilotQueued,
    handleToggleAudioAutopilot
}: FolioSidebarAudioStatusProps) {
    return (
        <>
                    {(storyAudioSummary.totalDrafted > 0 || storyAudioSummary.readyCount > 0) && (
                        <div className="bg-inset p-2.5 rounded-xl border border-edge-soft space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[0.6875rem] font-mono">
                                <span className="text-ink-600 font-semibold truncate">
                                    Audio:{' '}
                                    <strong className="text-ink-900">
                                        {storyAudioSummary.readyCount}/
                                        {storyAudioSummary.totalDrafted ||
                                            storyAudioSummary.readyCount}
                                    </strong>{' '}
                                    Ready
                                    {storyAudioSummary.staleCount > 0 && (
                                        <span className="text-amber-600 font-semibold">
                                            {' '}
                                            · {storyAudioSummary.staleCount} Outdated
                                        </span>
                                    )}
                                </span>
                                <button
                                    type="button"
                                    onClick={handleToggleAudioAutopilot}
                                    className={`px-2 py-0.5 rounded-lg text-[0.625rem] font-mono font-bold border transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                                        isAudioAutopilotRunning
                                            ? 'bg-gold-tint border-gold-edge text-gold-ink animate-pulse'
                                            : 'bg-surface hover:bg-wash border-edge-strong text-ink-700'
                                    }`}
                                    title={
                                        isAudioAutopilotRunning
                                            ? 'Stop Audio Autopilot'
                                            : 'Generate missing scene MP3s autonomously'
                                    }
                                >
                                    <Headphones size={10} />
                                    <span>
                                        {isAudioAutopilotRunning
                                            ? 'Stop Autopilot'
                                            : isAudioAutopilotQueued
                                              ? 'Queued'
                                              : 'Audio Autopilot'}
                                    </span>
                                </button>
                            </div>
                            <div className="w-full bg-mist-100 h-1.5 rounded-full overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-all duration-500 ${
                                        storyAudioSummary.totalDrafted > 0 &&
                                        storyAudioSummary.readyCount >=
                                            storyAudioSummary.totalDrafted
                                            ? 'bg-emerald-500'
                                            : 'bg-gold'
                                    }`}
                                    style={{
                                        width: `${
                                            storyAudioSummary.totalDrafted > 0
                                                ? Math.min(
                                                      100,
                                                      Math.round(
                                                          (storyAudioSummary.readyCount /
                                                              storyAudioSummary.totalDrafted) *
                                                              100
                                                      )
                                                  )
                                                : storyAudioSummary.readyCount > 0
                                                  ? 100
                                                  : 0
                                        }%`
                                    }}
                                />
                            </div>
                        </div>
                    )}
        </>
    );
}
