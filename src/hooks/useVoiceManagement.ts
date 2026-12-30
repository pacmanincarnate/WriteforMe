/**
 * @module hooks/useVoiceManagement
 * Audio Drama Studio settings persistence orchestrator: composes the audition
 * state, cache invalidation, audition player, and voice profile editor
 * sub-hooks; keeps settings state, refs, and the reset-all-caches handler
 * inline. Pure resolution helpers live in speakerAliasResolver.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    STORAGE_KEYS,
    TTS_PIPELINE_TIERS,
    migrateAudioDramaSettings,
    type AudioDramaSettings
} from '@/config';
import type { VoiceCastMember } from '@/domain/audio';
import { audioStore, studioCacheStore, storyStore } from '@/services/storage';
import { problemInWords, safeLocalStorageSet } from '@/utils';
import { collectSpeakerAliases, getWindowStores } from './speakerAliasResolver';
import { useVoiceAuditionState } from './voiceAuditionState';
import { deleteStudioVoices, useVoiceCacheInvalidation } from './voiceCacheInvalidation';
import { createResolveLiveTtsTier } from './ttsTierResolution';
import { useVoiceProfileEditors } from './voiceProfileEditors';
import { useVoiceTestAudition } from './voiceAuditionPlayer';
import type {
    AudioStoryRecord,
    TtsProbeCacheEntry,
    UseVoiceManagementParams,
    UseVoiceManagementResult
} from './voiceManagementTypes';

export type {
    AudioStoryRecord,
    CollectSpeakerAliasesResult,
    RequestConfirmDialogOptions,
    SharedTtsQueueItem,
    ToastOptionsLike,
    TtsProbeCacheEntry,
    UseVoiceManagementParams,
    UseVoiceManagementResult
} from './voiceManagementTypes';
export { collectSpeakerAliases, findCastIndexForChar } from './speakerAliasResolver';

/** Manages Audio Drama settings, cast voice profiles, seeds, anchors, and cache invalidation. */
export function useVoiceManagement(
    params: UseVoiceManagementParams
): UseVoiceManagementResult {
    const {
        story,
        storyRef,
        setStory,
        getLlmKeys,
        showToast,
        requestConfirm,
        openEditModal,
        ttsQueueRef,
        setTtsQueueAndRefRef,
        ttsWorkerRef,
        ttsStatusRef,
        isTtsBusyOrPlayingRef,
        stopTtsPlaybackRef,
        getOrCreateTtsWorkerRef,
        initTtsEngineRef,
        availableSceneAudioMapRef,
        setAvailableSceneAudioMapRef,
        setAvailableSequenceAudioMapRef,
        refreshAvailableSceneAudioRef
    } = params;

    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;
    const getLlmKeysRef = useRef(getLlmKeys);
    getLlmKeysRef.current = getLlmKeys;

    const [audioDramaSettings, setAudioDramaSettings] = useState<AudioDramaSettings>(() => {
        try {
            const saved = localStorage.getItem(STORAGE_KEYS.audioDramaSettings);
            if (saved) {
                return migrateAudioDramaSettings(JSON.parse(saved) as Record<string, unknown>);
            }
            return DEFAULT_AUDIO_DRAMA_SETTINGS;
        } catch {
            return DEFAULT_AUDIO_DRAMA_SETTINGS;
        }
    });

    useEffect(() => {
        safeLocalStorageSet(
            STORAGE_KEYS.audioDramaSettings,
            JSON.stringify(audioDramaSettings)
        );
    }, [audioDramaSettings]);

    const audioDramaSettingsRef = useRef<AudioDramaSettings>(audioDramaSettings);
    audioDramaSettingsRef.current = audioDramaSettings;

    const sessionTtsTierCapRef = useRef<number | null>(null);
    const ttsProbeCacheRef = useRef<TtsProbeCacheEntry | null>(null);

    const updateAudioDramaSetting = useCallback(
        <K extends keyof AudioDramaSettings>(key: K, val: AudioDramaSettings[K]) => {
            if (
                key === 'pipelineTier' ||
                key === 'backend' ||
                key === 'studioBridgeUrl' ||
                key === 'endpoint'
            ) {
                sessionTtsTierCapRef.current = null;
                ttsProbeCacheRef.current = null;
            }
            setAudioDramaSettings((prev) => {
                const next: AudioDramaSettings = { ...prev, [key]: val };
                if (key === 'pipelineTier') {
                    const tierIdx = Number(val);
                    const tierObj = TTS_PIPELINE_TIERS[tierIdx] || null;
                    if (tierObj) next.backend = tierObj.id;
                } else if (key === 'backend') {
                    next.pipelineTier =
                        val === 'system'
                            ? 0
                            : val === 'kokoro' || val === 'browser'
                              ? 1
                              : val === 'breeze'
                                ? 2
                                : val === 'drama3_lines' || val === 'drama3'
                                  ? 3
                                  : 4;
                }
                audioDramaSettingsRef.current = next;
                return next;
            });
        },
        []
    );

    const {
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
        stopAllAudioPlayback
    } = useVoiceAuditionState({ stopTtsPlaybackRef });

    const { commitVoiceEditUpdate } = useVoiceCacheInvalidation({
        story,
        storyRef,
        setStory,
        showToastRef,
        ttsQueueRef,
        setTtsQueueAndRefRef,
        availableSceneAudioMapRef,
        refreshAvailableSceneAudioRef,
        audioDramaSettingsRef,
        voiceInvalidationPromiseRef
    });

    const resolveVoices = useMemo(
        () => createResolveLiveTtsTier({ audioDramaSettingsRef, sessionTtsTierCapRef, ttsProbeCacheRef }),
        []
    );
    const { testAuditionCharacterVoice } = useVoiceTestAudition({
        story,
        storyRef,
        ttsWorkerRef,
        ttsStatusRef,
        isTtsBusyOrPlayingRef,
        getOrCreateTtsWorkerRef,
        initTtsEngineRef,
        isAuditioningVoiceRef,
        auditionSessionIdRef,
        stopMakingVoiceRef,
        voiceInvalidationPromiseRef,
        auditionAudioRef,
        auditionBlobUrlRef,
        setIsAuditioningVoice,
        setAuditioningTarget,
        showToastRef,
        getLlmKeysRef,
        audioDramaSettingsRef,
        resolveVoices,
        stopAllAudioPlayback
    });

    const {
        handleSetVoiceSeed,
        handleEditNarratorVoiceProfile,
        handleEditNarratorSeed,
        handleEditCharacterVoiceProfile,
        handleEditCharacterSeed,
        handleEditNarratorReferenceText,
        handleResetNarratorReferenceText,
        handleEditCharacterReferenceText,
        handleResetCharacterReferenceText
    } = useVoiceProfileEditors({ story, storyRef, openEditModal, showToastRef, commitVoiceEditUpdate });

    const handleResetAllVoiceAndAudioCaches = useCallback(() => {
        const activeStory = storyRef.current || story;
        const rawStoryId = String(activeStory?.id || activeStory?.title || 'story');
        const cleanStoryId = rawStoryId.replace(/[^a-zA-Z0-9_-]/g, '_');
        void requestConfirm({
            title: 'Delete all voices and audio of this story?',
            message:
                'Every recorded scene goes, and so do the voices made for the cast. New voices are made with the next recording, and they can sound different.',
            confirmLabel: 'Delete voices and audio',
            danger: true,
            onConfirm: async () => {
                stopAllAudioPlayback();
                try {
                    const cast = (activeStory?.cast || activeStory?.characters || []) as VoiceCastMember[];
                    const winStores = getWindowStores();
                    const activeStudioCache = winStores.studioCacheStore || studioCacheStore;
                    const activeAudioStore = winStores.audioStore || audioStore;
                    await Promise.all([
                        activeStudioCache?.clearVoicesForStory
                            ? activeStudioCache.clearVoicesForStory(cleanStoryId)
                            : Promise.resolve(),
                        rawStoryId !== cleanStoryId && activeStudioCache?.clearVoicesForStory
                            ? activeStudioCache.clearVoicesForStory(rawStoryId)
                            : Promise.resolve(),
                        activeStudioCache?.clearRendersForStory
                            ? activeStudioCache.clearRendersForStory(rawStoryId)
                            : Promise.resolve(),
                        rawStoryId !== cleanStoryId && activeStudioCache?.clearRendersForStory
                            ? activeStudioCache.clearRendersForStory(cleanStoryId)
                            : Promise.resolve(),
                        deleteStudioVoices(
                            audioDramaSettingsRef.current,
                            cleanStoryId,
                            ['Narrator', ...cast].flatMap(
                                (speaker) => collectSpeakerAliases(speaker, activeStory).aliases
                            )
                        ).catch(() => null),
                        rawStoryId && activeAudioStore?.deleteStoryAudio
                            ? activeAudioStore.deleteStoryAudio(rawStoryId).catch(() => {})
                            : Promise.resolve()
                    ]);
                    availableSceneAudioMapRef.current = {};
                    setAvailableSceneAudioMapRef.current({});
                    setAvailableSequenceAudioMapRef.current({});
                    const base = storyRef.current || story;
                    if (base && typeof base === 'object') {
                        const bumped: AudioStoryRecord = {
                            ...base,
                            audio_cast_updated_at: Date.now()
                        };
                        storyRef.current = bumped;
                        setStory(bumped);
                        if (bumped.id && typeof storyStore?.saveStory === 'function') {
                            storyStore.saveStory(bumped.id, bumped).catch(() => {});
                        }
                    }
                    showToastRef.current('The voices and the audio of this story are deleted', 'success');
                } catch (err) {
                    showToastRef.current(`Not all of the audio could be deleted: ${problemInWords(err)}`, 'error');
                }
            }
        });
    }, [
        story,
        storyRef,
        setStory,
        requestConfirm,
        stopAllAudioPlayback,
        availableSceneAudioMapRef,
        setAvailableSceneAudioMapRef,
        setAvailableSequenceAudioMapRef
    ]);

    return {
        audioDramaSettings,
        setAudioDramaSettings,
        audioDramaSettingsRef,
        sessionTtsTierCapRef,
        ttsProbeCacheRef,
        updateAudioDramaSetting,
        isAuditioningVoice,
        setIsAuditioningVoice,
        auditioningTarget,
        setAuditioningTarget,
        collectSpeakerAliases,
        commitVoiceEditUpdate,
        stopAuditionPlayback,
        stopAllAudioPlayback,
        testAuditionCharacterVoice,
        handleSetVoiceSeed,
        handleEditNarratorVoiceProfile,
        handleEditNarratorSeed,
        handleEditCharacterVoiceProfile,
        handleEditCharacterSeed,
        handleEditNarratorReferenceText,
        handleResetNarratorReferenceText,
        handleEditCharacterReferenceText,
        handleResetCharacterReferenceText,
        handleResetAllVoiceAndAudioCaches
    };
}
