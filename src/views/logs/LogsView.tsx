/**
 * @module views/logs/LogsView
 * Pipeline & prompt telemetry log inspector view with token totals, category/status filters,
 * verbose dossier pop-ups, and clipboard / .txt / .json exports.
 */

import { formatAllVerboseLogs } from '@/domain/story';
import { copyVerboseLogToClipboard, downloadVerboseLogFile } from '@/services/browser';
import { LogUsage } from './LogUsage';
import { inLogTab, LogsHeader } from './LogsHeader';
import { LogsEntryRow } from './LogsEntryRow';
import { useLogUsage } from './useLogUsage';
import type { LogsViewProps } from './logsTypes';

export function LogsView({
    promptLog: loggedEntries,
    setPromptLog,
    logFilter,
    setLogFilter,
    openLogDetailModal,
    showToast,
    storyTitle = 'EllipsisProse Project'
}: LogsViewProps) {
    const { entries: promptLog, usageFilter, setUsageFilter, inUsageFilter } = useLogUsage(loggedEntries);
    const visibleLogs = promptLog.filter((entry) => inUsageFilter(entry) && inLogTab(entry, logFilter));

    const handleCopyAllVerbose = () => {
        if (visibleLogs.length === 0) return;
        const text = formatAllVerboseLogs(visibleLogs, storyTitle, logFilter);
        copyVerboseLogToClipboard(
            text,
            showToast,
            `Copied ${visibleLogs.length} log entries`
        );
    };

    const handleExportText = () => {
        if (visibleLogs.length === 0) return;
        const text = formatAllVerboseLogs(visibleLogs, storyTitle, logFilter);
        const filterSuffix = logFilter !== 'all' ? `_${logFilter}` : '';
        const safeTitle = (storyTitle || 'ellipsis')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '_')
            .slice(0, 30);
        downloadVerboseLogFile(
            `${safeTitle}_verbose_log${filterSuffix}_${Date.now()}.txt`,
            text,
            'text/plain;charset=utf-8'
        );
        if (showToast) {
            showToast(`Exported verbose log (${visibleLogs.length} entries) as .txt`, 'success');
        }
    };

    const handleExportJson = () => {
        if (visibleLogs.length === 0) return;
        const jsonStr = JSON.stringify(visibleLogs, null, 2);
        const filterSuffix = logFilter !== 'all' ? `_${logFilter}` : '';
        const safeTitle = (storyTitle || 'ellipsis')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '_')
            .slice(0, 30);
        downloadVerboseLogFile(
            `${safeTitle}_verbose_log${filterSuffix}_${Date.now()}.json`,
            jsonStr,
            'application/json;charset=utf-8'
        );
        if (showToast) {
            showToast(`Exported verbose JSON (${visibleLogs.length} entries) as .json`, 'success');
        }
    };

    return (
        <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
            <LogsHeader
                entries={promptLog}
                visibleCount={visibleLogs.length}
                logFilter={logFilter}
                setLogFilter={setLogFilter}
                onCopy={handleCopyAllVerbose}
                onExportText={handleExportText}
                onExportJson={handleExportJson}
                onClear={() => setPromptLog([])}
            />

            <LogUsage entries={promptLog} filter={usageFilter} onFilter={setUsageFilter} />

            <div className="space-y-4">
                {promptLog.length === 0 ? (
                    <div className="text-center text-ink-400 py-20 italic bg-surface rounded-2xl border border-edge shadow-sm">
                        Nothing logged yet.
                    </div>
                ) : visibleLogs.length === 0 ? (
                    <div className="text-center text-ink-400 py-16 italic bg-surface rounded-2xl border border-edge shadow-sm">
                        No entries match the selected filters.
                    </div>
                ) : (
                    visibleLogs.map((entry, idx) => {

                        return (
                            <LogsEntryRow
                                key={entry.id ?? idx}
                                entry={entry}
                                idx={idx}
                                openLogDetailModal={openLogDetailModal}
                                showToast={showToast}
                            />
                        );
                    })
                )}
            </div>
        </div>
    );
}
