/**
 * @module hooks/useLogDetailModal
 * Which entry of the Author's Log is open in its window, and the entries its arrows step through.
 */

import { useState } from 'react';
import type { LogViewEntry } from '@/domain/story';

export interface UseLogDetailModalParams {
    /** The current log: an open entry that is still running fills in as its answer arrives. */
    promptLog: ReadonlyArray<LogViewEntry | null | undefined>;
}

export interface LogDetailState {
    /** Null while the window is closed. */
    entry: LogViewEntry | null;
    hasPrevious: boolean;
    hasNext: boolean;
    /** Left out when there is nothing to step to. */
    onStep?: (delta: -1 | 1) => void;
    onClose: () => void;
}

/** Opens an entry; `among` is the list it was picked from, for the arrows. */
export type OpenLogDetailModal = (entry: LogViewEntry, among?: ReadonlyArray<LogViewEntry>) => void;

export interface UseLogDetailModalResult {
    logDetail: LogDetailState;
    openLogDetailModal: OpenLogDetailModal;
}

export function useLogDetailModal({ promptLog }: UseLogDetailModalParams): UseLogDetailModalResult {
    const [open, setOpen] = useState<{ entry: LogViewEntry; among: ReadonlyArray<LogViewEntry> } | null>(
        null
    );
    const at = open ? open.among.findIndex(({ id }) => id === open.entry.id) : -1;
    const entry = open && (promptLog.find((logged) => logged && logged.id === open.entry.id) || open.entry);

    return {
        logDetail: {
            entry,
            hasPrevious: at > 0,
            hasNext: open !== null && at >= 0 && at < open.among.length - 1,
            onStep:
                open && open.among.length > 1
                    ? (delta) => {
                          const next = open.among[at + delta];
                          if (next) setOpen({ ...open, entry: next });
                      }
                    : undefined,
            onClose: () => setOpen(null)
        },
        openLogDetailModal: (picked, among = [picked]) => setOpen({ entry: picked, among })
    };
}
