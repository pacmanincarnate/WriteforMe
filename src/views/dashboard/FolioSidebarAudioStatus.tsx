/**
 * @module views/dashboard/FolioSidebarAudioStatus
 * How much of the story is recorded, and the way to record the rest. A story nobody has recorded
 * shows nothing here: Audio Autopilot is in the sidebar.
 */

import type { DashboardAudioSummary } from './dashboardTypes';

interface FolioSidebarAudioStatusProps {
    storyAudioSummary: DashboardAudioSummary;
    isAudioAutopilotRunning: boolean;
    isAudioAutopilotQueued: boolean;
    handleToggleAudioAutopilot: () => void;
}

/** What is said about recordings the text or the voices have left behind. */
function outOfDate(readyCount: number, staleCount: number): string {
    if (staleCount === 0) return '';
    if (readyCount > 0) return `${staleCount} more ${staleCount === 1 ? 'is' : 'are'} out of date`;
    return staleCount === 1 ? '1 recording is out of date' : `${staleCount} recordings are out of date`;
}

export function FolioSidebarAudioStatus({
    storyAudioSummary,
    isAudioAutopilotRunning: isRunning,
    isAudioAutopilotQueued,
    handleToggleAudioAutopilot
}: FolioSidebarAudioStatusProps) {
    const { readyCount, staleCount } = storyAudioSummary;
    const isQueued = isAudioAutopilotQueued && !isRunning;
    if (!readyCount && !staleCount && !isRunning && !isQueued) return null;

    /** Only written scenes can be recorded. */
    const total = Math.max(storyAudioSummary.totalDrafted, readyCount + staleCount);
    const isDone = total > 0 && readyCount >= total;
    const counted = isDone
        ? 'Every written scene is recorded'
        : readyCount > 0 || isRunning
          ? `${readyCount} of ${total} scenes recorded`
          : '';
    const old = outOfDate(readyCount, staleCount);
    const action = isRunning
        ? 'Stop recording'
        : isQueued
          ? 'Cancel'
          : isDone
            ? ''
            : readyCount > 0
              ? 'Record the rest'
              : 'Record all';

    return (
        <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 text-xs text-ink-700 tabular-nums">
                    {isQueued ? 'Recording starts when Autopilot finishes' : counted}
                    {old && !isQueued && <span className="block text-ember-700">{old}</span>}
                </p>
                {action && (
                    <button
                        type="button"
                        onClick={handleToggleAudioAutopilot}
                        className="shrink-0 min-h-11 md:min-h-[2.25rem] px-3 rounded-xl text-xs font-bold bg-surface hover:bg-lift border border-edge-strong text-ink-800 cursor-pointer transition-colors"
                    >
                        {action}
                    </button>
                )}
            </div>
            {counted && !isDone && (
                <div className="w-full bg-mist-100 h-1.5 rounded-full overflow-hidden">
                    <div
                        className="h-full rounded-full bg-gold transition-all duration-500"
                        style={{ width: `${Math.round((readyCount / Math.max(1, total)) * 100)}%` }}
                    />
                </div>
            )}
        </div>
    );
}
