/**
 * @module views/logs/LogsEntryRow
 * One entry of the log on one or two lines: what ran, what it used, and why it failed if it did.
 * Everything else is in the window that a press on the row opens. A pause has no window.
 */

import { WorkingMark } from '@/components';
import { pipelineStepTitle } from '@/config';
import {
    costOfLogEntry,
    formatCallCost,
    formatTokenCount,
    logCallName,
    logDuration,
    logEntryKind,
    logProblemLine,
    logStatus,
    logTime,
    logTokens,
    logWaitText
} from '@/domain/story';
import { COST_BILLED, COST_ESTIMATED } from './LogCallFigures';
import type { LogsViewEntry } from './logsTypes';

interface LogsEntryRowProps {
    entry: LogsViewEntry;
    /** True when the log holds calls to more than one model; a name every row shares says nothing. */
    showModel: boolean;
    onOpen: () => void;
}

/** The figures follow each other on the second line; on a wide screen each has a column. */
const FIGURE = 'whitespace-nowrap tabular-nums lg:row-start-1 lg:text-right lg:text-sm lg:text-ink-700';

export function LogsEntryRow({ entry, showModel, onOpen }: LogsEntryRowProps) {
    const kind = logEntryKind(entry);
    if (kind === 'wait') {
        return (
            <li className="flex justify-between gap-4 px-4 py-2.5 text-xs text-ink-500">
                <span className="min-w-0 break-words">{logWaitText(entry)}</span>
                <span className="tabular-nums whitespace-nowrap">{logTime(entry)}</span>
            </li>
        );
    }

    const name = logCallName(entry.function);
    const status = logStatus(entry);
    const problem = logProblemLine(entry);
    const step = pipelineStepTitle(entry.stepId);
    const cost = costOfLogEntry(entry);
    const tokens = logTokens(entry);

    return (
        <li>
            <button
                type="button"
                onClick={onOpen}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_7rem_5rem_6rem_7.5rem] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-left hover:bg-wash transition-colors cursor-pointer -outline-offset-2"
            >
                <span className="min-w-0 flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="min-w-0 break-words font-bold text-ink-900">{name}</span>{' '}
                    {status === 'Running' && <WorkingMark label="Running now" size={12} />}
                    {status === 'Failed' && <span className="font-bold text-blush-700">Failed</span>}
                    {(status === 'Stopped' || status === 'Started') && (
                        <span className="text-ink-600">{status}</span>
                    )}
                    {status === 'Done' && Number(entry.attempts) > 1 && (
                        <span className="text-ember-700">Sent {entry.attempts} times</span>
                    )}
                </span>
                <span className="whitespace-nowrap text-right text-xs tabular-nums text-ink-500 lg:col-start-5">
                    {logTime(entry)}
                </span>
                <span className="col-span-2 flex flex-wrap gap-x-3 text-xs text-ink-500 lg:contents">
                    <span className="min-w-0 break-words lg:col-start-1 lg:row-start-2">
                        {step}
                        {showModel && entry.modelUsed && (
                            <span className="hidden md:inline">
                                {step && ' · '}
                                {entry.modelUsed.slice(entry.modelUsed.lastIndexOf('/') + 1)}
                            </span>
                        )}
                    </span>
                    {tokens > 0 && (
                        <span
                            className={`${FIGURE} lg:col-start-2`}
                            title={`${tokens.toLocaleString()} tokens`}
                        >
                            {formatTokenCount(tokens)} tokens
                        </span>
                    )}
                    {cost && (
                        <span
                            className={`${FIGURE} lg:col-start-3`}
                            title={cost.exact ? COST_BILLED : COST_ESTIMATED}
                            data-testid="log-entry-cost"
                        >
                            {formatCallCost(cost)}
                        </span>
                    )}
                    <span className={`${FIGURE} lg:col-start-4`}>{logDuration(entry)}</span>
                </span>
                {problem && (
                    <span
                        className={`col-span-full line-clamp-2 break-words text-xs lg:row-start-3 ${status === 'Failed' ? 'text-blush-700' : 'text-ink-600'}`}
                    >
                        {problem}
                    </span>
                )}
            </button>
        </li>
    );
}
