/**
 * @module components/modals/LogDetailModal
 * One entry of the Author's Log at full size: why it failed when it did, then the answer, the
 * thinking, the prompt and the facts of the call, one tab each. See `docs/LOG_ENTRIES.md`.
 */

import { useRef, useState } from 'react';
import { ChoiceBar } from '@/components/common/ChoiceBar';
import { Findings } from '@/components/common/Findings';
import { READER_ICON_BUTTON, ReaderDialog } from '@/components/common/ReaderDialog';
import { Copy, Download } from '@/components/icons';
import { pipelineStepTitle } from '@/config';
import {
    formatVerboseLogEntry,
    logCallName,
    logDuration,
    logEntryFailed,
    logEntryKind,
    logFacts,
    logProblem,
    logStatus,
    logTabs,
    logTime,
    type LogTab,
    type LogViewEntry
} from '@/domain/story';
import { useOpensAtTop } from '@/hooks/useOpensAtTop';
import { copyVerboseLogToClipboard, downloadVerboseLogFile } from '@/services/browser';

export interface LogDetailModalProps {
    /** Null while the window is closed. */
    entry: LogViewEntry | null;
    onClose: () => void;
    onStep?: (delta: -1 | 1) => void;
    hasPrevious?: boolean;
    hasNext?: boolean;
    showToast?: (message: string, type?: string) => void;
}

const FOOTER_BUTTON =
    'min-h-11 md:min-h-9 px-3 rounded-lg text-xs font-bold bg-surface hover:bg-wash text-ink-800 border border-edge-strong transition-colors flex items-center gap-1.5';
const DETAILS: LogTab = { id: 'details', label: 'Details', parts: [] };

/** Many steps answer in tags or JSON, which only line up in a fixed-width font. */
const isMarkup = (text: string): boolean => /^\s*(?:[[{<]|```)/.test(text);

export function LogDetailModal({ entry, ...rest }: LogDetailModalProps) {
    return entry ? <LogEntryReader entry={entry} {...rest} /> : null;
}

function LogEntryReader({ entry, showToast, ...dialog }: LogDetailModalProps & { entry: LogViewEntry }) {
    // Kept while stepping, so one can read the prompt of call after call.
    const [picked, setPicked] = useState<LogTab['id'] | null>(null);
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const tabs = [...logTabs(entry), ...(logEntryKind(entry) === 'call' ? [DETAILS] : [])];
    const tab = tabs.find(({ id }) => id === picked) || tabs[0] || DETAILS;
    useOpensAtTop(bodyRef, `${entry.id} ${tab.id}`);

    const facts = logFacts(entry);
    const name = logCallName(entry.function);
    const problem = logProblem(entry);
    const status = logStatus(entry);
    const subtitle = [
        status !== 'Done' && status,
        pipelineStepTitle(entry.stepId),
        logTime(entry),
        logDuration(entry),
        entry.modelUsed
    ].filter(Boolean);

    const copy = (text: string, what: string): void => {
        copyVerboseLogToClipboard(text, showToast, `Copied the ${what}`);
    };
    const tabText =
        tab.id === 'details'
            ? facts.map(({ label, value }) => `${label}: ${value}`).join('\n')
            : tab.parts.map(({ heading, text }) => (heading ? `${heading}\n\n${text}` : text)).join('\n\n');
    const hasTabs = tabs.length > 1;

    return (
        <ReaderDialog
            {...dialog}
            className="log-entry-reader"
            label={name}
            noun="entry"
            title={name}
            subtitle={subtitle.join(' · ')}
            bar={
                hasTabs && (
                    <div className="px-4 md:px-6 py-2 border-b border-edge overflow-x-auto no-scrollbar">
                        <ChoiceBar
                            name="Part of this entry"
                            value={tab.id}
                            options={tabs.map(({ id, label }) => ({ value: id, label }))}
                            onChange={setPicked}
                        />
                    </div>
                )
            }
            footer={
                <footer className="flex items-center justify-end gap-2 px-4 md:px-6 py-3 border-t border-edge">
                    <button
                        type="button"
                        className={`${READER_ICON_BUTTON} mr-auto -ml-3`}
                        aria-label="Download as text"
                        title="Download as text"
                        onClick={() =>
                            downloadVerboseLogFile(
                                `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
                                formatVerboseLogEntry(entry)
                            )
                        }
                    >
                        <Download size={16} />
                    </button>
                    <button
                        type="button"
                        className={FOOTER_BUTTON}
                        onClick={() => copy(formatVerboseLogEntry(entry), 'whole entry')}
                    >
                        <Copy size={13} /> {hasTabs ? 'Copy everything' : 'Copy'}
                    </button>
                    {hasTabs && (
                        <button
                            type="button"
                            className={FOOTER_BUTTON}
                            onClick={() => copy(tabText, tab.label.toLowerCase())}
                        >
                            <Copy size={13} /> Copy {tab.label.toLowerCase()}
                        </button>
                    )}
                </footer>
            }
        >
            <div ref={bodyRef} className="flex-1 min-w-0 overflow-y-auto px-4 md:px-6 py-4 space-y-4">
                {problem && <Findings {...problem} failed={logEntryFailed(entry)} />}
                {tab.id === 'details' && (!problem || hasTabs) && (
                    <dl className="grid grid-cols-1 md:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 md:gap-y-2 text-sm">
                        {facts.map(({ label, value }, i) => (
                            <div key={`${label}-${i}`} className="contents">
                                <dt className="text-ink-500">{label}</dt>
                                <dd className="text-ink-900 whitespace-pre-wrap break-words mb-2 md:mb-0">
                                    {value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                )}
                {tab.parts.map(({ heading, text }) => (
                    <section key={heading || tab.id} className="space-y-1">
                        {heading && <h3 className="text-sm font-bold text-ink-900">{heading}</h3>}
                        <p
                            className={`leading-relaxed text-ink-800 whitespace-pre-wrap break-words ${
                                tab.id === 'prompt' || isMarkup(text)
                                    ? 'font-mono text-xs'
                                    : 'text-sm max-w-prose'
                            }`}
                        >
                            {text}
                        </p>
                    </section>
                ))}
            </div>
        </ReaderDialog>
    );
}
