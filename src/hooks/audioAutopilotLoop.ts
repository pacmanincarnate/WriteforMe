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
import { TTS_PIPELINE_TIERS, type AudioDramaSettings } from '@/config';
import { computeSceneProseHash, sceneAudioText } from '@/domain/audio';
import { removeSilentSequenceAudio, storedAudioHasVoice, type ExportedSceneAudioResult } from '@/services/audio';
import { audioStore } from '@/services/storage';
import { buildInitialAutopilotProgress, createPendingFinalizeFlusher, createSceneProgressHandler } from './audioAutopilotLoopSupport';
import type { PendingFinalizeJob, PendingFinalizeJobHolder } from './audioAutopilotLoopSupport';
import { getWindowGlobals } from './audioProductionTypes';
import type { AudioAutopilotProgressState, UseAudioProductionParams, UseAudioProductionResult } from './audioProductionTypes';
import type { AudioStoryRecord } from './useVoiceManagement';

export interface UseAudioAutopilotLoopParams {
    generateAndStoreSceneAudio: UseAudioProductionResult['generateAndStoreSceneAudio'];
    isStoredSceneAudioFresh: UseAudioProductionResult['isStoredSceneAudioFresh'];
    setIsAudioAutopilotRunning: Dispatch<SetStateAction<boolean>>;
    setLoading: Dispatch<SetStateAction<boolean>>;
    setLoadingStep: Dispatch<SetStateAction<string>>;
    setAudioAutopilotProgress: Dispatch<SetStateAction<AudioAutopilotProgressState | null>>;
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
}: UseAudioAutopilotLoopParams) {
    const generateAndStoreSceneAudioRef = useRef(generateAndStoreSceneAudio);
    generateAndStoreSceneAudioRef.current = generateAndStoreSceneAudio;
    const isStoredSceneAudioFreshRef = useRef(isStoredSceneAudioFresh);
    isStoredSceneAudioFreshRef.current = isStoredSceneAudioFresh;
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
            showToastRef.current(
                'Audio Drama Autopilot started. Synthesizing scenes scene-by-scene...',
                'info'
            );
            setLoadingRef.current(true);
            const tiers = Array.isArray(TTS_PIPELINE_TIERS) ? TTS_PIPELINE_TIERS : [];
            const currentAudioCfg = audioDramaSettingsRef.current;
            const resolvedTier = tiers.find((t) => t.id === currentAudioCfg?.backend) ||
                tiers[Number(currentAudioCfg?.pipelineTier)] || {
                    shortLabel: 'Hybrid Breeze 2 & Drama-3'
                };
            const backendLabel = resolvedTier.shortLabel || 'Hybrid Breeze 2 & Drama-3';
            let loopWasCompleted = false;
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
                let totalEligibleScenes = 0;

                for (let sIdx = 0; sIdx < seqCount; sIdx++) {
                    const rawScenes =
                        (initialStory?.scenes &&
                            (initialStory.scenes[sIdx] || initialStory.scenes[String(sIdx)])) ||
                        [];
                    const sceneList = Array.isArray(rawScenes) ? rawScenes : [];
                    for (let scIdx = 0; scIdx < sceneList.length; scIdx++) {
                        const proseText = sceneAudioText(initialStory, sIdx, scIdx);
                        if (proseText && proseText.trim()) {
                            totalEligibleScenes++;
                        }
                    }
                }

                if (totalEligibleScenes === 0) {
                    showToastRef.current(
                        'No drafted scenes found in story to generate audio for.',
                        'warning'
                    );
                    setIsAudioAutopilotRunning(false);
                    isAudioAutopilotRunningRef.current = false;
                    setLoadingRef.current(false);
                    return;
                }

                setAudioAutopilotProgressRef.current(
                    buildInitialAutopilotProgress(totalEligibleScenes, backendLabel)
                );

                const finalizeJobHolder: PendingFinalizeJobHolder = { job: null };
                const flushPendingFinalize = createPendingFinalizeFlusher({
                    holder: finalizeJobHolder,
                    setAudioAutopilotProgressRef,
                    showToastRef,
                    win,
                    getFreshStory,
                    onSceneProcessed: () => processedScenes++,
                    onSceneFailed: () => failedScenes++,
                    getProcessedScenes: () => processedScenes,
                    getFailedScenes: () => failedScenes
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
                    const seqMetaObj = (seqStory?.sequences?.[sIdx] || {}) as {
                        number?: number | string;
                        title?: string;
                    };
                    const seqNumDisplay = seqMetaObj?.number || sIdx + 1;
                    const seqTitleDisplay = seqMetaObj?.title || `Sequence ${sIdx + 1}`;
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
                        const apFreshness = isStoredSceneAudioFreshRef.current(
                            existingMeta,
                            proseText,
                            postCheckStory,
                            audioDramaSettingsRef.current
                        );
                        if (
                            existingMeta &&
                            existingMeta.textHash === currentProseHash &&
                            apFreshness.fresh &&
                            (await storedAudioHasVoice(existingMeta.blob).catch(() => true))
                        ) {
                            skippedScenes++;
                            setAudioAutopilotProgressRef.current((prev) =>
                                prev ? { ...prev, alreadyCachedScenes: skippedScenes } : prev
                            );
                            continue;
                        }

                        const sceneMetaObj = ((postCheckStory?.scenes?.[sIdx] ||
                            postCheckStory?.scenes?.[String(sIdx)] ||
                            sceneList)[scIdx] || {}) as { title?: string };
                        const curSceneTitle = sceneMetaObj?.title || `Scene ${scIdx + 1}`;
                        const curSceneLabel = `Scene ${seqNumDisplay}.${scIdx + 1}`;
                        const curOrder =
                            processedScenes +
                            skippedScenes +
                            failedScenes +
                            (finalizeJobHolder.job ? 1 : 0) +
                            1;

                        setAudioAutopilotProgressRef.current((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      currentSceneOrder: curOrder,
                                      currentSeqIdx: sIdx,
                                      currentSceneIdx: scIdx,
                                      currentSeqTitle: seqTitleDisplay,
                                      currentSceneTitle: curSceneTitle,
                                      currentSceneLabel: curSceneLabel,
                                      activeStageId: 'parsing',
                                      stageLabel: 'Script Parsing & Dialogue Cues',
                                      stageMessage: 'Preparing scene script...',
                                      stagePct: 5,
                                      chunkCurrent: null,
                                      chunkTotal: null,
                                      activeSpeaker: null
                                  }
                                : prev
                        );

                        setLoadingStepRef.current(
                            `Audio Autopilot: Generating Scene ${sIdx + 1}.${scIdx + 1} (${curOrder}/${totalEligibleScenes})...`
                        );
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
                                sceneLabel: curSceneLabel,
                                shortLabel: `${seqNumDisplay}.${scIdx + 1}`,
                                seqTitle: seqTitleDisplay,
                                sceneTitle: curSceneTitle,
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
                            failedScenes++;
                            setAudioAutopilotProgressRef.current((prev) =>
                                prev
                                    ? {
                                          ...prev,
                                          failedScenes,
                                          errorSceneIds: prev.errorSceneIds.includes(sId)
                                              ? prev.errorSceneIds
                                              : [...prev.errorSceneIds, sId],
                                          recentErrors: [
                                              {
                                                  sceneLabel: curSceneLabel,
                                                  message: errMessage,
                                                  timestamp: new Date().toLocaleTimeString()
                                              },
                                              ...(prev.recentErrors || [])
                                          ].slice(0, 6)
                                      }
                                    : prev
                            );
                            console.error(
                                `[Audio Autopilot] Error in Scene ${sIdx + 1}.${scIdx + 1}:`,
                                sceneErr
                            );
                            if (typeof win.logAudioDramaPipelineStageError === 'function') {
                                win.logAudioDramaPipelineStageError(
                                    'audio_autopilot_scene',
                                    `Audio Autopilot failed on Scene ${sIdx + 1}.${scIdx + 1}`,
                                    sceneErr,
                                    {
                                        storyId: getFreshStory()?.id,
                                        seqIdx: sIdx,
                                        sceneIdx: scIdx
                                    }
                                );
                            }
                            showToastRef.current(
                                `Audio Autopilot: Scene ${sIdx + 1}.${scIdx + 1} error: ${errMessage}`,
                                'warning'
                            );
                        }
                    }
                }

                await flushPendingFinalize(true);

                if (
                    !cancelled &&
                    isAudioAutopilotRunningRef.current &&
                    !abortController.signal.aborted
                ) {
                    loopWasCompleted = true;
                    if (failedScenes > 0) {
                        showToastRef.current(
                            `Audio Drama Autopilot finished with ${failedScenes} error(s): ${processedScenes} saved, ${skippedScenes} previously cached.`,
                            'warning'
                        );
                    } else {
                        showToastRef.current(
                            `🎉 Audio Drama Autopilot Complete! Generated ${processedScenes} scene MP3s (${skippedScenes} previously cached).`,
                            'success'
                        );
                    }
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
                    showToastRef.current(`Audio Autopilot halted: ${errMessage}`, 'error');
                }
            } finally {
                if (audioAutopilotAbortRef.current === abortController) {
                    audioAutopilotAbortRef.current = null;
                }
                setAudioAutopilotProgressRef.current((prev) =>
                    prev
                        ? {
                              ...prev,
                              status: loopWasCompleted ? 'complete' : 'paused',
                              activeSpeaker: null
                          }
                        : prev
                );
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
