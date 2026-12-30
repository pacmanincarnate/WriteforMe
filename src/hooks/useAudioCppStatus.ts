/**
 * @module hooks/useAudioCppStatus
 * Whether Audio.cpp answers right now, and which of its models are there. Asked when a page that
 * needs to know opens, when the address changes, and when the author says so.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { askAudioCpp, audioStudioUrl, type AudioCppHealth } from './voicesThatRead';

const WAIT_MS = 3000;

export interface UseAudioCppStatusResult {
    /** Null until it has answered, or has not in time. */
    health: AudioCppHealth | null;
    check: () => Promise<void>;
}

/** `onRunning` is told each time it answers, so that voices given up on earlier are tried again. */
export function useAudioCppStatus(
    url: string,
    isNeeded: boolean,
    onRunning: () => void
): UseAudioCppStatusResult {
    const [health, setHealth] = useState<AudioCppHealth | null>(null);
    const latest = useRef(0);
    const tell = useRef(onRunning);
    tell.current = onRunning;

    const check = useCallback(async () => {
        const mine = ++latest.current;
        setHealth(null);
        const found = await askAudioCpp(audioStudioUrl(url), WAIT_MS);
        if (mine !== latest.current) return;
        setHealth(found);
        if (found.isRunning) tell.current();
    }, [url]);

    useEffect(() => {
        if (isNeeded) void check();
        const calls = latest;
        return () => {
            calls.current++;
        };
    }, [check, isNeeded]);

    return { health, check };
}
