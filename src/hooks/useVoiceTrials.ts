/**
 * @module hooks/useVoiceTrials
 * Trying one voice after the other for a speaker. A seed always makes the same voice, so the ones
 * before are a list of seeds. It lasts as long as the page is open.
 */

import { useState } from 'react';

export interface UseVoiceTrialsParams {
    seed: number;
    setSeed: (seed: number) => void;
    /** Plays the voice as it is now, also when another one is playing. */
    play: () => void;
}

export interface UseVoiceTrialsResult {
    tryAnother: () => void;
    /** Null while there is no voice to go back to. */
    goBack: (() => void) | null;
}

export const randomVoiceSeed = (): number => Math.floor(Math.random() * 900000) + 100000;

export function useVoiceTrials({ seed, setSeed, play }: UseVoiceTrialsParams): UseVoiceTrialsResult {
    const [earlier, setEarlier] = useState<number[]>([]);
    const take = (next: number, before: number[]) => {
        setEarlier(before);
        setSeed(next);
        play();
    };
    return {
        tryAnother: () => take(randomVoiceSeed(), [...earlier, seed]),
        goBack: earlier.length ? () => take(earlier[earlier.length - 1], earlier.slice(0, -1)) : null
    };
}
