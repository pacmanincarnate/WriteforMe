/**
 * @module hooks/voiceAuditionPlayer
 * Master Identity Voice auditioning: system-voice fallback, Kokoro/browser
 * worker calibration, Audio Studio Bridge Master Voice fetch/queue, and
 * audition playback with session-token teardown.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { DEFAULT_SERVICE_URLS, migrateAudioDramaSettings, type AudioDramaSettings } from '@/config';
import {
    getVoiceReferenceTextForCharacter,
    RAIN_SENTENCE,
    type MasterVoiceRecordLike,
    type VoiceCastMember
} from '@/domain/audio';
import { resolveCharacter } from '@/domain/story';
import {
    activateAudioCppWave,
    enqueueAudioCppTask,
    getCachedSpeakerMasterVoice,
    isAudioCppQueueBusy,
    synthesizeAudioDramaChunk,
    ensureSpeakerMasterVoice,
    type KokoroWorkerHandle,
    type MasterVoiceRecord
} from '@/services/audio';
import { fetchWithTimeout } from '@/services/http';
import type { CastMember } from '@/types';
import type { AudioStoryRecord, ToastOptionsLike } from './voiceManagementTypes';

export interface UseVoiceTestAuditionParams {
    story: AudioStoryRecord | null | undefined;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    ttsWorkerRef: MutableRefObject<KokoroWorkerHandle | null>;
    ttsStatusRef: MutableRefObject<string>;
    isTtsBusyOrPlayingRef: MutableRefObject<boolean>;
    getOrCreateTtsWorkerRef: MutableRefObject<() => KokoroWorkerHandle | null>;
    initTtsEngineRef: MutableRefObject<(forceDevice?: string | null) => Promise<boolean>>;
    isAuditioningVoiceRef: MutableRefObject<boolean>;
    auditionSessionIdRef: MutableRefObject<number>;
    voiceInvalidationPromiseRef: MutableRefObject<Promise<void>>;
    auditionAudioRef: MutableRefObject<HTMLAudioElement | null>;
    auditionBlobUrlRef: MutableRefObject<string | null>;
    setIsAuditioningVoice: Dispatch<SetStateAction<boolean>>;
    setAuditioningTarget: Dispatch<SetStateAction<string | null>>;
    showToastRef: MutableRefObject<
        (
            message: string,
            variant?: 'success' | 'error' | 'info' | 'warning',
            options?: ToastOptionsLike | null
        ) => void
    >;
    getLlmKeysRef: MutableRefObject<() => { apiKey: string; openRouterKey: string }>;
    audioDramaSettingsRef: MutableRefObject<AudioDramaSettings>;
    stopAllAudioPlayback: () => void;
    invalidateSpeakerVoiceCache: (
        speakerName: VoiceCastMember | string,
        storyObj?: AudioStoryRecord | null,
        opts?: { clearBridgeWav?: boolean; clearVoiceIdb?: boolean }
    ) => Promise<void>;
}

/** Auditions a character's Master Voice across all backends; deps verbatim. */
export function useVoiceTestAudition({
    story,
    storyRef,
    ttsWorkerRef,
    ttsStatusRef,
    isTtsBusyOrPlayingRef,
    getOrCreateTtsWorkerRef,
    initTtsEngineRef,
    isAuditioningVoiceRef,
    auditionSessionIdRef,
    voiceInvalidationPromiseRef,
    auditionAudioRef,
    auditionBlobUrlRef,
    setIsAuditioningVoice,
    setAuditioningTarget,
    showToastRef,
    getLlmKeysRef,
    audioDramaSettingsRef,
    stopAllAudioPlayback,
    invalidateSpeakerVoiceCache
}: UseVoiceTestAuditionParams) {
    const testAuditionCharacterVoice = useCallback(
        async (
            charOrName: VoiceCastMember | string,
            options: { forceRecalibrate?: boolean } = {}
        ): Promise<void> => {
            const forceRecalibrate = Boolean(options?.forceRecalibrate);
            const charName =
                typeof charOrName === 'object' && charOrName !== null
                    ? charOrName.name || 'Character'
                    : String(charOrName);
            const anyPlaying = isTtsBusyOrPlayingRef.current || isAuditioningVoiceRef.current;
            if (anyPlaying) {
                stopAllAudioPlayback();
                if (!forceRecalibrate) return;
            }

            const myAuditionSession = auditionSessionIdRef.current + 1;
            auditionSessionIdRef.current = myAuditionSession;

            await (voiceInvalidationPromiseRef.current || Promise.resolve()).catch(() => {});
            if (auditionSessionIdRef.current !== myAuditionSession) return;

            const activeStory = storyRef.current || story || null;
            const activeCastList: VoiceCastMember[] =
                Array.isArray(activeStory?.cast) && activeStory.cast.length > 0
                    ? activeStory.cast
                    : Array.isArray(activeStory?.characters)
                      ? activeStory.characters
                      : [];
            const passedCharObj =
                typeof charOrName === 'object' && charOrName !== null ? charOrName : null;
            const freshCharObj =
                (passedCharObj?.id
                    ? activeCastList.find((c) => c && c.id === passedCharObj.id)
                    : null) ||
                resolveCharacter(charName, activeCastList as unknown as CastMember[]) ||
                passedCharObj;
            const goldStandardRefText =
                getVoiceReferenceTextForCharacter(
                    (freshCharObj as VoiceCastMember | null) || charName,
                    activeStory
                ) || RAIN_SENTENCE;

            const effAudioSettings = audioDramaSettingsRef.current;
            const backend: string = effAudioSettings.backend || 'hybrid';

            if (backend === 'system') {
                setIsAuditioningVoice(true);
                setAuditioningTarget(charName);
                showToastRef.current(`Auditioning ${charName} via System Voice...`, 'info');
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    try {
                        window.speechSynthesis.cancel();
                    } catch {
                        // Ignore cancel failures
                    }
                    const u = new SpeechSynthesisUtterance(goldStandardRefText);
                    try {
                        const voices = window.speechSynthesis.getVoices();
                        if (voices && voices.length > 0) {
                            const pref =
                                voices.find(
                                    (v) =>
                                        (v.lang.startsWith('en') || v.lang.startsWith('en-US')) &&
                                        (v.name.includes('Natural') ||
                                            v.name.includes('Siri') ||
                                            v.name.includes('Enhanced') ||
                                            v.name.includes('Google'))
                                ) ||
                                voices.find((v) => v.lang.startsWith('en')) ||
                                voices[0];
                            if (pref) u.voice = pref;
                        }
                    } catch {
                        // Ignore voice enumeration errors
                    }
                    u.onend = () => {
                        if (auditionSessionIdRef.current !== myAuditionSession) return;
                        setIsAuditioningVoice(false);
                        setAuditioningTarget(null);
                    };
                    u.onerror = () => {
                        if (auditionSessionIdRef.current !== myAuditionSession) return;
                        setIsAuditioningVoice(false);
                        setAuditioningTarget(null);
                    };
                    window.speechSynthesis.speak(u);
                    return;
                }
                setIsAuditioningVoice(false);
                setAuditioningTarget(null);
                return;
            }

            if (backend === 'kokoro' || backend === 'browser') {
                getOrCreateTtsWorkerRef.current();
                if (
                    ttsStatusRef.current !== 'ready' &&
                    ttsStatusRef.current !== 'playing' &&
                    ttsStatusRef.current !== 'paused'
                ) {
                    void initTtsEngineRef.current();
                }
            }

            setIsAuditioningVoice(true);
            setAuditioningTarget(charName);
            showToastRef.current(
                forceRecalibrate
                    ? `Recalibrating Master Voice for ${charName} via ${backend.toUpperCase()}...`
                    : `Auditioning ${charName} master voice via ${backend.toUpperCase()}...`,
                'info'
            );

            let auditionUrl: string | null = null;
            let wasFreshCalibration = false;
            let calibratedSigHash = '';
            try {
                if (
                    backend === 'hybrid' ||
                    backend === 'drama3_lines' ||
                    backend === 'audiocpp' ||
                    backend === 'breeze'
                ) {
                    const effectiveSettings = migrateAudioDramaSettings(effAudioSettings);
                    let targetUrl = String(
                        effectiveSettings.studioBridgeUrl ||
                            effectiveSettings.audioCppUrl ||
                            DEFAULT_SERVICE_URLS.audioStudioBridge
                    ).trim();
                    if (!/^https?:\/\//i.test(targetUrl)) targetUrl = `http://${targetUrl}`;
                    targetUrl = targetUrl.replace(/\/+$/, '');

                    let masterRec: MasterVoiceRecordLike | null = forceRecalibrate
                        ? null
                        : await getCachedSpeakerMasterVoice(
                              (freshCharObj as VoiceCastMember | null) || charName,
                              activeStory,
                              effectiveSettings,
                              targetUrl
                          );
                    if (!masterRec) {
                        if (isAudioCppQueueBusy()) {
                            showToastRef.current(
                                `Studio GPU is busy rendering scene audio — ${charName} audition is queued next...`,
                                'info',
                                { durationMs: 6000 }
                            );
                        }
                        masterRec = await enqueueAudioCppTask(async () => {
                            if (auditionSessionIdRef.current !== myAuditionSession) return null;
                            const latestStory = storyRef.current || activeStory;
                            const latestCast: VoiceCastMember[] =
                                Array.isArray(latestStory?.cast) && latestStory.cast.length > 0
                                    ? latestStory.cast
                                    : Array.isArray(latestStory?.characters)
                                      ? latestStory.characters
                                      : [];
                            const latestChar =
                                (passedCharObj?.id
                                    ? latestCast.find((c) => c && c.id === passedCharObj.id)
                                    : null) ||
                                resolveCharacter(
                                    charName,
                                    latestCast as unknown as CastMember[]
                                ) ||
                                freshCharObj;
                            await activateAudioCppWave(targetUrl, 1, undefined, 30000);
                            return await ensureSpeakerMasterVoice(
                                (latestChar as VoiceCastMember | null) || charName,
                                latestStory,
                                { ...effectiveSettings, forceRecalibrate },
                                targetUrl,
                                null
                            );
                        });
                    }
                    if (auditionSessionIdRef.current !== myAuditionSession) return;

                    const masterVoice = masterRec as MasterVoiceRecord | null;
                    wasFreshCalibration = Boolean(masterVoice?._freshAudioBlob);
                    calibratedSigHash = masterVoice?.signatureHash || '';
                    if (wasFreshCalibration) {
                        void invalidateSpeakerVoiceCache(
                            charName,
                            storyRef.current || activeStory,
                            {
                                clearBridgeWav: false,
                                clearVoiceIdb: false
                            }
                        );
                    }

                    let masterBlob: Blob | null =
                        masterVoice?._freshAudioBlob && masterVoice._freshAudioBlob.size > 44
                            ? masterVoice._freshAudioBlob
                            : null;
                    if (!masterBlob && masterVoice?.uploadKey) {
                        const voiceRes = await fetchWithTimeout(
                            `${targetUrl}/voices/${encodeURIComponent(masterVoice.uploadKey)}`,
                            { method: 'GET' },
                            15000
                        ).catch(() => null);
                        if (voiceRes && voiceRes.ok) {
                            const fetchedBlob = await voiceRes.blob();
                            if (fetchedBlob && fetchedBlob.size > 44) masterBlob = fetchedBlob;
                        }
                    }
                    if (masterBlob) {
                        auditionUrl = URL.createObjectURL(masterBlob);
                    }
                }

                if (!auditionUrl) {
                    const { apiKey, openRouterKey } = getLlmKeysRef.current();
                    auditionUrl = await synthesizeAudioDramaChunk({
                        chunk: {
                            speaker: charName,
                            speakerObj: (freshCharObj as VoiceCastMember | null) || undefined,
                            emotion: 'warm and expressive',
                            spokenText: goldStandardRefText
                        },
                        backend,
                        story: activeStory,
                        settings: effAudioSettings,
                        mainApiKey: apiKey,
                        mainOpenRouterKey: openRouterKey,
                        kokoroWorkerRef: ttsWorkerRef
                    });
                }

                if (auditionSessionIdRef.current !== myAuditionSession) {
                    if (auditionUrl) {
                        try {
                            URL.revokeObjectURL(auditionUrl);
                        } catch {
                            // Ignore revoke failure
                        }
                    }
                    return;
                }

                const aud = new Audio(auditionUrl);
                auditionAudioRef.current = aud;
                auditionBlobUrlRef.current = auditionUrl;
                aud.onended = () => {
                    if (auditionSessionIdRef.current !== myAuditionSession) return;
                    if (auditionBlobUrlRef.current) {
                        try {
                            URL.revokeObjectURL(auditionBlobUrlRef.current);
                        } catch {
                            // Ignore revoke error
                        }
                        auditionBlobUrlRef.current = null;
                    }
                    auditionAudioRef.current = null;
                    setIsAuditioningVoice(false);
                    setAuditioningTarget(null);
                };
                aud.onerror = () => {
                    if (auditionSessionIdRef.current !== myAuditionSession) return;
                    if (auditionBlobUrlRef.current) {
                        try {
                            URL.revokeObjectURL(auditionBlobUrlRef.current);
                        } catch {
                            // Ignore revoke error
                        }
                        auditionBlobUrlRef.current = null;
                    }
                    auditionAudioRef.current = null;
                    setIsAuditioningVoice(false);
                    setAuditioningTarget(null);
                    showToastRef.current('Audio playback failed for test audition', 'warning');
                };
                await aud.play();
                if (auditionSessionIdRef.current === myAuditionSession) {
                    const sigNote = calibratedSigHash ? ` (Sig: ${calibratedSigHash})` : '';
                    showToastRef.current(
                        wasFreshCalibration
                            ? `Calibrated & saved Master Voice for ${charName}${sigNote}`
                            : `Playing saved Master Voice for ${charName}${sigNote}`,
                        'success'
                    );
                }
            } catch (err) {
                if (auditionUrl) {
                    try {
                        URL.revokeObjectURL(auditionUrl);
                    } catch {
                        // Ignore revoke failure
                    }
                }
                if (auditionSessionIdRef.current === myAuditionSession) {
                    auditionAudioRef.current = null;
                    auditionBlobUrlRef.current = null;
                    setIsAuditioningVoice(false);
                    setAuditioningTarget(null);
                    const message = err instanceof Error ? err.message : String(err);
                    showToastRef.current(`Audition failed: ${message}`, 'error');
                }
            }
        },
        [
            story,
            storyRef,
            ttsWorkerRef,
            ttsStatusRef,
            isTtsBusyOrPlayingRef,
            getOrCreateTtsWorkerRef,
            initTtsEngineRef,
            stopAllAudioPlayback,
            invalidateSpeakerVoiceCache
        ]
    );

    return { testAuditionCharacterVoice };
}
