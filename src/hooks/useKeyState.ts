/**
 * @module hooks/useKeyState
 * What a service says about the API key in a field, asked once the author stops typing.
 */

import { useCallback, useEffect, useState } from 'react';
import { checkServiceKey, knownKeyState, type KeyedService, type KeyState } from '@/services/llm';

export type KeyFieldState = 'empty' | 'checking' | KeyState;

const TYPING_PAUSE_MS = 500;

export function useKeyState(service: KeyedService, key: string): { state: KeyFieldState; askAgain: () => void } {
    const [answer, setAnswer] = useState<{ service: KeyedService; key: string; state: KeyState } | null>(null);
    const [asked, setAsked] = useState(0);
    const typed = key.trim();

    useEffect(() => {
        if (!typed || knownKeyState(service, typed)) return;
        let isCurrent = true;
        const timer = setTimeout(async () => {
            const state = await checkServiceKey(service, typed);
            if (isCurrent) setAnswer({ service, key: typed, state });
        }, TYPING_PAUSE_MS);
        return () => {
            isCurrent = false;
            clearTimeout(timer);
        };
    }, [service, typed, asked]);

    const askAgain = useCallback(() => {
        setAnswer(null);
        setAsked((count) => count + 1);
    }, []);

    const answered = answer?.service === service && answer.key === typed ? answer.state : undefined;
    const state = !typed ? 'empty' : (knownKeyState(service, typed) ?? answered ?? 'checking');
    return { state, askAgain };
}
