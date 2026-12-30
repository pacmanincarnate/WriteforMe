/**
 * @module hooks/sceneAudioActions
 * The two audio buttons of a scene: download it as an MP3 (from what is saved, or recorded first)
 * and record it again.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { othersReadNotice } from '@/config';
import { checkSceneRecording, sceneAudioText } from '@/domain/audio';
import { formatSceneScopeTag } from '@/services/export';
import { audioStore } from '@/services/storage';
import { reportAudioFailure, runAudioJob, type AudioJobHandle } from './audioJob';
import { getWindowGlobals } from './audioProductionTypes';
import type {
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';
import { downloadMp3 } from './mp3Download';
import type { ToastOptionsLike } from './useVoiceManagement';

export type UseSceneAudioActionsParams = Pick<
    UseAudioProductionParams,
    | 'story'
    | 'storyRef'
    | 'selectedSequence'
    | 'selectedScene'
    | 'audioDramaSettingsRef'
> & {
    isExportingSceneAudio: boolean;
    isRegeneratingSceneAudio: boolean;
    generateAndStoreSceneAudio: UseAudioProductionResult['generateAndStoreSceneAudio'];
    showToastRef: MutableRefObject<
        (
            message: string,
            variant?: 'success' | 'error' | 'info' | 'warning',
            options?: ToastOptionsLike | null
        ) => void
    >;
    setIsExportingSceneAudio: Dispatch<SetStateAction<boolean>>;
    setIsRegeneratingSceneAudio: Dispatch<SetStateAction<boolean>>;
};

export function useSceneAudioActions({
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
}: UseSceneAudioActionsParams) {
    const whichScene = (seqIdx?: number | null, sceneIdx?: number | null) => {
        const targetSeq = Number(seqIdx ?? selectedSequence ?? 0);
        const targetScene = Number(sceneIdx ?? selectedScene ?? 0);
        const currentStory = storyRef.current || story;
        return {
            targetSeq,
            targetScene,
            currentStory,
            name: `${targetSeq + 1}.${targetScene + 1}`,
            text: sceneAudioText(currentStory, targetSeq, targetScene)
        };
    };

    const reportFailure = (what: string, err: unknown) =>
        reportAudioFailure(showToastRef.current, what, err, audioDramaSettingsRef.current?.backend);

    const recordScene = async (targetSeq: number, targetScene: number, job: AudioJobHandle) => {
        const recorded = await generateAndStoreSceneAudio(targetSeq, targetScene, {
            triggerDownload: false,
            forceRegenerate: true,
            forceRerender: true,
            forceRecalibrate: false,
            onProgress: job.sayLine(),
            signal: job.signal
        });
        return 'deferred' in recorded ? await recorded.finalize() : recorded;
    };

    /** The saved audio of a scene, when neither its text nor its voices changed since. */
    const savedAudio = async (scene: ReturnType<typeof whichScene>): Promise<Blob | null> => {
        const activeAudioStore = getWindowGlobals().audioStore || audioStore;
        if (!activeAudioStore || !scene.currentStory?.id) return null;
        try {
            const saved = await activeAudioStore.getSceneAudio(
                scene.currentStory.id,
                scene.targetSeq,
                scene.targetScene
            );
            const { fresh } = checkSceneRecording(saved, scene.text, scene.currentStory);
            return (fresh && saved?.blob) || null;
        } catch (err) {
            console.warn('Could not read the saved audio of the scene:', err);
            return null;
        }
    };

    const handleDownloadSceneAudio = async (seqIdx?: number | null, sceneIdx?: number | null) => {
        if (isExportingSceneAudio || isRegeneratingSceneAudio) return;
        const scene = whichScene(seqIdx, sceneIdx);
        if (!scene.text?.trim()) {
            showToastRef.current(`Scene ${scene.name} has no text to record yet`, 'warning');
            return;
        }
        setIsExportingSceneAudio(true);
        try {
            await runAudioJob(`Making the MP3 of scene ${scene.name}`, async (job) => {
                let othersRead = '';
                let blob = await savedAudio(scene);
                if (!blob) {
                    const recorded = await recordScene(scene.targetSeq, scene.targetScene, job);
                    blob = recorded.mp3Blob || recorded.blob || null;
                    othersRead = othersReadNotice(audioDramaSettingsRef.current?.backend, recorded.readBy);
                }
                if (!blob) throw new Error('The recording is empty');
                await downloadMp3({
                    story: scene.currentStory,
                    // What is saved stays voice only: music goes into the download alone.
                    clips: [
                        { blob, label: `Scene ${scene.name}`, seqIdx: scene.targetSeq, sceneIdx: scene.targetScene }
                    ],
                    name: `Scene ${scene.name}`,
                    othersRead,
                    format: `scene_mp3:${scene.name}`,
                    scopeTag: formatSceneScopeTag(scene.targetSeq + 1, scene.targetScene + 1),
                    settings: audioDramaSettingsRef.current,
                    job,
                    showToast: showToastRef.current
                });
            }, { sceneKey: `${scene.targetSeq}-${scene.targetScene}` });
        } catch (err) {
            console.error('Failed to export scene MP3:', err);
            reportFailure(`Scene ${scene.name} was not downloaded`, err);
        } finally {
            setIsExportingSceneAudio(false);
        }
    };

    const handleRegenerateSceneAudio = async (seqIdx?: number | null, sceneIdx?: number | null) => {
        if (isExportingSceneAudio || isRegeneratingSceneAudio) return;
        const { targetSeq, targetScene, name, text } = whichScene(seqIdx, sceneIdx);
        if (!text?.trim()) {
            showToastRef.current(`Scene ${name} has no text to record yet`, 'warning');
            return;
        }
        setIsRegeneratingSceneAudio(true);
        try {
            let others = '';
            const isDone = await runAudioJob(`Recording scene ${name}`, async (job) => {
                const { readBy } = await recordScene(targetSeq, targetScene, job);
                others = othersReadNotice(audioDramaSettingsRef.current?.backend, readBy);
            }, { sceneKey: `${targetSeq}-${targetScene}` });
            if (!isDone) return;
            if (others) {
                showToastRef.current(`Scene ${name} is recorded. ${others}`, 'warning', { durationMs: 0 });
            } else {
                showToastRef.current(`Scene ${name} is recorded`, 'success');
            }
        } catch (err) {
            console.error('Failed to regenerate scene audio:', err);
            reportFailure(`Scene ${name} was not recorded`, err);
        } finally {
            setIsRegeneratingSceneAudio(false);
        }
    };

    return { handleDownloadSceneAudio, handleRegenerateSceneAudio };
}
