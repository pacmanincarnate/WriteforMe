/**
 * @module hooks/useAudioProduction
 * Offline AudioStore synchronization orchestrator: composes the scene
 * generation, scene action, sequence export, story action, and autopilot
 * loop sub-hooks; keeps map/autopilot/exporting state, the hydration effect,
 * and status/summary callbacks inline. Re-exports the public type surface.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AudioDramaSettings } from '@/config';
import { audioStore, type SceneAudioMeta, type SequenceAudioMeta } from '@/services/storage';
import { useAudioAutopilotLoop } from './audioAutopilotLoop';
import { getWindowGlobals } from './audioProductionTypes';
import type { AudioStoryRecord } from './useVoiceManagement';
import type {
    SceneAudioStatusInfo,
    StoryAudioSummaryInfo,
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';
import { checkStoredSceneAudioFreshness, extractSceneProseText } from './sceneAudioFreshness';
import { useSceneAudioActions } from './sceneAudioActions';
import { useSceneAudioGeneration } from './sceneAudioGeneration';
import { useSequenceStoryAudioExport } from './sequenceStoryAudioExport';
import { useStoryAudioActions } from './storyAudioActions';

export type {
    AudioAutopilotErrorEntry,
    AudioAutopilotLastCompletedScene,
    AudioAutopilotProgressState,
    DeferredGenerateSceneAudioResult,
    GenerateAndStoreSceneAudioOptions,
    SceneAudioFreshnessResult,
    SceneAudioStatusInfo,
    StoryAudioSummaryInfo,
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';
export { checkStoredSceneAudioFreshness, extractSceneProseText } from './sceneAudioFreshness';

export function useAudioProduction(params: UseAudioProductionParams): UseAudioProductionResult {
    const {
        story,
        storyRef,
        setStory,
        selectedSequence,
        selectedScene,
        audioDramaSettings,
        audioDramaSettingsRef,
        getLlmKeys,
        showToast,
        requestConfirm,
        setLoading,
        setLoadingStep,
        continuousAutopilot,
        ttsWorkerRef,
        ttsQueueRef,
        stopTtsPlaybackRef,
        availableSceneAudioMapRef,
        audioAutopilotProgress,
        setAudioAutopilotProgress
    } = params;

    void audioAutopilotProgress;

    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;
    const getLlmKeysRef = useRef(getLlmKeys);
    getLlmKeysRef.current = getLlmKeys;
    const continuousAutopilotRef = useRef(continuousAutopilot);
    continuousAutopilotRef.current = continuousAutopilot;
    const warnNoMusic = useCallback((reason: string) => {
        showToastRef.current(`Exporting without background music. ${reason}`, 'warning');
    }, []);

    const storyId = story?.id ?? '';

    const [availableSceneAudioMap, setAvailableSceneAudioMap] = useState<
        Record<string, SceneAudioMeta>
    >({});
    availableSceneAudioMapRef.current = availableSceneAudioMap;
    const [availableSequenceAudioMap, setAvailableSequenceAudioMap] = useState<
        Record<string, SequenceAudioMeta>
    >({});

    const [isAudioAutopilotRunning, setIsAudioAutopilotRunning] = useState(false);
    const [isAudioAutopilotQueued, setIsAudioAutopilotQueued] = useState(false);
    const isAudioAutopilotRunningRef = useRef(false);
    const isAudioAutopilotQueuedRef = useRef(false);
    const audioAutopilotAbortRef = useRef<AbortController | null>(null);
    useEffect(() => {
        isAudioAutopilotRunningRef.current = isAudioAutopilotRunning;
    }, [isAudioAutopilotRunning]);
    useEffect(() => {
        isAudioAutopilotQueuedRef.current = isAudioAutopilotQueued;
    }, [isAudioAutopilotQueued]);

    const [isExportingSceneAudio, setIsExportingSceneAudio] = useState(false);
    const [isExportingSequenceAudio, setIsExportingSequenceAudio] = useState(false);
    const [isExportingStoryAudio, setIsExportingStoryAudio] = useState(false);
    const [isRegeneratingSceneAudio, setIsRegeneratingSceneAudio] = useState(false);

    const refreshAvailableSceneAudio = useCallback(
        async (targetStoryId?: string) => {
            const resolvedTargetId = targetStoryId || (storyRef.current || story)?.id;
            const activeAudioStore = getWindowGlobals().audioStore || audioStore;
            if (!resolvedTargetId || !activeAudioStore) return;
            try {
                const metaList = await activeAudioStore.listStoryAudioMeta(resolvedTargetId);
                const activeIdAfterMeta = (storyRef.current || story)?.id;
                if (activeIdAfterMeta && activeIdAfterMeta !== resolvedTargetId) return;
                const map: Record<string, SceneAudioMeta> = {};
                (metaList || []).forEach((m) => {
                    map[`${m.seqIdx}-${m.sceneIdx}`] = m;
                });
                availableSceneAudioMapRef.current = map;
                setAvailableSceneAudioMap(map);

                if (typeof activeAudioStore.listStorySequenceAudioMeta === 'function') {
                    const seqMetaList =
                        await activeAudioStore.listStorySequenceAudioMeta(resolvedTargetId);
                    const activeIdAfterSeq = (storyRef.current || story)?.id;
                    if (activeIdAfterSeq && activeIdAfterSeq !== resolvedTargetId) return;
                    const seqMap: Record<string, SequenceAudioMeta> = {};
                    (seqMetaList || []).forEach((m) => {
                        seqMap[String(m.seqIdx)] = m;
                    });
                    setAvailableSequenceAudioMap(seqMap);
                }
            } catch (err) {
                console.warn('[AudioStore] Failed to list story audio meta:', err);
            }
        },
        [story, storyRef, availableSceneAudioMapRef]
    );

    const refreshAvailableSceneAudioRef = useRef(refreshAvailableSceneAudio);
    refreshAvailableSceneAudioRef.current = refreshAvailableSceneAudio;

    useEffect(() => {
        if (storyId) {
            void refreshAvailableSceneAudioRef.current(storyId);
        } else {
            availableSceneAudioMapRef.current = {};
            setAvailableSceneAudioMap({});
            setAvailableSequenceAudioMap({});
        }
    }, [storyId, availableSceneAudioMapRef]);

    const getSceneProseText = useCallback(
        (storyObj: AudioStoryRecord | null | undefined, seqIdx: number, sceneIdx: number) =>
            extractSceneProseText(storyObj || storyRef.current || story, seqIdx, sceneIdx),
        [story, storyRef]
    );

    const isStoredSceneAudioFresh = useCallback(
        (
            metaOrRecord:
                | { textHash?: string; voiceSigHash?: string; updatedAt?: number }
                | null
                | undefined,
            proseText: string,
            storyObj: AudioStoryRecord | null = story || null,
            settingsObj: AudioDramaSettings = audioDramaSettings
        ) => checkStoredSceneAudioFreshness(metaOrRecord, proseText, storyObj, settingsObj),
        [story, audioDramaSettings]
    );

    const getSceneAudioStatus = useCallback(
        (seqIdx: number, sceneIdx: number): SceneAudioStatusInfo => {
            const sId = `${seqIdx}-${sceneIdx}`;
            const meta = availableSceneAudioMap?.[sId];
            if (!meta) return { status: 'none', meta: null };
            const proseText = getSceneProseText(story, seqIdx, sceneIdx);
            const check = isStoredSceneAudioFresh(meta, proseText, story, audioDramaSettings);
            if (!check.fresh) {
                return { status: 'stale', meta, reason: check.reason };
            }
            return { status: 'ready', meta };
        },
        [
            availableSceneAudioMap,
            story,
            getSceneProseText,
            audioDramaSettings,
            isStoredSceneAudioFresh
        ]
    );

    const storyAudioSummary = useMemo((): StoryAudioSummaryInfo => {
        let readyCount = 0;
        let staleCount = 0;
        let totalDrafted = 0;
        let totalScenes = 0;
        const seqs = Array.isArray(story?.sequences) ? story.sequences : [];
        seqs.forEach((_, qIdx) => {
            const scList = story?.scenes?.[`${qIdx}`] || story?.scenes?.[qIdx] || [];
            (Array.isArray(scList) ? scList : []).forEach((__, sIdx) => {
                totalScenes++;
                const sId = `${qIdx}-${sIdx}`;
                const proseText = getSceneProseText(story, qIdx, sIdx);
                if (proseText) {
                    totalDrafted++;
                    const st = getSceneAudioStatus(qIdx, sIdx);
                    if (st.status === 'ready') readyCount++;
                    else if (st.status === 'stale') staleCount++;
                } else if (availableSceneAudioMap?.[sId]) {
                    readyCount++;
                }
            });
        });
        return { readyCount, staleCount, totalDrafted, totalScenes };
    }, [story, availableSceneAudioMap, getSceneProseText, getSceneAudioStatus]);

    const { generateAndStoreSceneAudio } = useSceneAudioGeneration({
        story,
        storyRef,
        setStory,
        selectedSequence,
        selectedScene,
        audioDramaSettings,
        audioDramaSettingsRef,
        ttsWorkerRef,
        ttsQueueRef,
        getLlmKeysRef,
        refreshAvailableSceneAudioRef
    });

    const { handleDownloadSceneAudio, handleRegenerateSceneAudio } = useSceneAudioActions({
        selectedSequence,
        selectedScene,
        isExportingSceneAudio,
        isRegeneratingSceneAudio,
        story,
        storyRef,
        audioDramaSettings,
        audioDramaSettingsRef,
        isStoredSceneAudioFresh,
        generateAndStoreSceneAudio,
        warnNoMusic,
        showToastRef,
        setIsExportingSceneAudio,
        setIsRegeneratingSceneAudio
    });

    const { handleDownloadSequenceAudio } = useSequenceStoryAudioExport({
        selectedSequence,
        isExportingSequenceAudio,
        isExportingSceneAudio,
        isExportingStoryAudio,
        story,
        storyRef,
        requestConfirm,
        getSceneProseText,
        generateAndStoreSceneAudio,
        showToastRef,
        warnNoMusic,
        setIsExportingSequenceAudio,
        audioDramaSettingsRef,
        refreshAvailableSceneAudioRef
    });

    const {
        handleDownloadStoryAudio,
        clearStoryTtsArtifacts,
        handleToggleAudioAutopilot
    } = useStoryAudioActions({
        isExportingStoryAudio,
        isExportingSequenceAudio,
        isExportingSceneAudio,
        isAudioAutopilotRunning,
        setIsAudioAutopilotRunning,
        isAudioAutopilotRunningRef,
        setIsAudioAutopilotQueued,
        isAudioAutopilotQueuedRef,
        audioAutopilotAbortRef,
        continuousAutopilotRef,
        story,
        storyRef,
        requestConfirm,
        showToastRef,
        warnNoMusic,
        setIsExportingStoryAudio,
        audioDramaSettingsRef,
        stopTtsPlaybackRef,
        setAudioAutopilotProgress,
        availableSceneAudioMapRef,
        setAvailableSceneAudioMap,
        setAvailableSequenceAudioMap
    });

    useAudioAutopilotLoop({
        generateAndStoreSceneAudio,
        isStoredSceneAudioFresh,
        setIsAudioAutopilotRunning,
        setLoading,
        setLoadingStep,
        setAudioAutopilotProgress,
        isAudioAutopilotRunning,
        isAudioAutopilotRunningRef,
        audioAutopilotAbortRef,
        showToastRef,
        storyRef,
        audioDramaSettingsRef
    });

    return {
        availableSceneAudioMap,
        setAvailableSceneAudioMap,
        availableSceneAudioMapRef,
        availableSequenceAudioMap,
        setAvailableSequenceAudioMap,
        refreshAvailableSceneAudio,
        getSceneProseText,
        isStoredSceneAudioFresh,
        getSceneAudioStatus,
        storyAudioSummary,
        isExportingSceneAudio,
        isExportingSequenceAudio,
        isExportingStoryAudio,
        isRegeneratingSceneAudio,
        isAudioAutopilotRunning,
        setIsAudioAutopilotRunning,
        isAudioAutopilotRunningRef,
        isAudioAutopilotQueued,
        setIsAudioAutopilotQueued,
        isAudioAutopilotQueuedRef,
        generateAndStoreSceneAudio,
        handleDownloadSceneAudio,
        handleRegenerateSceneAudio,
        handleDownloadSequenceAudio,
        handleDownloadStoryAudio,
        clearStoryTtsArtifacts,
        handleToggleAudioAutopilot
    };
}
