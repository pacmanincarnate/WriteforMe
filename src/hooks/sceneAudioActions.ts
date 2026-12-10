/**
 * @module hooks/sceneAudioActions
 * Scene-level audio actions: download (stored-MP3 fast path with optional
 * background-music stitching, or fresh generation) and regenerate.
 * Dependency arrays verbatim.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { sceneAudioText } from '@/domain/audio';
import { stitchExportMp3 } from '@/services/audio';
import { downloadBlob } from '@/services/browser';
import { buildStoryExportFilename, formatSceneScopeTag } from '@/services/export';
import { audioStore } from '@/services/storage';
import { getWindowGlobals } from './audioProductionTypes';
import type {
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';
import type { ToastOptionsLike } from './useVoiceManagement';

export type UseSceneAudioActionsParams = Pick<
    UseAudioProductionParams,
    | 'story'
    | 'storyRef'
    | 'selectedSequence'
    | 'selectedScene'
    | 'audioDramaSettings'
    | 'audioDramaSettingsRef'
> & {
    isExportingSceneAudio: boolean;
    isRegeneratingSceneAudio: boolean;
    isStoredSceneAudioFresh: UseAudioProductionResult['isStoredSceneAudioFresh'];
    generateAndStoreSceneAudio: UseAudioProductionResult['generateAndStoreSceneAudio'];
    warnNoMusic: (reason: string) => void;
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

/** Scene download + regenerate handlers; deps verbatim. */
export function useSceneAudioActions({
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
}: UseSceneAudioActionsParams) {
    const handleDownloadSceneAudio = useCallback(
        async (seqIdx: number | null = selectedSequence, sceneIdx: number | null = selectedScene) => {
            if (isExportingSceneAudio) return;

            const targetSeq =
                seqIdx !== undefined && seqIdx !== null
                    ? Number(seqIdx)
                    : Number(selectedSequence ?? 0);
            const targetScene =
                sceneIdx !== undefined && sceneIdx !== null
                    ? Number(sceneIdx)
                    : Number(selectedScene ?? 0);
            const currentStory = storyRef.current || story;

            const proseText = sceneAudioText(currentStory, targetSeq, targetScene);

            const activeAudioStore = getWindowGlobals().audioStore || audioStore;
            if (activeAudioStore && currentStory?.id) {
                try {
                    const storedRecord = await activeAudioStore.getSceneAudio(
                        currentStory.id,
                        targetSeq,
                        targetScene
                    );
                    const freshness = isStoredSceneAudioFresh(
                        storedRecord,
                        proseText,
                        currentStory,
                        audioDramaSettingsRef.current || audioDramaSettings
                    );
                    if (storedRecord && storedRecord.blob && freshness.fresh) {
                        setIsExportingSceneAudio(true);
                        try {
                            const seqNum = targetSeq + 1;
                            const sceneNum = targetScene + 1;
                            const fileName = buildStoryExportFilename(currentStory, {
                                format: `scene_mp3:${seqNum}.${sceneNum}`,
                                scopeTag: formatSceneScopeTag(seqNum, sceneNum),
                                ext: 'mp3',
                                increment: true
                            });
                            downloadBlob(
                                await stitchExportMp3(
                                    currentStory,
                                    [{ blob: storedRecord.blob, label: fileName, seqIdx: targetSeq, sceneIdx: targetScene }],
                                    { settings: audioDramaSettingsRef.current, onUnavailable: warnNoMusic }
                                ),
                                fileName
                            );
                            showToastRef.current(`Downloaded saved MP3: ${fileName}`, 'success');
                            return;
                        } finally {
                            setIsExportingSceneAudio(false);
                        }
                    }
                } catch (storeErr) {
                    console.warn('Failed checking AudioStore for saved MP3 download:', storeErr);
                }
            }

            if (!proseText || !proseText.trim()) {
                showToastRef.current('No prose drafted for this scene to generate audio.', 'warning');
                return;
            }

            setIsExportingSceneAudio(true);
            showToastRef.current(
                `Preparing MP3 export for Scene ${targetSeq + 1}.${targetScene + 1}...`,
                'info'
            );

            try {
                const withMusic = Boolean(audioDramaSettingsRef.current.backgroundMusic);
                const rawResult = await generateAndStoreSceneAudio(targetSeq, targetScene, {
                    triggerDownload: !withMusic,
                    forceRegenerate: true,
                    forceRerender: true,
                    forceRecalibrate: false,
                    onProgress: ({ current, total, stage, speaker }) => {
                        if (stage === 'synthesizing') {
                            showToastRef.current(
                                `Synthesizing ${String(speaker || 'audio')} (${String(current)}/${String(total)})...`,
                                'info'
                            );
                        } else if (stage === 'encoding') {
                            showToastRef.current('Encoding master MP3...', 'info');
                        }
                    }
                });
                const result =
                    'deferred' in rawResult ? await rawResult.finalize() : rawResult;
                const voiceBlob = result.mp3Blob || result.blob;
                if (withMusic && voiceBlob) {
                    const downloadFileName = buildStoryExportFilename(currentStory, {
                        format: `scene_mp3:${targetSeq + 1}.${targetScene + 1}`,
                        scopeTag: formatSceneScopeTag(targetSeq + 1, targetScene + 1),
                        ext: 'mp3',
                        increment: true
                    });
                    // The stored scene stays voice-only; music goes into the download alone.
                    downloadBlob(
                        await stitchExportMp3(
                            currentStory,
                            [{ blob: voiceBlob, label: downloadFileName, seqIdx: targetSeq, sceneIdx: targetScene }],
                            { settings: audioDramaSettingsRef.current, onUnavailable: warnNoMusic }
                        ),
                        downloadFileName
                    );
                    showToastRef.current(`MP3 downloaded: ${downloadFileName}`, 'success');
                } else {
                    showToastRef.current(`MP3 downloaded: ${result.fileName}`, 'success');
                }
            } catch (err) {
                console.error('Failed to export scene MP3:', err);
                const message = err instanceof Error ? err.message : 'Unknown error';
                showToastRef.current(`Audio export failed: ${message}`, 'error');
            } finally {
                setIsExportingSceneAudio(false);
            }
        },
        [
            isExportingSceneAudio,
            selectedSequence,
            selectedScene,
            story,
            storyRef,
            audioDramaSettings,
            audioDramaSettingsRef,
            isStoredSceneAudioFresh,
            generateAndStoreSceneAudio
        ]
    );

    const handleRegenerateSceneAudio = useCallback(
        async (seqIdx: number | null = selectedSequence, sceneIdx: number | null = selectedScene) => {
            if (isExportingSceneAudio || isRegeneratingSceneAudio) return;

            const targetSeq =
                seqIdx !== undefined && seqIdx !== null
                    ? Number(seqIdx)
                    : Number(selectedSequence ?? 0);
            const targetScene =
                sceneIdx !== undefined && sceneIdx !== null
                    ? Number(sceneIdx)
                    : Number(selectedScene ?? 0);
            const currentStory = storyRef.current || story;
            const proseText = sceneAudioText(currentStory, targetSeq, targetScene);

            if (!proseText || !proseText.trim()) {
                showToastRef.current(
                    'No prose drafted for this scene to regenerate audio.',
                    'warning'
                );
                return;
            }

            setIsRegeneratingSceneAudio(true);
            const tierName = audioDramaSettings?.backend || 'selected';
            showToastRef.current(
                `Regenerating audio for Scene ${targetSeq + 1}.${targetScene + 1} (${tierName} pipeline)...`,
                'info'
            );

            try {
                const rawResult = await generateAndStoreSceneAudio(targetSeq, targetScene, {
                    triggerDownload: false,
                    forceRegenerate: true,
                    forceRerender: true,
                    forceRecalibrate: false,
                    onProgress: ({ current, total, stage, speaker }) => {
                        if (stage === 'synthesizing') {
                            showToastRef.current(
                                `Synthesizing ${String(speaker || 'audio')} (${String(current)}/${String(total)})...`,
                                'info'
                            );
                        } else if (stage === 'encoding') {
                            showToastRef.current('Encoding regenerated master MP3...', 'info');
                        }
                    }
                });
                if ('deferred' in rawResult) {
                    await rawResult.finalize();
                }
                showToastRef.current(
                    `Audio regenerated & saved for Scene ${targetSeq + 1}.${targetScene + 1}!`,
                    'success'
                );
            } catch (err) {
                console.error('Failed to regenerate scene audio:', err);
                const message = err instanceof Error ? err.message : 'Unknown error';
                showToastRef.current(`Audio regeneration failed: ${message}`, 'error');
            } finally {
                setIsRegeneratingSceneAudio(false);
            }
        },
        [
            isExportingSceneAudio,
            isRegeneratingSceneAudio,
            selectedSequence,
            selectedScene,
            story,
            storyRef,
            audioDramaSettings,
            generateAndStoreSceneAudio
        ]
    );

    return { handleDownloadSceneAudio, handleRegenerateSceneAudio };
}
