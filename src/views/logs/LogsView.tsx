/**
 * @module views/logs/LogsView
 * The Author's Log: what the story has used, and every call, check and pause behind it, newest
 * first. A row opens the entry in a window (`components/modals/LogDetailModal`).
 */

import { formatAllVerboseLogs, logEntryKind } from '@/domain/story';
import { copyVerboseLogToClipboard, downloadVerboseLogFile } from '@/services/browser';
import { LogUsage } from './LogUsage';
import { inLogTab, LOG_TAB_LABELS, LogsHeader } from './LogsHeader';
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
    storyTitle = 'Untitled'
}: LogsViewProps) {
    const {
        entries: promptLog,
        usage,
        olderCalls,
        olderCallsInFilter,
        usageFilter,
        setUsageFilter,
        inUsageFilter
    } = useLogUsage(loggedEntries);
    const visibleLogs = promptLog.filter((entry) => inUsageFilter(entry) && inLogTab(entry, logFilter));

    const openable = visibleLogs.filter((entry) => logEntryKind(entry) !== 'wait');
    const showModel = new Set(promptLog.map(({ modelUsed }) => modelUsed).filter(Boolean)).size > 1;
    const count = `${visibleLogs.length.toLocaleString()} ${visibleLogs.length === 1 ? 'entry' : 'entries'}`;
    const text = () => formatAllVerboseLogs(visibleLogs, storyTitle, LOG_TAB_LABELS[logFilter] || logFilter);
    const fileName = (extension: string): string => {
        const title = storyTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .slice(0, 30);
        return `${title}-log${logFilter === 'all' ? '' : `-${logFilter}`}.${extension}`;
    };

    return (
        <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
            <LogsHeader
                entries={promptLog}
                olderCalls={olderCalls}
                visibleCount={visibleLogs.length}
                logFilter={logFilter}
                setLogFilter={setLogFilter}
                onCopy={() => copyVerboseLogToClipboard(text(), showToast, `Copied ${count}`)}
                onExportText={() => downloadVerboseLogFile(fileName('txt'), text())}
                onExportJson={() =>
                    downloadVerboseLogFile(
                        fileName('json'),
                        JSON.stringify(visibleLogs, null, 2),
                        'application/json;charset=utf-8'
                    )
                }
                onClear={() => setPromptLog([])}
            />

            <LogUsage entries={usage} filter={usageFilter} onFilter={setUsageFilter} />

            <div className="space-y-4">
                {visibleLogs.length === 0 ? (
                    <p className="text-center text-ink-500 py-16">
                        {promptLog.length === 0 ? 'Nothing logged yet' : 'Nothing matches the filter'}
                    </p>
                ) : (
                    <ul
                        className="bg-surface rounded-2xl border border-edge shadow-sm divide-y divide-edge overflow-hidden"
                        data-testid="log-entries"
                    >
                        {visibleLogs.map((entry, idx) => (
                            <LogsEntryRow
                                key={entry.id ?? idx}
                                entry={entry}
                                showModel={showModel}
                                onOpen={() => openLogDetailModal(entry, openable)}
                            />
                        ))}
                    </ul>
                )}
                {olderCallsInFilter > 0 && (logFilter === 'all' || logFilter === 'calls') && (
                    <p className="text-center text-sm text-ink-500 py-2" data-testid="log-older-calls">
                        {olderCallsInFilter.toLocaleString()} older{' '}
                        {olderCallsInFilter === 1 ? 'call is' : 'calls are'} counted but no longer listed
                    </p>
                )}
            </div>
        </div>
    );
}
