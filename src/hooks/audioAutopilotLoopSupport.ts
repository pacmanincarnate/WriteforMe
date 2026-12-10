/**
 * @module hooks/audioAutopilotLoopSupport
 * Inner closures of the Audio Autopilot production loop: the initial progress
 * state, the pending-finalize flusher, and the per-scene progress handler.
 * Bodies are verbatim modulo mechanical substitutions: loop counters are
 * reached through callbacks/getters and the pending-finalize slot through a
 * shared holder object, so the loop effect keeps its exact behavior.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { formatAudioDuration, mapAudioStageToCanonical } from '@/domain/story';
import type { ExportedSceneAudioResult } from '@/services/audio';
import type {
    AudioAutopilotProgressState,
    AudioPipelineWindowGlobals
} from './audioProductionTypes';
import type { AudioStoryRecord, ToastOptionsLike } from './useVoiceManagement';

type ShowToastFn = (
    message: string,
    variant?: 'success' | 'error' | 'info' | 'warning',
    options?: ToastOptionsLike | null
) => void;

export function buildInitialAutopilotProgress(
    totalEligibleScenes: number,
    backendLabel: string
): AudioAutopilotProgressState {
    return {
        status: 'running',
        startedAt: Date.now(),
        totalEligibleScenes,
        alreadyCachedScenes: 0,
        generatedScenes: 0,
        failedScenes: 0,
        currentSceneOrder: 0,
        currentSeqIdx: null,
        currentSceneIdx: null,
        currentSeqTitle: null,
        currentSceneTitle: null,
        currentSceneLabel: null,
        activeStageId: 'parsing',
        stageLabel: 'Scanning Story Scenes',
        stageMessage: 'Checking cached offline audio...',
        stagePct: 0,
        chunkCurrent: null,
        chunkTotal: null,
        activeSpeaker: null,
        backendLabel,
        lastCompletedScene: null,
        recentErrors: [],
        errorSceneIds: []
    };
}

export interface PendingFinalizeJobHolder {
    job: PendingFinalizeJob | null;
}

export interface PendingFinalizeJob {
    seqIdx: number;
    sceneIdx: number;
    sId: string;
    sceneLabel: string;
    shortLabel: string;
    seqTitle: string;
    sceneTitle: string;
    promise: Promise<ExportedSceneAudioResult>;
}

export interface PendingFinalizeFlusherDeps {
    holder: PendingFinalizeJobHolder;
    setAudioAutopilotProgressRef: MutableRefObject<
        Dispatch<SetStateAction<AudioAutopilotProgressState | null>>
    >;
    showToastRef: MutableRefObject<ShowToastFn>;
    win: AudioPipelineWindowGlobals;
    getFreshStory: () => AudioStoryRecord | null;
    onSceneProcessed: () => void;
    onSceneFailed: () => void;
    getProcessedScenes: () => number;
    getFailedScenes: () => number;
}

export function createPendingFinalizeFlusher(deps: PendingFinalizeFlusherDeps) {
    const {
        holder,
        setAudioAutopilotProgressRef,
        showToastRef,
        win,
        getFreshStory,
        onSceneProcessed,
        onSceneFailed,
        getProcessedScenes,
        getFailedScenes
    } = deps;

    const flushPendingFinalize = async (markAsDone = false): Promise<void> => {
        if (!holder.job) return;
        const job = holder.job;
        holder.job = null;
        try {
            const audioRes = await job.promise;
            onSceneProcessed();
            const completedBlobSize =
                (audioRes?.mp3Blob || audioRes?.blob)?.size || 0;
            const completedCueCount =
                (Array.isArray(audioRes?.cueTimeline) &&
                    audioRes.cueTimeline.length) ||
                audioRes?.totalChunks ||
                0;
            setAudioAutopilotProgressRef.current((prev) =>
                prev
                    ? {
                          ...prev,
                          generatedScenes: getProcessedScenes(),
                          ...(markAsDone
                              ? {
                                    activeStageId: 'done',
                                    stageLabel: 'Scene Audio Mastered',
                                    stageMessage: `Saved ${job.sceneLabel} (${formatAudioDuration(audioRes?.durationSec || 0)})`,
                                    stagePct: 100,
                                    activeSpeaker: null
                                }
                              : {}),
                          lastCompletedScene: {
                              seqIdx: job.seqIdx,
                              sceneIdx: job.sceneIdx,
                              label: job.shortLabel,
                              seqTitle: job.seqTitle,
                              sceneTitle: job.sceneTitle,
                              durationSec: Number(audioRes?.durationSec) || 0,
                              sizeBytes: completedBlobSize,
                              cueCount: completedCueCount,
                              updatedAt: Date.now()
                          }
                      }
                    : prev
            );
        } catch (finErr) {
            const errName =
                finErr && typeof finErr === 'object'
                    ? (finErr as { name?: string }).name
                    : undefined;
            const errMessage =
                finErr instanceof Error ? finErr.message : String(finErr);
            if (errName === 'AbortError' || errMessage === 'Aborted') {
                return;
            }
            onSceneFailed();
            setAudioAutopilotProgressRef.current((prev) =>
                prev
                    ? {
                          ...prev,
                          failedScenes: getFailedScenes(),
                          errorSceneIds: prev.errorSceneIds.includes(job.sId)
                              ? prev.errorSceneIds
                              : [...prev.errorSceneIds, job.sId],
                          recentErrors: [
                              {
                                  sceneLabel: job.sceneLabel,
                                  message: errMessage,
                                  timestamp: new Date().toLocaleTimeString()
                              },
                              ...(prev.recentErrors || [])
                          ].slice(0, 6)
                      }
                    : prev
            );
            console.error(
                `[Audio Autopilot] Error finalizing Scene ${job.seqIdx + 1}.${job.sceneIdx + 1}:`,
                finErr
            );
            if (typeof win.logAudioDramaPipelineStageError === 'function') {
                win.logAudioDramaPipelineStageError(
                    'audio_autopilot_scene',
                    `Audio Autopilot failed on Scene ${job.seqIdx + 1}.${job.sceneIdx + 1}`,
                    finErr,
                    {
                        storyId: getFreshStory()?.id,
                        seqIdx: job.seqIdx,
                        sceneIdx: job.sceneIdx
                    }
                );
            }
            showToastRef.current(
                `Audio Autopilot: Scene ${job.seqIdx + 1}.${job.sceneIdx + 1} error: ${errMessage}`,
                'warning'
            );
        }
    };

    return flushPendingFinalize;
}

export interface SceneProgressHandlerDeps {
    isCancelled: () => boolean;
    abortController: AbortController;
    sIdx: number;
    scIdx: number;
    setAudioAutopilotProgressRef: MutableRefObject<
        Dispatch<SetStateAction<AudioAutopilotProgressState | null>>
    >;
    setLoadingStepRef: MutableRefObject<Dispatch<SetStateAction<string>>>;
}

export function createSceneProgressHandler(deps: SceneProgressHandlerDeps) {
    const {
        isCancelled,
        abortController,
        sIdx,
        scIdx,
        setAudioAutopilotProgressRef,
        setLoadingStepRef
    } = deps;

    return ({
        current,
        total,
        stage,
        speaker,
        message,
        chunkCurrent,
        chunkTotal
    }: Record<string, unknown>) => {
        if (isCancelled() || abortController.signal.aborted) return;
        const sceneLabel = `Audio Autopilot [Scene ${sIdx + 1}.${scIdx + 1}]`;
        const stageStr = String(stage || '');
        const msgStr = message ? String(message) : '';
        const speakerStr = speaker ? String(speaker) : '';
        const curNum =
            typeof current === 'number' ? current : 0;
        const totNum = typeof total === 'number' ? total : 0;
        const mappedStageId = mapAudioStageToCanonical(
            stageStr,
            msgStr
        );
        const stageTitles: Record<string, string> = {
            parsing: 'Script Parsing & Dialogue Cues',
            casting: 'Voice Casting & Master Anchors',
            synthesis: 'Multi-Voice Neural Synthesis',
            mastering: 'Studio Mastering & Broadcast Encoding',
            archiving: 'Offline Audio Library & Cue Sync',
            done: 'Scene Audio Mastered'
        };
        let computedStagePct = 50;
        if (mappedStageId === 'done') computedStagePct = 100;
        else if (mappedStageId === 'archiving')
            computedStagePct = 95;
        else if (mappedStageId === 'mastering')
            computedStagePct = 86;
        else if (mappedStageId === 'casting')
            computedStagePct = 20;
        else if (mappedStageId === 'parsing')
            computedStagePct = 8;
        else if (stageStr === 'synthesizing' && totNum > 0) {
            computedStagePct = Math.min(
                82,
                Math.max(25, Math.round(25 + (curNum / totNum) * 55))
            );
        } else if (
            typeof current === 'number' &&
            totNum > 0 &&
            curNum <= totNum
        ) {
            computedStagePct = Math.min(
                95,
                Math.max(10, Math.round((curNum / totNum) * 100))
            );
        }

        const resolvedChunkCur =
            typeof chunkCurrent === 'number'
                ? chunkCurrent
                : stageStr === 'synthesizing' &&
                    typeof current === 'number'
                  ? current
                  : null;
        const resolvedChunkTot =
            typeof chunkTotal === 'number'
                ? chunkTotal
                : stageStr === 'synthesizing' &&
                    typeof total === 'number'
                  ? total
                  : null;

        setAudioAutopilotProgressRef.current((prev) =>
            prev
                ? {
                      ...prev,
                      activeStageId: mappedStageId,
                      stageLabel:
                          stageTitles[mappedStageId] ||
                          'Audio Production',
                      stageMessage:
                          msgStr ||
                          (stageStr === 'synthesizing'
                              ? `Synthesizing ${speakerStr || 'voice'} (${curNum}/${totNum})...`
                              : stageStr === 'encoding'
                                ? 'Encoding 128kbps broadcast MP3...'
                                : `${stageStr} (${curNum}/${totNum || 100})`),
                      stagePct: computedStagePct,
                      chunkCurrent:
                          resolvedChunkCur !== null
                              ? resolvedChunkCur
                              : prev.chunkCurrent,
                      chunkTotal:
                          resolvedChunkTot !== null
                              ? resolvedChunkTot
                              : prev.chunkTotal,
                      activeSpeaker:
                          speakerStr ||
                          (mappedStageId === 'synthesis'
                              ? prev.activeSpeaker
                              : null)
                  }
                : prev
        );

        if (stageStr === 'synthesizing') {
            setLoadingStepRef.current(
                `${sceneLabel}: Synthesizing ${speakerStr || 'audio'} (${curNum}/${totNum})...`
            );
        } else if (stageStr === 'encoding') {
            setLoadingStepRef.current(
                `${sceneLabel}: Encoding 128kbps master MP3...`
            );
        } else if (
            stageStr === 'rendering' ||
            stageStr === 'parsing_turns' ||
            stageStr === 'voice_tournaments' ||
            stageStr === 'chunk_synthesis' ||
            stageStr === 'audiomastering' ||
            stageStr === 'audio_mastering' ||
            stageStr === 'saving' ||
            stageStr === 'done'
        ) {
            setLoadingStepRef.current(
                `${sceneLabel}: ${msgStr || `${stageStr} (${curNum}/${totNum || 100})`}`
            );
        }
    };
}
