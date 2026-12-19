/**
 * @module hooks/useAudioDomain
 * Phase 7 composer: the audio slice of the app shell.
 *
 * Owns the audio-drama voice management, the offline audio production state,
 * the live TTS playback engine, the late-bound tts bridge refs (with their
 * assignment blocks), the Live Progress Control Center synchronization
 * effects and the novel/audio progress memos.
 *
 * Reader outputs and shell-owned tts refs cross as params (acyclic);
 * selection, toast and confirm surface are re-read from the stores.
 */

import { useEffect, useMemo, useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { handOff, setStoryFor } from '@/compat/shellBoundary';
import type { SetStory } from '@/compat/shellBoundary';
import { computeAudioProductionEstimate, computeNovelProgressEstimate } from '@/domain/story';
import type { KokoroWorkerHandle } from '@/services/audio';
import type { SceneAudioMeta, SequenceAudioMeta } from '@/services/storage';
import { useUiStore } from '@/stores';
import type { Story } from '@/types';
import { useAudioProduction } from './useAudioProduction';
import type { UsePipelineDomainResult } from './usePipelineDomain';
import type { UseReaderDomainResult } from './useReaderDomain';
import type { UseShellDomainResult } from './useShellDomain';
import type { UseShellModalsResult } from './useShellModals';
import type { UseStoryDomainResult } from './useStoryDomain';
import { useTtsPlayback } from './useTtsPlayback';
import { useVoiceManagement } from './useVoiceManagement';
import type { SharedTtsQueueItem } from './voiceManagementTypes';
import type { TtsPlayingSceneLocation } from './ttsPlaybackTypes';

export interface UseAudioDomainParams {
    story: Story;
    storyRef: MutableRefObject<Story>;
    setStory: SetStory;
    getLlmKeys: UseStoryDomainResult['getLlmKeys'];
    setLoading: Dispatch<SetStateAction<boolean>>;
    setLoadingStep: Dispatch<SetStateAction<string>>;
    continuousAutopilot: boolean;
    loading: boolean;
    activeStoryId: string;
    openEditModalStable: UseShellModalsResult['openEditModal'];
    viewRef: MutableRefObject<string>;
    audioAutopilotProgress: UseShellDomainResult['audioAutopilotProgress'];
    setAudioAutopilotProgress: UseShellDomainResult['setAudioAutopilotProgress'];
    setActivePipelineWork: UseShellDomainResult['setActivePipelineWork'];
    setPipelineDisplayMode: UseShellDomainResult['setPipelineDisplayMode'];
    enableEditorialHarnessAutopilot: UsePipelineDomainResult['enableEditorialHarnessAutopilot'];
    isRunningEditorialHarness: UsePipelineDomainResult['isRunningEditorialHarness'];
    editorialHarnessProgress: UsePipelineDomainResult['editorialHarnessProgress'];
    ttsStatusRef: MutableRefObject<string>;
    ttsPlayingSceneRef: MutableRefObject<TtsPlayingSceneLocation | null>;
    setIsFollowingAudio: Dispatch<SetStateAction<boolean>>;
    isFollowingAudioRef: MutableRefObject<boolean>;
    readerSettings: UseReaderDomainResult['readerSettings'];
    readerSettingsRef: UseReaderDomainResult['readerSettingsRef'];
    updateReaderSetting: UseReaderDomainResult['updateReaderSetting'];
    flatStoryScenesRef: UseReaderDomainResult['flatStoryScenesRef'];
    visibleScrollSceneRef: UseReaderDomainResult['visibleScrollSceneRef'];
    jumpToReaderScene: UseReaderDomainResult['jumpToReaderScene'];
    enterReaderMode: UseReaderDomainResult['enterReaderMode'];
}

export function useAudioDomain(params: UseAudioDomainParams) {
    const selectedSequence = useUiStore(s => s.selectedSequence);
    const selectedScene = useUiStore(s => s.selectedScene);
    const showToast = useUiStore(s => s.showToast);
    const requestConfirm = useUiStore(s => s.requestConfirm);

    const ttsQueueRef = useRef([]);
    const ttsWorkerRef = useRef(null);
    const ttsAudioRef = useRef(null);
    const availableSceneAudioMapRef = useRef({});

    // Late-bound bridges so acyclic hooks can call into later-declared siblings
    const setTtsQueueAndRefRef = useRef<(valOrFn: SharedTtsQueueItem[] | ((prev: SharedTtsQueueItem[]) => SharedTtsQueueItem[])) => void>(() => {});
    const stopTtsPlaybackRef = useRef(() => {});
    const getOrCreateTtsWorkerRef = useRef<() => KokoroWorkerHandle | null>(() => null);
    const initTtsEngineRef = useRef(async () => false);
    const isTtsBusyOrPlayingRef = useRef(false);
    const setAvailableSceneAudioMapRef = useRef<Dispatch<SetStateAction<Record<string, SceneAudioMeta>>>>(() => {});
    const setAvailableSequenceAudioMapRef = useRef<Dispatch<SetStateAction<Record<string, SequenceAudioMeta>>>>(() => {});
    const refreshAvailableSceneAudioRef = useRef(async () => {});

    const voice = useVoiceManagement({
        story: params.story,
        storyRef: params.storyRef,
        setStory: setStoryFor(params.setStory),
        getLlmKeys: params.getLlmKeys,
        showToast,
        requestConfirm,
        openEditModal: params.openEditModalStable,
        ttsQueueRef,
        setTtsQueueAndRefRef,
        ttsWorkerRef,
        ttsStatusRef: params.ttsStatusRef,
        isTtsBusyOrPlayingRef,
        stopTtsPlaybackRef,
        getOrCreateTtsWorkerRef,
        initTtsEngineRef,
        availableSceneAudioMapRef,
        setAvailableSceneAudioMapRef,
        setAvailableSequenceAudioMapRef,
        refreshAvailableSceneAudioRef
    });

    const production = useAudioProduction({
        story: params.story,
        storyRef: params.storyRef,
        setStory: setStoryFor(params.setStory),
        selectedSequence,
        selectedScene,
        audioDramaSettings: voice.audioDramaSettings,
        audioDramaSettingsRef: voice.audioDramaSettingsRef,
        getLlmKeys: params.getLlmKeys,
        showToast,
        requestConfirm,
        setLoading: params.setLoading,
        setLoadingStep: params.setLoadingStep,
        continuousAutopilot: params.continuousAutopilot,
        ttsWorkerRef,
        ttsQueueRef,
        stopTtsPlaybackRef,
        availableSceneAudioMapRef,
        audioAutopilotProgress: params.audioAutopilotProgress,
        setAudioAutopilotProgress: params.setAudioAutopilotProgress
    });
    setAvailableSceneAudioMapRef.current = production.setAvailableSceneAudioMap;
    setAvailableSequenceAudioMapRef.current = production.setAvailableSequenceAudioMap;
    refreshAvailableSceneAudioRef.current = production.refreshAvailableSceneAudio;

    // Live Progress Control Center state synchronization & memoized estimates
    const prevAudioAutopilotRunningRef = useRef(false);
    const prevContinuousAutopilotRunningRef = useRef(false);
    useEffect(() => {
        if (!prevAudioAutopilotRunningRef.current && production.isAudioAutopilotRunning) {
            params.setPipelineDisplayMode('audio');
        }
        prevAudioAutopilotRunningRef.current = production.isAudioAutopilotRunning;
    }, [production.isAudioAutopilotRunning]);
    useEffect(() => {
        if (!prevContinuousAutopilotRunningRef.current && params.continuousAutopilot) {
            params.setPipelineDisplayMode(prev => prev === 'audio' ? 'stage' : prev);
        }
        prevContinuousAutopilotRunningRef.current = params.continuousAutopilot;
    }, [params.continuousAutopilot]);
    useEffect(() => {
        if (!params.loading && !params.continuousAutopilot && !production.isAudioAutopilotRunning) {
            params.setActivePipelineWork(null);
        }
    }, [params.loading, params.continuousAutopilot, production.isAudioAutopilotRunning]);
    useEffect(() => {
        params.setActivePipelineWork(null);
        params.setAudioAutopilotProgress(null);
    }, [params.activeStoryId]);

    const novelProgress = useMemo(() => computeNovelProgressEstimate(params.story, {
        enableEditorialHarness: params.enableEditorialHarnessAutopilot,
        isRunningEditorialHarness: params.isRunningEditorialHarness,
        editorialHarnessProgress: params.editorialHarnessProgress
    }), [params.story, params.enableEditorialHarnessAutopilot, params.isRunningEditorialHarness, params.editorialHarnessProgress]);

    const audioProgress = useMemo(() => computeAudioProductionEstimate(
        params.story,
        handOff(production.availableSceneAudioMap),
        production.getSceneAudioStatus,
        handOff(params.audioAutopilotProgress),
        voice.audioDramaSettings,
        production.isAudioAutopilotRunning
    ), [params.story, production.availableSceneAudioMap, production.getSceneAudioStatus, params.audioAutopilotProgress, voice.audioDramaSettings, production.isAudioAutopilotRunning]);

    const tts = useTtsPlayback({
        story: params.story,
        storyRef: params.storyRef,
        setStory: setStoryFor(params.setStory),
        selectedSequence,
        selectedScene,
        viewRef: params.viewRef,
        getLlmKeys: params.getLlmKeys,
        showToast,
        readerSettings: params.readerSettings,
        readerSettingsRef: params.readerSettingsRef,
        updateReaderSetting: params.updateReaderSetting,
        flatStoryScenesRef: params.flatStoryScenesRef,
        visibleScrollSceneRef: params.visibleScrollSceneRef,
        jumpToReaderScene: params.jumpToReaderScene,
        enterReaderMode: params.enterReaderMode,
        audioDramaSettings: voice.audioDramaSettings,
        audioDramaSettingsRef: voice.audioDramaSettingsRef,
        sessionTtsTierCapRef: voice.sessionTtsTierCapRef,
        ttsProbeCacheRef: voice.ttsProbeCacheRef,
        isAuditioningVoice: voice.isAuditioningVoice,
        stopAuditionPlayback: voice.stopAuditionPlayback,
        availableSceneAudioMapRef,
        getSceneProseText: production.getSceneProseText,
        isStoredSceneAudioFresh: production.isStoredSceneAudioFresh,
        ttsStatusRef: params.ttsStatusRef,
        ttsPlayingSceneRef: params.ttsPlayingSceneRef,
        setIsFollowingAudio: params.setIsFollowingAudio,
        isFollowingAudioRef: params.isFollowingAudioRef,
        ttsQueueRef,
        ttsWorkerRef,
        ttsAudioRef
    });
    setTtsQueueAndRefRef.current = tts.setTtsQueueAndRef;
    stopTtsPlaybackRef.current = tts.stopTtsPlayback;
    getOrCreateTtsWorkerRef.current = tts.getOrCreateTtsWorker;
    initTtsEngineRef.current = tts.initTtsEngine;
    isTtsBusyOrPlayingRef.current = tts.isTtsBusyOrPlaying || voice.isAuditioningVoice;

    return {
        ...voice,
        ...production,
        ...tts,
        ttsQueueRef,
        ttsWorkerRef,
        ttsAudioRef,
        availableSceneAudioMapRef,
        setTtsQueueAndRefRef,
        stopTtsPlaybackRef,
        getOrCreateTtsWorkerRef,
        initTtsEngineRef,
        isTtsBusyOrPlayingRef,
        setAvailableSceneAudioMapRef,
        setAvailableSequenceAudioMapRef,
        refreshAvailableSceneAudioRef,
        novelProgress,
        audioProgress
    };
}

export type UseAudioDomainResult = ReturnType<typeof useAudioDomain>;