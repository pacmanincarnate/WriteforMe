/**
 * @module hooks/useAudioProduction
 * Offline AudioStore synchronization orchestrator: composes the scene
 * generation, scene action, sequence export, story action, and autopilot
 * loop sub-hooks; keeps map/autopilot/exporting state, the hydration effect,
 * and status/summary callbacks inline. Re-exports the public type surface.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkSceneRecording, sceneAudioText } from '@/domain/audio';
import { audioStore, type SceneAudioMeta, type SequenceAudioMeta } from '@/services/storage';
import { countWords } from '@/utils';
import { useAudioAutopilotLoop } from './audioAutopilotLoop';
import { getWindowGlobals } from './audioProductionTypes';
import type { AudioStoryRecord } from './useVoiceManagement';
import type {
    SceneAudioStatusInfo,
    StoryAudioSummaryInfo,
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';
import { useKokoroCast } from './useKokoroCast';
import { useRecordingsFollowScenes } from './useRecordingsFollowScenes';
import { useSceneAudioActions } from './sceneAudioActions';
import { useSceneAudioGeneration } from './sceneAudioGeneration';
import { useSequenceStoryAudioExport } from './sequenceStoryAudioExport';
import { useStoryAudioActions } from './storyAudioActions';

export type {
    DeferredGenerateSceneAudioResult,
    GenerateAndStoreSceneAudioOptions,
    SceneAudioStatusInfo,
    StoryAudioSummaryInfo,
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';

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
        setAudioAutopilotProgress
    } = params;


    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;
    const getLlmKeysRef = useRef(getLlmKeys);
    getLlmKeysRef.current = getLlmKeys;
    const continuousAutopilotRef = useRef(continuousAutopilot);
    continuousAutopilotRef.current = continuousAutopilot;

    const storyId = story?.id ?? '';

    const [availableSceneAudioMap, setAvailableSceneAudioMap] = useState<
        Record<string, SceneAudioMeta>
    >({});
    availableSceneAudioMapRef.current = availableSceneAudioMap;
    const [availableSequenceAudioMap, setAvailableSequenceAudioMap] = useState<
        Record<string, SequenceAudioMeta>
    >({});

    const [listedStoryId, setListedStoryId] = useState('');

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
                setListedStoryId(resolvedTargetId);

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

    useKokoroCast({
        story,
        setStory,
        listedStoryId,
        hasRecordings: Object.keys(availableSceneAudioMap).length > 0
    });

    useRecordingsFollowScenes({
        story,
        recordings: availableSceneAudioMap,
        store: getWindowGlobals().audioStore || audioStore,
        isBusy: [
            ...[isAudioAutopilotRunning, isRegeneratingSceneAudio, isExportingSceneAudio],
            ...[isExportingSequenceAudio, isExportingStoryAudio]
        ].some(Boolean),
        onMoved: refreshAvailableSceneAudio
    });

    const getSceneProseText = useCallback(
        (storyObj: AudioStoryRecord | null | undefined, seqIdx: number, sceneIdx: number) =>
            sceneAudioText(storyObj || storyRef.current || story, seqIdx, sceneIdx),
        [story, storyRef]
    );

    const getSceneAudioStatus = useCallback(
        (seqIdx: number, sceneIdx: number): SceneAudioStatusInfo => {
            const sId = `${seqIdx}-${sceneIdx}`;
            const meta = availableSceneAudioMap?.[sId];
            if (!meta) return { status: 'none', meta: null };
            const proseText = getSceneProseText(story, seqIdx, sceneIdx);
            // Planned again and not written yet: the recording is of the scene that was here before.
            if (!proseText) return { status: 'none', meta: null };
            const check = checkSceneRecording(meta, proseText, story);
            if (!check.fresh) {
                return { status: 'stale', meta, reason: check.reason };
            }
            return { status: 'ready', meta };
        },
        [availableSceneAudioMap, story, getSceneProseText]
    );

    const storyAudioSummary = useMemo((): StoryAudioSummaryInfo => {
        let readyCount = 0;
        let staleCount = 0;
        let totalDrafted = 0;
        let totalScenes = 0;
        let scenesToRecord = 0;
        let wordsToRecord = 0;
        const seqs = Array.isArray(story?.sequences) ? story.sequences : [];
        seqs.forEach((_, qIdx) => {
            const scList = story?.scenes?.[`${qIdx}`] || story?.scenes?.[qIdx] || [];
            (Array.isArray(scList) ? scList : []).forEach((__, sIdx) => {
                totalScenes++;
                const proseText = getSceneProseText(story, qIdx, sIdx);
                if (proseText) {
                    totalDrafted++;
                    const st = getSceneAudioStatus(qIdx, sIdx);
                    if (st.status === 'ready') readyCount++;
                    else if (st.status === 'stale') staleCount++;
                    if (st.status !== 'ready') {
                        scenesToRecord++;
                        wordsToRecord += countWords(proseText);
                    }
                }
            });
        });
        return { readyCount, staleCount, totalDrafted, totalScenes, scenesToRecord, wordsToRecord };
    }, [story, getSceneProseText, getSceneAudioStatus]);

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
        audioDramaSettingsRef,
        generateAndStoreSceneAudio,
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
        storyAudioSummary,
        requestConfirm,
        showToastRef,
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
