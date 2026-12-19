/**
 * @module hooks/storyAudioActions
 * Story-level audio actions: full-novel MP3 export with missing/incomplete
 * confirm flows, TTS-artifact teardown (autopilot stop + audio/cache purge),
 * and the Audio Autopilot run/queue toggle. Dependency arrays verbatim.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { buildStoryAudioExportPlan, type AudioStorageRecordLike } from '@/domain/audio';
import { stitchExportMp3 } from '@/services/audio';
import { downloadBlob } from '@/services/browser';
import { buildStoryExportFilename } from '@/services/export';
import {
    audioStore,
    studioCacheStore,
    type SceneAudioMeta,
    type SequenceAudioMeta
} from '@/services/storage';
import { getWindowGlobals } from './audioProductionTypes';
import type { UseAudioProductionParams } from './audioProductionTypes';
import type { ToastOptionsLike } from './useVoiceManagement';

export type UseStoryAudioActionsParams = Pick<
    UseAudioProductionParams,
    | 'story'
    | 'storyRef'
    | 'requestConfirm'
    | 'audioDramaSettingsRef'
    | 'stopTtsPlaybackRef'
    | 'setAudioAutopilotProgress'
    | 'availableSceneAudioMapRef'
> & {
    isExportingStoryAudio: boolean;
    isExportingSequenceAudio: boolean;
    isExportingSceneAudio: boolean;
    isAudioAutopilotRunning: boolean;
    setIsAudioAutopilotRunning: Dispatch<SetStateAction<boolean>>;
    isAudioAutopilotRunningRef: MutableRefObject<boolean>;
    setIsAudioAutopilotQueued: Dispatch<SetStateAction<boolean>>;
    isAudioAutopilotQueuedRef: MutableRefObject<boolean>;
    audioAutopilotAbortRef: MutableRefObject<AbortController | null>;
    continuousAutopilotRef: MutableRefObject<boolean>;
    warnNoMusic: (reason: string) => void;
    showToastRef: MutableRefObject<
        (
            message: string,
            variant?: 'success' | 'error' | 'info' | 'warning',
            options?: ToastOptionsLike | null
        ) => void
    >;
    setIsExportingStoryAudio: Dispatch<SetStateAction<boolean>>;
    setAvailableSceneAudioMap: Dispatch<SetStateAction<Record<string, SceneAudioMeta>>>;
    setAvailableSequenceAudioMap: Dispatch<SetStateAction<Record<string, SequenceAudioMeta>>>;
};

/** Story download + artifact teardown + autopilot toggle; deps verbatim. */
export function useStoryAudioActions({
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
}: UseStoryAudioActionsParams) {
    const handleDownloadStoryAudio = useCallback(async () => {
        if (isExportingStoryAudio || isExportingSequenceAudio || isExportingSceneAudio) return;

        const currentStory = storyRef.current || story;
        const activeAudioStore = getWindowGlobals().audioStore || audioStore;
        if (!currentStory?.id || !activeAudioStore) {
            showToastRef.current('No story audio storage available.', 'warning');
            return;
        }

        let allSceneRecords: AudioStorageRecordLike[];
        let allSeqRecords: AudioStorageRecordLike[] = [];
        try {
            allSceneRecords = (await activeAudioStore.getAllStoryAudioRecords(
                currentStory.id
            )) as unknown as AudioStorageRecordLike[];
            if (typeof activeAudioStore.getAllStorySequenceAudioRecords === 'function') {
                allSeqRecords = (await activeAudioStore.getAllStorySequenceAudioRecords(
                    currentStory.id
                )) as unknown as AudioStorageRecordLike[];
            }
        } catch (err) {
            console.error('Failed reading AudioStore for full novel export:', err);
            const message = err instanceof Error ? err.message : 'Unknown error';
            showToastRef.current(`Failed reading stored audio: ${message}`, 'error');
            return;
        }

        const plan = buildStoryAudioExportPlan(currentStory, allSceneRecords, allSeqRecords);

        if (plan.items.length === 0) {
            showToastRef.current(
                'No generated scene or sequence audio found yet. Run Audio Autopilot or generate scene/sequence audio first.',
                'warning'
            );
            return;
        }

        if (plan.status === 'missing_in_structure') {
            let msg = `Audio is missing within the story structure for: ${plan.missingBeforeSummary}.`;
            if (plan.missingAfterLast.length > 0 && plan.missingAfterSummary) {
                msg += `\n\nTrailing item(s) without audio: ${plan.missingAfterSummary}.`;
            }
            msg += `\n\nCurrently ${plan.coveredSceneCount} of ${plan.totalOutlinedScenes} scenes (${plan.coveredSeqCount} of ${plan.totalSeqs} sequences) have audio. Exporting will skip the missing scenes/sequences without duplicating overlapping audio. Continue?`;
            const confirmed = await requestConfirm({
                title: 'Missing Scenes in Story Structure',
                message: msg,
                confirmLabel: 'Export Available Audio',
                cancelLabel: 'Cancel',
                warning: true
            });
            if (!confirmed) return;
        } else if (plan.status === 'incomplete') {
            const msg = `Story MP3 is incomplete: audio is available for ${plan.coveredSceneCount} of ${plan.totalOutlinedScenes} scenes (${plan.coveredSeqCount} of ${plan.totalSeqs} sequences).\n\nNot yet generated: ${plan.missingAfterSummary}.\n\nDo you want to stitch and export the available audio as an incomplete Story MP3?`;
            const confirmed = await requestConfirm({
                title: 'Incomplete Story MP3',
                message: msg,
                confirmLabel: 'Export Incomplete MP3',
                cancelLabel: 'Cancel',
                warning: true
            });
            if (!confirmed) return;
        }

        setIsExportingStoryAudio(true);
        showToastRef.current(
            `Stitching full story MP3 (${plan.items.length} audio clip${plan.items.length === 1 ? '' : 's'})...`,
            'info'
        );

        try {
            const mp3Blob = await stitchExportMp3(currentStory, plan.items, {
                settings: audioDramaSettingsRef.current,
                onUnavailable: warnNoMusic,
                onProgress: ({ current, total, label }) => {
                    if (total > 1) {
                        showToastRef.current(
                            `Stitching Novel MP3 (${current}/${total}: ${label})...`,
                            'info'
                        );
                    }
                }
            });

            const fileName = buildStoryExportFilename(currentStory, {
                format: 'full_mp3',
                ext: 'mp3',
                increment: true
            });

            downloadBlob(mp3Blob, fileName);
            showToastRef.current(`Full story MP3 downloaded: ${fileName}`, 'success');
        } catch (err) {
            console.error('Failed to export full story MP3:', err);
            const message = err instanceof Error ? err.message : 'Unknown error';
            showToastRef.current(`Story MP3 export failed: ${message}`, 'error');
        } finally {
            setIsExportingStoryAudio(false);
        }
    }, [
        isExportingStoryAudio,
        isExportingSequenceAudio,
        isExportingSceneAudio,
        story,
        storyRef,
        requestConfirm
    ]);

    const clearStoryTtsArtifacts = useCallback(
        async (targetStoryId: string) => {
            if (typeof stopTtsPlaybackRef.current === 'function') {
                stopTtsPlaybackRef.current();
            }
            setIsAudioAutopilotRunning(false);
            isAudioAutopilotRunningRef.current = false;
            setIsAudioAutopilotQueued(false);
            isAudioAutopilotQueuedRef.current = false;
            if (audioAutopilotAbortRef.current) {
                try {
                    audioAutopilotAbortRef.current.abort();
                } catch {
                    // Ignore abort errors
                }
                audioAutopilotAbortRef.current = null;
            }
            setAudioAutopilotProgress(null);

            const win = getWindowGlobals();
            const activeAudioStore = win.audioStore || audioStore;
            const activeStudioCache = win.studioCacheStore || studioCacheStore;

            if (targetStoryId && activeAudioStore && typeof activeAudioStore.deleteStoryAudio === 'function') {
                try {
                    await activeAudioStore.deleteStoryAudio(targetStoryId);
                } catch (audioErr) {
                    console.warn('[handleResetStoryStage] Audio store cleanup warning:', audioErr);
                }
            }
            if (
                targetStoryId &&
                activeStudioCache &&
                typeof activeStudioCache.clearRendersForStory === 'function'
            ) {
                try {
                    await activeStudioCache.clearRendersForStory(targetStoryId);
                } catch (cacheErr) {
                    console.warn(
                        '[handleResetStoryStage] Studio render cache cleanup warning:',
                        cacheErr
                    );
                }
            }
            availableSceneAudioMapRef.current = {};
            setAvailableSceneAudioMap({});
            setAvailableSequenceAudioMap({});
        },
        [stopTtsPlaybackRef, setAudioAutopilotProgress, availableSceneAudioMapRef]
    );

    const handleToggleAudioAutopilot = useCallback(() => {
        if (isAudioAutopilotRunning) {
            setIsAudioAutopilotRunning(false);
            isAudioAutopilotRunningRef.current = false;
            if (audioAutopilotAbortRef.current) {
                try {
                    audioAutopilotAbortRef.current.abort();
                } catch {
                    // Ignore abort errors
                }
                audioAutopilotAbortRef.current = null;
            }
            showToastRef.current('Audio Drama Autopilot paused.', 'info');
            return;
        }
        if (continuousAutopilotRef.current) {
            setIsAudioAutopilotQueued((prev) => {
                const next = !prev;
                isAudioAutopilotQueuedRef.current = next;
                showToastRef.current(
                    next
                        ? 'Audio Drama Autopilot queued: will run automatically after story autopilot completes.'
                        : 'Audio Drama Autopilot unqueued.',
                    'info'
                );
                return next;
            });
            return;
        }
        setIsAudioAutopilotRunning(true);
    }, [isAudioAutopilotRunning]);

    return { handleDownloadStoryAudio, clearStoryTtsArtifacts, handleToggleAudioAutopilot };
}
