/**
 * @module hooks/useShellViewState
 * Small pieces of view state the shell hands to more than one view.
 */

import { useCallback, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { STORAGE_KEYS } from '@/config';
import { useSettingsStore } from '@/stores';

type Setter<T> = Dispatch<SetStateAction<T>>;

/**
 * Master toggle for Narrative Lenses. On by default, so narrative styles shape scene drafting
 * unless the user turned them off.
 */
export function useNarrativeLensesToggle(): [boolean, Setter<boolean>] {
    const enabled = useSettingsStore((state) => state.enableNarrativeLenses);
    const setEnabled = useCallback<Setter<boolean>>((next) => {
        const { enableNarrativeLenses, updateSetting } = useSettingsStore.getState();
        const value = typeof next === 'function' ? next(enableNarrativeLenses) : next;
        updateSetting('enableNarrativeLenses', value, STORAGE_KEYS.enableNarrativeLensesV2);
    }, []);
    return [enabled, setEnabled];
}

export interface UseAudioFollowStateResult {
    /** Whether the reader keeps scrolling to the line being spoken. */
    isFollowingAudio: boolean;
    setIsFollowingAudio: Setter<boolean>;
    isFollowingAudioRef: MutableRefObject<boolean>;
    /** Bumped to ask the reader to jump back to the spoken line. */
    returnToAudioNonce: number;
    setReturnToAudioNonce: Setter<number>;
}

export function useAudioFollowState(): UseAudioFollowStateResult {
    const [isFollowingAudio, setIsFollowingAudio] = useState(true);
    const isFollowingAudioRef = useRef(true);
    const [returnToAudioNonce, setReturnToAudioNonce] = useState(0);
    return { isFollowingAudio, setIsFollowingAudio, isFollowingAudioRef, returnToAudioNonce, setReturnToAudioNonce };
}
