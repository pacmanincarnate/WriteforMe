/**
 * @module hooks/voiceAuditionState
 * Audition playback state for voice management: auditioning flags/target,
 * audio/blob/session refs, the invalidation chain ref, and the stop handlers
 * that tear down audition + TTS playback.
 */

import { useCallback, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';

export interface UseVoiceAuditionStateParams {
    stopTtsPlaybackRef: MutableRefObject<() => void>;
}

/** Owns audition state/refs and the audition/TTS stop handlers. */
export function useVoiceAuditionState({ stopTtsPlaybackRef }: UseVoiceAuditionStateParams) {
    const [isAuditioningVoice, setIsAuditioningVoice] = useState(false);
    const [auditioningTarget, setAuditioningTarget] = useState<string | null>(null);
    const isAuditioningVoiceRef = useRef(isAuditioningVoice);
    isAuditioningVoiceRef.current = isAuditioningVoice;
    const auditionAudioRef = useRef<HTMLAudioElement | null>(null);
    const auditionBlobUrlRef = useRef<string | null>(null);
    const auditionSessionIdRef = useRef(0);
    /** Ends the making of a voice for a sample that nobody waits for any more. */
    const stopMakingVoiceRef = useRef<() => void>(() => {});
    const voiceInvalidationPromiseRef = useRef<Promise<void>>(Promise.resolve());

    const stopAuditionPlayback = useCallback(() => {
        auditionSessionIdRef.current += 1;
        stopMakingVoiceRef.current();
        if (auditionAudioRef.current) {
            try {
                auditionAudioRef.current.onended = null;
                auditionAudioRef.current.onerror = null;
                auditionAudioRef.current.pause();
                auditionAudioRef.current.removeAttribute('src');
                auditionAudioRef.current.load();
            } catch {
                // Ignore HTMLAudio teardown failures
            }
            auditionAudioRef.current = null;
        }
        if (auditionBlobUrlRef.current) {
            try {
                URL.revokeObjectURL(auditionBlobUrlRef.current);
            } catch {
                // Ignore URL revoke errors
            }
            auditionBlobUrlRef.current = null;
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // Ignore speechSynthesis cancel errors
            }
        }
        setIsAuditioningVoice(false);
        setAuditioningTarget(null);
    }, []);

    const stopAllAudioPlayback = useCallback(() => {
        stopAuditionPlayback();
        stopTtsPlaybackRef.current();
    }, [stopAuditionPlayback, stopTtsPlaybackRef]);

    return {
        isAuditioningVoice,
        setIsAuditioningVoice,
        auditioningTarget,
        setAuditioningTarget,
        isAuditioningVoiceRef,
        auditionAudioRef,
        auditionBlobUrlRef,
        auditionSessionIdRef,
        stopMakingVoiceRef,
        voiceInvalidationPromiseRef,
        stopAuditionPlayback,
        stopAllAudioPlayback,
    };
}
