/**
 * @module domain/story/logEntryView
 * What the Author's Log says about one entry: its name, whether and why it failed, the texts that
 * were sent and came back, and the facts about the call. The list, the window that opens from it
 * and the text export all read these, so they always agree.
 */

import { pipelineStepTitle } from '@/config';
import { PROVIDER_NAMES, type ProviderId } from '@/types/providers';
import { formatElapsed } from '@/utils/elapsed';
import { costOfLogEntry, formatCallCost } from './callCost';
import { plainFindings } from './plainFindings';
import type { VerboseLogEntry, VerboseLogRetryError } from './logFormatter';
import { usagePartsOf } from './usageSummary';

/** A model call, a check the app ran on what came back, a stage of a recording, or a pause. */
export type LogKind = 'call' | 'check' | 'audio' | 'wait';
export type LogViewEntry = VerboseLogEntry & {
    id?: string | number;
    isError?: boolean;
    /** Ended by the author, so nothing went wrong. */
    isStopped?: boolean;
    isAudio?: boolean;
    category?: string;
};

export interface LogFact {
    label: string;
    value: string;
}
export interface LogPart {
    /** Left out for the text the tab itself is named after. */
    heading?: string;
    text: string;
}
export type LogTabId = 'answer' | 'thinking' | 'prompt' | 'details';
export interface LogTab {
    id: LogTabId;
    label: string;
    parts: LogPart[];
}

/** Ended by the author. Entries from older versions have only the sentence to go by. */
const wasStopped = (entry: LogViewEntry): boolean =>
    Boolean(entry.isStopped) || /^Stopped by you/.test(entry.validationSummary || '');

/** True when something went wrong; a stop is not a failure, though it is stored as an error. */
export const logEntryFailed = (entry: LogViewEntry): boolean =>
    !wasStopped(entry) &&
    (entry.status === 'error' || entry.status === 'validation_failed' || Boolean(entry.isError));

export function logEntryKind(entry: LogViewEntry): LogKind {
    if (entry.isDelay || entry.status === 'delay') return 'wait';
    if (entry.isAudio || entry.category === 'audio') return 'audio';
    // A step that broke down without calling a model has only its reason to show, as a check does.
    if (entry.isValidation || (logEntryFailed(entry) && !entry.modelUsed)) return 'check';
    return 'call';
}

/**
 * The name of an entry without the numbering of the code: "Scene Reviewer (Attempt 2/3)" is
 * "Scene Reviewer (try 2 of 3)", and a first try is not mentioned.
 */
export function logCallName(name: string | undefined): string {
    const plain = String(name || '')
        .replace(/^(?:\[[^\]]+\]\s*)+/, '')
        .replace(/\s*\((?:(?:Tier|Phase)\s+)?\d+(?:\.\d+)?[A-Z]?\)/g, '')
        .replace(/\bSequence (\d+), Scene (\d+)\b/g, 'Scene $1.$2')
        .replace(/(?:,\s*)?\bAttempt 1(?:\/\d+)?\b/gi, '')
        .replace(/\bAttempt (\d+)/gi, 'try $1')
        .replace(/\((Turn|Pass) (?=\d)/g, (_, word: string) => `(${word.toLowerCase()} `)
        .replace(/\b(\d+)\/(\d+)\b/g, '$1 of $2')
        .replace(/\(\s*(?:,\s*)?/g, '(')
        .replace(/\s*\(\s*\)/g, '')
        .trim();
    return plain || 'Unnamed step';
}

/** One line of what went wrong, whichever way the step stored it. */
export function logErrorText(error: string | VerboseLogRetryError | null | undefined): string {
    if (!error) return '';
    return typeof error === 'string' ? error : error.error || JSON.stringify(error);
}

/** A summary without the bracketed tag that entries from older versions start with. */
const plainSummary = (summary: string | undefined): string =>
    String(summary || '')
        .replace(/^\[[^\]]+\]\s*(?:(?:PASS|FAIL):\s*)?/, '')
        .trim();

/** What a check found or a broken step reported, one text per finding. */
function findingsOf(entry: LogViewEntry): string[] {
    const listed = plainFindings((entry.errors || []).map(logErrorText).filter(Boolean));
    if (listed.length > 0) return listed;
    return [entry.prompt || plainSummary(entry.validationSummary)].filter(Boolean);
}

export interface LogProblem {
    /** One for a call; a check has one per finding. */
    reasons: string[];
    /** What was done about it, or what the author can do. */
    next: string;
}

/** Why an entry failed or was stopped. Null when it did neither. */
export function logProblem(entry: LogViewEntry): LogProblem | null {
    if (wasStopped(entry)) return { reasons: [plainSummary(entry.validationSummary)], next: '' };
    if (!logEntryFailed(entry)) return null;
    if (logEntryKind(entry) === 'check') return { reasons: findingsOf(entry), next: entry.actionTaken || '' };
    const reason = entry.error || plainSummary(entry.validationSummary) || logErrorText(entry.errors?.at(-1));
    return { reasons: [reason || 'No reason was given.'], next: entry.actionTaken || '' };
}

/** The same on one line. */
export function logProblemLine(entry: LogViewEntry): string {
    const [first = '', ...more] = logProblem(entry)?.reasons || [];
    return more.length > 0 ? `${first} (and ${more.length} more)` : first;
}

/** Why a pause was taken, and for how long. */
export function logWaitText(entry: LogViewEntry): string {
    const seconds = Number(entry.durationSec) || 0;
    const reason = plainSummary(entry.validationSummary).replace(/\s*\([\d.]+s \/ \d+ms\)$/, '');
    return `Waited ${seconds < 10 ? Number(seconds.toFixed(1)) : Math.round(seconds)} s${reason ? `: ${reason}` : ''}`;
}

/** When an entry was logged; the day is named when it was not today. */
export function logTime(entry: LogViewEntry): string {
    const at = new Date(entry.isoTimestamp || entry.timestamp || '');
    if (Number.isNaN(at.getTime())) return entry.timestamp || '';
    const today = at.toDateString() === new Date().toDateString();
    return at.toLocaleString([], {
        ...(today ? {} : { month: 'short', day: 'numeric' }),
        hour: 'numeric',
        minute: '2-digit'
    });
}

/** How long a call took, as "2 min 5 s". Empty when it was not timed. */
export function logDuration(entry: LogViewEntry): string {
    const ms = Number(entry.durationMs) || Number(entry.durationSec) * 1000 || 0;
    if (ms <= 0) return '';
    return ms < 1000 ? 'Under 1 s' : formatElapsed(ms);
}

/** What a call used, counted the way the totals at the top of the log count it. */
export const logTokens = (entry: LogViewEntry): number =>
    Object.values(usagePartsOf(entry)).reduce((sum, part) => sum + part, 0);

/** How an entry ended, in one word. */
export function logStatus(entry: LogViewEntry): string {
    if (wasStopped(entry)) return 'Stopped';
    if (logEntryFailed(entry)) return 'Failed';
    if (entry.status === 'pending') return 'Running';
    // A stage of a recording logs its start and its end as two entries.
    if (entry.status === 'running') return 'Started';
    return logEntryKind(entry) === 'check' ? 'Passed' : 'Done';
}

const tokens = (n: number): string => `${n.toLocaleString()} ${n === 1 ? 'token' : 'tokens'}`;
const share = (part: number, whole: number | null | undefined): string =>
    whole && whole > 0 ? ` (${Math.min(100, Math.round((part / whole) * 100))}%)` : '';

function thinkingText(entry: LogViewEntry): string {
    const thinking = (entry.parameters || entry.requestParameters)?.thinking;
    if (!thinking) return '';
    if (!thinking.enabled) return 'Off';
    const level = thinking.effort || thinking.level || 'On';
    return `${level.charAt(0).toUpperCase()}${level.slice(1)}${thinking.budget ? `, up to ${tokens(thinking.budget)}` : ''}`;
}

/** Everything on record about one entry besides its texts. Only what is known is listed. */
export function logFacts(entry: LogViewEntry): LogFact[] {
    const facts: LogFact[] = [];
    const add = (label: string, value: unknown): void => {
        if (value !== undefined && value !== null && value !== '')
            facts.push({ label, value: String(value) });
    };
    const p = entry.parameters || entry.requestParameters || {};
    const count = (label: string, n: number | null | undefined, of?: number | null): void => {
        if (n && n > 0) add(label, `${tokens(n)}${share(n, of)}`);
    };
    const isCall = logEntryKind(entry) === 'call';

    add('Status', logStatus(entry));
    add('Step', pipelineStepTitle(entry.stepId));
    add('Time', entry.isoTimestamp ? new Date(entry.isoTimestamp).toLocaleString() : entry.timestamp);
    add('Took', logDuration(entry));
    if (Number(entry.attempts) > 1) add('Sent', `${entry.attempts} times`);
    if (!isCall) return facts;

    const service = entry.provider || p.provider;
    add('Service', PROVIDER_NAMES[service as ProviderId] || service);
    add('Answered by', entry.routedProvider);
    add('Model', entry.modelUsed || p.model);
    add('Address', p.endpoint);
    add(
        'Answer limit',
        Number(p.maxTokens || entry.maxTokens) ? tokens(Number(p.maxTokens || entry.maxTokens)) : ''
    );
    add('Temperature', p.temperature);
    add('Thinking', thinkingText(entry));
    if (p.isJson) add('Answer format', 'JSON');
    const timeoutMs = p.timeoutSeconds ? p.timeoutSeconds * 1000 : p.timeoutMs;
    add('Time limit', timeoutMs ? formatElapsed(timeoutMs).replace(' min 0 s', ' min') : '');
    const parts = usagePartsOf(entry);
    count('Prompt', entry.promptTokens);
    count('Read from cache', entry.cachedTokens, entry.promptTokens);
    count('Written to cache', entry.cacheWriteTokens, entry.promptTokens);
    count('Thinking used', parts.thinking);
    count('Answer', parts.output);
    count('Total', logTokens(entry));
    const cost = costOfLogEntry(entry);
    if (cost) add('Cost', formatCallCost(cost));
    const tries = (entry.errors || []).filter(
        (error, _, all) => all.length > 1 || logErrorText(error) !== entry.error
    );
    tries.forEach((error, i) => {
        const at = typeof error === 'object' && error?.timestamp ? `${error.timestamp}: ` : '';
        add(
            `Failed try ${(typeof error === 'object' && error?.attempt) || i + 1}`,
            `${at}${logErrorText(error)}`
        );
    });
    if (entry.errorDetails && entry.errorDetails !== entry.error) add('Error details', entry.errorDetails);
    return facts;
}

/** The texts of an entry, one tab each, in the order a reader wants them. */
export function logTabs(entry: LogViewEntry): LogTab[] {
    const tabs: LogTab[] = [];
    const add = (id: LogTabId, label: string, parts: LogPart[]): void => {
        const filled = parts.filter(({ text }) => text.trim());
        if (filled.length === 0) return;
        tabs.push({ id, label, parts: filled });
    };
    const kind = logEntryKind(entry);
    if (kind === 'check') {
        const problem = logProblem(entry);
        const details = entry.errorDetails || '';
        add('answer', 'Findings', [
            { text: problem ? '' : findingsOf(entry).join('\n\n') },
            { heading: 'Details', text: details === problem?.reasons.join('\n') ? '' : details },
            { heading: 'What came back', text: entry.rawOutputSnippet || '' }
        ]);
        return tabs;
    }
    add('answer', 'Answer', [{ text: entry.response || entry.responseSnippet || '' }]);
    add('thinking', 'Thinking', [{ text: entry.reasoningText || '' }]);
    add('prompt', kind === 'call' ? 'Prompt' : 'Details', [
        {
            heading: 'System prompt',
            text: kind === 'call' ? entry.finalSystemPrompt || entry.systemPrompt || '' : ''
        },
        { heading: 'Prompt', text: entry.prompt || '' }
    ]);
    return tabs;
}

/**
 * Entries read back from storage. A call that was still running when the app closed got no
 * answer, so it does not stay "running" for ever.
 */
export function settleInterruptedCalls<T extends { status?: string }>(entries: T[]): T[] {
    return entries.map((entry) =>
        entry?.status === 'pending'
            ? {
                  ...entry,
                  status: 'error',
                  isError: true,
                  error: 'The app was closed before the model answered.'
              }
            : entry
    );
}
