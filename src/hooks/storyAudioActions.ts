/**
 * @module hooks/storyAudioActions
 * Audio of the whole story: download it as one MP3, clear all of it when the story is reset, and
 * start, queue or stop Audio Autopilot.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { recordingVoices } from '@/config';
import {
    askAboutStoryGaps,
    buildStoryAudioExportPlan,
    askAboutAudioRun,
    outOfDateRecordings,
    type AudioStorageRecordLike
} from '@/domain/audio';
import {
    audioStore,
    studioCacheStore,
    type SceneAudioMeta,
    type SequenceAudioMeta
} from '@/services/storage';
import { problemInWords } from '@/utils';
import { reportAudioFailure, runAudioJob } from './audioJob';
import { getWindowGlobals } from './audioProductionTypes';
import type { StoryAudioSummaryInfo, UseAudioProductionParams } from './audioProductionTypes';
import { downloadMp3 } from './mp3Download';
import type { ToastOptionsLike } from './useVoiceManagement';

const NO_AUDIO_YET = 'No scene is recorded yet. Audio Autopilot records them all';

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
    storyAudioSummary: StoryAudioSummaryInfo;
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
}: UseStoryAudioActionsParams) {
    const handleDownloadStoryAudio = async () => {
        if (isExportingStoryAudio || isExportingSequenceAudio || isExportingSceneAudio) return;

        const currentStory = storyRef.current || story;
        const activeAudioStore = getWindowGlobals().audioStore || audioStore;
        if (!currentStory?.id || !activeAudioStore) {
            showToastRef.current(NO_AUDIO_YET, 'warning');
            return;
        }

        let scenes: AudioStorageRecordLike[];
        let sequences: AudioStorageRecordLike[];
        try {
            scenes = (await activeAudioStore.getAllStoryAudioRecords(
                currentStory.id
            )) as unknown as AudioStorageRecordLike[];
            sequences = ((await activeAudioStore.getAllStorySequenceAudioRecords?.(currentStory.id)) ||
                []) as unknown as AudioStorageRecordLike[];
        } catch (err) {
            console.error('Failed reading AudioStore for full novel export:', err);
            showToastRef.current(`The recordings could not be read: ${problemInWords(err)}`, 'error');
            return;
        }

        const plan = buildStoryAudioExportPlan(currentStory, scenes, sequences);
        if (plan.items.length === 0) {
            showToastRef.current(NO_AUDIO_YET, 'warning');
            return;
        }
        const old = outOfDateRecordings(scenes, currentStory);
        const isWhole = plan.status === 'complete' && old.length === 0;
        if (!isWhole && !(await requestConfirm(askAboutStoryGaps(plan, old)))) return;

        setIsExportingStoryAudio(true);
        try {
            await runAudioJob('Making the MP3 of the story', async (job) => {
                await downloadMp3({
                    story: currentStory,
                    clips: plan.items,
                    name: 'The story',
                    format: 'full_mp3',
                    settings: audioDramaSettingsRef.current,
                    job,
                    showToast: showToastRef.current
                });
            });
        } catch (err) {
            console.error('Failed to export full story MP3:', err);
            const { backend } = audioDramaSettingsRef.current;
            reportAudioFailure(showToastRef.current, 'The story was not downloaded', err, backend);
        } finally {
            setIsExportingStoryAudio(false);
        }
    };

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
            return;
        }
        if (continuousAutopilotRef.current) {
            const isQueued = !isAudioAutopilotQueuedRef.current;
            isAudioAutopilotQueuedRef.current = isQueued;
            setIsAudioAutopilotQueued(isQueued);
            if (isQueued) showToastRef.current('The audio starts when Autopilot finishes', 'info');
            return;
        }
        const start = () => setIsAudioAutopilotRunning(true);
        const { scenesToRecord, staleCount, wordsToRecord } = storyAudioSummary;
        // Nothing left as far as this can tell: the run looks at the files, says so, or repairs them.
        if (scenesToRecord === 0) {
            start();
            return;
        }
        requestConfirm({
            ...askAboutAudioRun({
                scenes: scenesToRecord,
                replaced: staleCount,
                words: wordsToRecord,
                voices: recordingVoices(audioDramaSettingsRef.current)
            }),
            onConfirm: start
        });
    }, [isAudioAutopilotRunning, storyAudioSummary, requestConfirm, audioDramaSettingsRef]);

    return { handleDownloadStoryAudio, clearStoryTtsArtifacts, handleToggleAudioAutopilot };
}
