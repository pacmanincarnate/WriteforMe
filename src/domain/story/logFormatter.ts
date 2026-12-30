/**
 * @module domain/story/logFormatter
 * The Author's Log as plain text, for copying and for a file: one entry, or all that are in view.
 */

import {
    logCallName,
    logDuration,
    logEntryFailed,
    logEntryKind,
    logFacts,
    logProblem,
    logTabs,
    logTime,
    logWaitText
} from './logEntryView';
import { summarizeUsage } from './usageSummary';

export interface VerboseLogThinkingConfig {
    enabled?: boolean;
    budget?: number;
    effort?: string;
    level?: string;
}

export interface VerboseLogParameters {
    provider?: string;
    model?: string;
    modelSize?: string;
    endpoint?: string;
    maxTokens?: number | string;
    temperature?: number | string;
    isJson?: boolean;
    thinking?: VerboseLogThinkingConfig;
    timeoutSeconds?: number;
    timeoutMs?: number;
}

export interface VerboseLogRetryError {
    error?: string;
    attempt?: number | string;
    timestamp?: string;
}

export interface VerboseLogEntry {
    function?: string;
    stepId?: string | number;
    timestamp?: string;
    isoTimestamp?: string;
    status?: string;
    durationSec?: number | null;
    durationMs?: number | null;
    pipelineAttempt?: number | string;
    pipelineMaxAttempts?: number | string;
    attempts?: number | string;
    maxRetries?: number | string;
    actionTaken?: string;
    isDelay?: boolean;
    isValidation?: boolean;
    validationSummary?: string;
    errors?: Array<string | VerboseLogRetryError>;
    prompt?: string;
    systemPrompt?: string;
    finalSystemPrompt?: string;
    reasoningText?: string;
    response?: string;
    responseSnippet?: string;
    provider?: string;
    modelUsed?: string;
    modelRole?: string;
    modelSize?: string;
    maxTokens?: number | string;
    promptTokens?: number | null;
    thinkingTokens?: number | null;
    reasoningTokensUsed?: number | null;
    responseTokens?: number | null;
    tokensUsed?: number | null;
    cachedTokens?: number | null;
    cacheWriteTokens?: number | null;
    costUsd?: number | null;
    costExact?: boolean;
    /** The host that answered, when the service passes calls on to others. */
    routedProvider?: string | null;
    error?: string;
    lastError?: string;
    errorDetails?: string;
    /** The start of an answer that could not be read. */
    rawOutputSnippet?: string | null;
    parameters?: VerboseLogParameters;
    requestParameters?: VerboseLogParameters;
}

const RULE = '='.repeat(80);
const LABEL_WIDTH = 18;

/** One entry as plain text: what it was, why it failed, and every text that was sent and came back. */
export function formatVerboseLogEntry(entry: VerboseLogEntry | null | undefined): string {
    if (!entry) return '(Empty log entry)';
    const lines = [RULE, logCallName(entry.function), RULE];
    const name = entry.function !== logCallName(entry.function) && entry.function;
    const facts = [...logFacts(entry), ...(name ? [{ label: 'Name in the code', value: name }] : [])];
    for (const { label, value } of facts) lines.push(`${`${label}:`.padEnd(LABEL_WIDTH)}${value}`);

    if (logEntryKind(entry) === 'wait') return [...lines, logWaitText(entry), ''].join('\n');

    const problem = logProblem(entry);
    if (problem) {
        lines.push('', `--- Why it ${logEntryFailed(entry) ? 'failed' : 'stopped'} ---`, ...problem.reasons);
        if (problem.next) lines.push('', problem.next);
    }
    for (const tab of logTabs(entry)) {
        for (const { heading, text } of tab.parts) lines.push('', `--- ${heading || tab.label} ---`, text);
    }
    return [...lines, ''].join('\n');
}

/** The entries in view as one text file: the totals, a list of what ran, then every entry in full. */
export function formatAllVerboseLogs(
    logs: VerboseLogEntry[] = [],
    storyTitle = 'Untitled',
    filterName = 'all'
): string {
    const { parts, tokens, calls } = summarizeUsage(logs);
    const failed = logs.filter(logEntryFailed).length;
    const facts: Array<[string, string]> = [
        ['Story', storyTitle],
        ['Exported', `${new Date().toLocaleString()} (${new Date().toISOString()})`],
        ['Showing', filterName],
        ['Entries', `${logs.length}, ${failed} failed`],
        ['Tokens', `${tokens.toLocaleString()} in ${calls} calls`],
        ['Sent', (parts.input + parts.cacheRead + parts.cacheWrite).toLocaleString()],
        ['Thinking', parts.thinking.toLocaleString()],
        ['Answers', parts.output.toLocaleString()]
    ];
    const list = logs.map((entry, i) => {
        const what =
            logEntryKind(entry) === 'wait'
                ? logWaitText(entry)
                : [logCallName(entry.function), logDuration(entry), logEntryFailed(entry) ? 'failed' : '']
                      .filter(Boolean)
                      .join(', ');
        return `${String(i + 1).padStart(3)}. ${logTime(entry)}  ${what}`;
    });
    return [
        ...facts.map(([label, value]) => `${`${label}:`.padEnd(LABEL_WIDTH)}${value}`),
        '',
        ...list,
        '',
        ...logs.map(formatVerboseLogEntry)
    ].join('\n');
}
