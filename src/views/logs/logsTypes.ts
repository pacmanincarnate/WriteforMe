/**
 * @module views/logs/logsTypes
 * The types the parts of the Author's Log share.
 */

import type React from 'react';
import type { LogViewEntry } from '@/domain/story';

export type LogFilterKey = 'all' | 'calls' | 'errors' | 'validations' | 'audio' | string;

export interface LogsViewEntry extends LogViewEntry {
    tierName?: string;
    [key: string]: unknown;
}

export interface LogsViewProps {
    promptLog: LogsViewEntry[];
    setPromptLog: React.Dispatch<React.SetStateAction<LogsViewEntry[]>> | ((next: LogsViewEntry[]) => void);
    logFilter: LogFilterKey;
    setLogFilter: (filter: LogFilterKey) => void;
    openLogDetailModal: (entry: LogsViewEntry, among: LogsViewEntry[]) => void;
    showToast?: (message: string, type?: string) => void;
    storyTitle?: string;
}
