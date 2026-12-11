/**
 * @module views/logs/logsTypes
 * Shared TypeScript interfaces for the pipeline telemetry log inspector.
 */

import type React from 'react';
import type { VerboseLogEntry } from '@/domain/story';

export type LogFilterKey = 'all' | 'calls' | 'errors' | 'validations' | 'audio' | string;

export interface LogsViewEntry extends VerboseLogEntry {
    id?: string | number;
    attempt?: number | string;
    isError?: boolean;
    isDelay?: boolean;
    isValidation?: boolean;
    isAudio?: boolean;
    category?: string;
    tierName?: string;
    actionTaken?: string;
    cachedTokens?: number | null;
    cacheWriteTokens?: number | null;
    costUsd?: number | null;
    costExact?: boolean;
    routedProvider?: string;
    modelRole?: string;
    modelSize?: string;
    tokensUsed?: number | null;
    responseSnippet?: string;
    [key: string]: unknown;
}

export interface LogsViewProps {
    promptLog: LogsViewEntry[];
    setPromptLog: React.Dispatch<React.SetStateAction<LogsViewEntry[]>> | ((next: LogsViewEntry[]) => void);
    logFilter: LogFilterKey;
    setLogFilter: (filter: LogFilterKey) => void;
    openLogDetailModal: (tab: 'verbose' | 'prompt' | 'thinking' | 'response', entry: LogsViewEntry) => void;
    showToast?: (message: string, type?: string) => void;
    storyTitle?: string;
}
