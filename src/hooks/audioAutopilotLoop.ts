/**
 * @module hooks/audioAutopilotLoop
 * Sequential Audio Drama Autopilot production pipeline: the five loop refs
 * and the production-loop effect (eligibility scan, silent-sequence cleanup,
 * per-scene freshness check + deferred generation, completion reporting).
 * Inner closures live in audioAutopilotLoopSupport to keep this file under
 * the 450-line budget; hook deps are verbatim.
 */

import { useEffect, useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { othersReadNotice, readerName, tierOf, type AudioDramaSettings } from '@/config';
import {
    checkSceneRecording,
    computeSceneProseHash,
    recordingProblem,
    sceneAudioText
} from '@/domain/audio';
import type { AudioRun } from '@/domain/story';
import { removeSilentSequenceAudio, storedAudioHasVoice, type ExportedSceneAudioResult } from '@/services/audio';
import { audioStore } from '@/services/storage';
import {
    NEW_AUDIO_RUN,
    createPendingFinalizeFlusher,
    createSceneFailureReporter,
    createSceneProgressHandler
} from './audioAutopilotLoopSupport';
import type { PendingFinalizeJob, PendingFinalizeJobHolder } from './audioAutopilotLoopSupport';
import { getWindowGlobals } from './audioProductionTypes';
import type { UseAudioProductionParams, UseAudioProductionResult } from './audioProductionTypes';
import type { AudioStoryRecord } from './useVoiceManagement';

export interface UseAudioAutopilotLoopParams {
    generateAndStoreSceneAudio: UseAudioProductionResult['generateAndStoreSceneAudio'];
    setIsAudioAutopilotRunning: Dispatch<SetStateAction<boolean>>;
    setLoading: Dispatch<SetStateAction<boolean>>;
    setLoadingStep: Dispatch<SetStateAction<string>>;
    setAudioAutopilotProgress: Dispatch<SetStateAction<AudioRun | null>>;
    isAudioAutopilotRunning: boolean;
    isAudioAutopilotRunningRef: MutableRefObject<boolean>;
    audioAutopilotAbortRef: MutableRefObject<AbortController | null>;
    showToastRef: MutableRefObject<UseAudioProductionParams['showToast']>;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    audioDramaSettingsRef: MutableRefObject<AudioDramaSettings>;
}

/** Owns the autopilot loop refs + production-loop effect; deps verbatim. */
export function useAudioAutopilotLoop({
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
}: UseAudioAutopilotLoopParams) {
    const generateAndStoreSceneAudioRef = useRef(generateAndStoreSceneAudio);
    generateAndStoreSceneAudioRef.current = generateAndStoreSceneAudio;
    const setLoadingRef = useRef(setLoading);
    setLoadingRef.current = setLoading;
    const setLoadingStepRef = useRef(setLoadingStep);
    setLoadingStepRef.current = setLoadingStep;
    const setAudioAutopilotProgressRef = useRef(setAudioAutopilotProgress);
    setAudioAutopilotProgressRef.current = setAudioAutopilotProgress;

    useEffect(() => {
        let cancelled = false;
        if (!isAudioAutopilotRunning) {
            isAudioAutopilotRunningRef.current = false;
            return;
        }
        isAudioAutopilotRunningRef.current = true;
        const abortController = new AbortController();
        audioAutopilotAbortRef.current = abortController;

        const runAudioLoop = async () => {
            setLoadingRef.current(true);
            const win = getWindowGlobals();
            const activeAudioStore = win.audioStore || audioStore;

            try {
                const targetStoryId = storyRef.current?.id;
                const getFreshStory = (): AudioStoryRecord | null =>
                    storyRef.current?.id === targetStoryId ? storyRef.current : null;
                const initialStory = getFreshStory();
                const seqCount = (initialStory?.sequences || []).length;
                let processedScenes = 0;
                let skippedScenes = 0;
                let failedScenes = 0;
                const readByOthers: string[] = [];

                const hasText = Array.from({ length: seqCount }).some((_, sIdx) =>
                    (initialStory?.scenes?.[sIdx] || []).some((_scene: unknown, scIdx: number) =>
                        sceneAudioText(initialStory, sIdx, scIdx)?.trim()
                    )
                );
                if (!hasText) {
                    showToastRef.current('No scene has text to record yet', 'warning');
                    setIsAudioAutopilotRunning(false);
                    isAudioAutopilotRunningRef.current = false;
                    setLoadingRef.current(false);
                    return;
                }

                setAudioAutopilotProgressRef.current(NEW_AUDIO_RUN);

                const reportFailure = createSceneFailureReporter({
                    setAudioAutopilotProgressRef,
                    showToastRef,
                    win,
                    getFreshStory,
                    getBackend: () => audioDramaSettingsRef.current?.backend
                });
                const onSceneFailed = (seqIdx: number, sceneIdx: number, error: unknown) => {
                    failedScenes++;
                    reportFailure(seqIdx, sceneIdx, error);
                };
                const finalizeJobHolder: PendingFinalizeJobHolder = { job: null };
                const flushPendingFinalize = createPendingFinalizeFlusher({
                    holder: finalizeJobHolder,
                    setAudioAutopilotProgressRef,
                    onSceneProcessed: ({ readBy }) => {
                        processedScenes++;
                        if (!readBy) return;
                        readByOthers.push(readerName(tierOf(readBy)));
                        // Said with the first scene, while there is something to stop. The voice of the
                        // device can never be recorded, which the question before the run has said.
                        const chosen = audioDramaSettingsRef.current?.backend;
                        if (readByOthers.length > 1 || tierOf(chosen) === 0) return;
                        showToastRef.current(othersReadNotice(chosen, readBy), 'warning', { durationMs: 0 });
                    },
                    onSceneFailed
                });

                // Voiceless scenes are redone below; stitched sequences made from them go first.
                await removeSilentSequenceAudio(activeAudioStore, getFreshStory()?.id).catch(
                    (cleanupErr: unknown) => {
                        console.warn('[Audio Autopilot] Could not check sequence audio:', cleanupErr);
                    }
                );

                const liveSeqCount = (getFreshStory()?.sequences || []).length;
                for (let sIdx = 0; sIdx < liveSeqCount; sIdx++) {
                    if (
                        cancelled ||
                        !isAudioAutopilotRunningRef.current ||
                        abortController.signal.aborted
                    ) {
                        break;
                    }
                    const seqStory = getFreshStory();
                    const rawScenes =
                        (seqStory?.scenes &&
                            (seqStory.scenes[sIdx] || seqStory.scenes[String(sIdx)])) ||
                        [];
                    const sceneList = Array.isArray(rawScenes) ? rawScenes : [];

                    for (let scIdx = 0; scIdx < sceneList.length; scIdx++) {
                        if (
                            cancelled ||
                            !isAudioAutopilotRunningRef.current ||
                            abortController.signal.aborted
                        ) {
                            break;
                        }
                        const liveStory = getFreshStory();
                        const sId = `${sIdx}-${scIdx}`;
                        const proseText = sceneAudioText(liveStory, sIdx, scIdx);

                        if (!proseText || !proseText.trim()) continue;

                        const currentProseHash = computeSceneProseHash(proseText);
                        let existingMeta = null;
                        if (activeAudioStore && liveStory?.id) {
                            try {
                                existingMeta = await activeAudioStore.getSceneAudio(
                                    liveStory.id,
                                    sIdx,
                                    scIdx
                                );
                            } catch (metaErr) {
                                console.warn(
                                    `[Audio Autopilot] Could not read existing audio for Scene ${sIdx + 1}.${scIdx + 1}:`,
                                    metaErr
                                );
                            }
                        }

                        const postCheckStory = getFreshStory();
                        const apFreshness = checkSceneRecording(existingMeta, proseText, postCheckStory);
                        if (
                            existingMeta &&
                            existingMeta.textHash === currentProseHash &&
                            apFreshness.fresh &&
                            (await storedAudioHasVoice(existingMeta.blob).catch(() => true))
                        ) {
                            skippedScenes++;
                            continue;
                        }

                        setAudioAutopilotProgressRef.current((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      currentSeqIdx: sIdx,
                                      currentSceneIdx: scIdx,
                                      activeStageId: 'parsing',
                                      stagePct: 5,
                                      activeSpeaker: null
                                  }
                                : prev
                        );

                        setLoadingStepRef.current(`Scene ${sIdx + 1}.${scIdx + 1}`);
                        try {
                            const audioRes = await generateAndStoreSceneAudioRef.current(
                                sIdx,
                                scIdx,
                                {
                                    triggerDownload: false,
                                    forceRegenerate: true,
                                    forceRerender: true,
                                    forceRecalibrate: false,
                                    deferFinalize: true,
                                    signal: abortController.signal,
                                    onProgress: createSceneProgressHandler({
                                        isCancelled: () => cancelled,
                                        abortController,
                                        sIdx,
                                        scIdx,
                                        setAudioAutopilotProgressRef,
                                        setLoadingStepRef
                                    })
                                }
                            );
                            await flushPendingFinalize(false);
                            const finalizeJob: PendingFinalizeJob = {
                                seqIdx: sIdx,
                                sceneIdx: scIdx,
                                sId,
                                promise:
                                    'finalize' in audioRes &&
                                    typeof audioRes.finalize === 'function'
                                        ? audioRes.finalize()
                                        : Promise.resolve(audioRes as ExportedSceneAudioResult)
                            };
                            finalizeJobHolder.job = finalizeJob;
                            if (!('finalize' in audioRes)) {
                                await flushPendingFinalize(false);
                            }
                        } catch (sceneErr) {
                            const errName =
                                sceneErr && typeof sceneErr === 'object'
                                    ? (sceneErr as { name?: string }).name
                                    : undefined;
                            const errMessage =
                                sceneErr instanceof Error ? sceneErr.message : String(sceneErr);
                            if (
                                cancelled ||
                                abortController.signal.aborted ||
                                errName === 'AbortError' ||
                                errMessage === 'Aborted'
                            ) {
                                break;
                            }
                            onSceneFailed(sIdx, scIdx, sceneErr);
                        }
                    }
                }

                await flushPendingFinalize(true);

                if (
                    !cancelled &&
                    isAudioAutopilotRunningRef.current &&
                    !abortController.signal.aborted
                ) {
                    const isOther = readByOthers.length > 0 && tierOf(audioDramaSettingsRef.current?.backend) > 0;
                    const others = isOther
                        ? `. ${readByOthers[0]} read ${readByOthers.length} of them`
                        : '';
                    const recorded = processedScenes + skippedScenes;
                    const done =
                        failedScenes > 0
                            ? `Audio Autopilot ended: ${recorded} of ${recorded + failedScenes} scenes are recorded`
                            : 'Every written scene is recorded';
                    const isClean = failedScenes === 0 && !isOther;
                    if (isClean) showToastRef.current(done, 'success');
                    else showToastRef.current(`${done}${others}`, 'warning', { durationMs: 0 });
                }
            } catch (loopErr) {
                const errName =
                    loopErr && typeof loopErr === 'object'
                        ? (loopErr as { name?: string }).name
                        : undefined;
                const errMessage = loopErr instanceof Error ? loopErr.message : String(loopErr);
                if (
                    !(
                        cancelled ||
                        abortController.signal.aborted ||
                        errName === 'AbortError' ||
                        errMessage === 'Aborted'
                    )
                ) {
                    console.error('[Audio Autopilot] Loop error:', loopErr);
                    if (typeof win.logAudioDramaPipelineStageError === 'function') {
                        win.logAudioDramaPipelineStageError(
                            'audio_autopilot_loop',
                            'Audio Drama Autopilot halted',
                            loopErr
                        );
                    }
                    const problem = recordingProblem(loopErr, audioDramaSettingsRef.current?.backend);
                    showToastRef.current(`Audio Autopilot stopped: ${problem}`, 'error', { durationMs: 0 });
                }
            } finally {
                if (audioAutopilotAbortRef.current === abortController) {
                    audioAutopilotAbortRef.current = null;
                }
                setAudioAutopilotProgressRef.current((prev) => prev && { ...prev, activeSpeaker: null });
                setIsAudioAutopilotRunning(false);
                isAudioAutopilotRunningRef.current = false;
                setLoadingRef.current(false);
                setLoadingStepRef.current('');
            }
        };

        void runAudioLoop();

        return () => {
            cancelled = true;
            isAudioAutopilotRunningRef.current = false;
            try {
                abortController.abort();
            } catch {
                // Ignore abort failures
            }
            if (audioAutopilotAbortRef.current === abortController) {
                audioAutopilotAbortRef.current = null;
            }
        };
    }, [isAudioAutopilotRunning, storyRef, audioDramaSettingsRef]);
}
