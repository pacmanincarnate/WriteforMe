/**
 * @module hooks/sceneAudioGeneration
 * Single-scene audio generation: script parsing, voice-profile registration,
 * MP3 export (optionally deferred), and IndexedDB persistence with pipeline
 * stage logging. Dependency array verbatim.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
    computeSceneProseHash,
    computeSceneVoiceSignatureHash,
    parseAudioDramaScript,
    sceneAudioText
} from '@/domain/audio';
import {
    ensureAudioDramaVoicesRegistered,
    exportSceneAudioMp3,
    type DeferredSceneExportResult,
    type ExportedSceneAudioResult
} from '@/services/audio';
import { audioStore } from '@/services/storage';
import { getWindowGlobals } from './audioProductionTypes';
import type {
    DeferredGenerateSceneAudioResult,
    GenerateAndStoreSceneAudioOptions,
    UseAudioProductionParams
} from './audioProductionTypes';
import type { AudioStoryRecord, SharedTtsQueueItem } from './useVoiceManagement';

export type UseSceneAudioGenerationParams = Pick<
    UseAudioProductionParams,
    | 'story'
    | 'storyRef'
    | 'setStory'
    | 'selectedSequence'
    | 'selectedScene'
    | 'audioDramaSettings'
    | 'audioDramaSettingsRef'
    | 'ttsWorkerRef'
    | 'ttsQueueRef'
> & {
    getLlmKeysRef: MutableRefObject<() => { apiKey: string; openRouterKey: string }>;
    refreshAvailableSceneAudioRef: MutableRefObject<(targetStoryId?: string) => Promise<void>>;
};

/** Renders + persists one scene's master MP3; deps verbatim. */
export function useSceneAudioGeneration({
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
}: UseSceneAudioGenerationParams) {
    const generateAndStoreSceneAudio = useCallback(
        async (
            seqIdx: number,
            sceneIdx: number,
            {
                triggerDownload = false,
                forceRegenerate = false,
                forceRerender = false,
                forceRecalibrate = false,
                deferFinalize = false,
                onProgress = null,
                signal = null,
                storyOverride = null
            }: GenerateAndStoreSceneAudioOptions = {}
        ): Promise<ExportedSceneAudioResult | DeferredGenerateSceneAudioResult> => {
            if (signal?.aborted) {
                throw new DOMException('Aborted', 'AbortError');
            }
            const targetSeq = Number(seqIdx);
            const targetScene = Number(sceneIdx);
            const liveActiveStory = storyRef.current || story || null;
            const useOverride = Boolean(
                storyOverride && (!liveActiveStory?.id || storyOverride.id !== liveActiveStory.id)
            );
            const currentStory = useOverride ? storyOverride : liveActiveStory;
            const targetStoryId = currentStory?.id;
            if (!targetStoryId || !currentStory) {
                throw new Error('Cannot generate scene audio without an active story ID.');
            }
            const proseText = sceneAudioText(currentStory, targetSeq, targetScene);

            if (!proseText || !proseText.trim()) {
                throw new Error(
                    `No prose drafted for Scene ${targetSeq + 1}.${targetScene + 1}`
                );
            }

            const isCurrentActiveScene =
                (!useOverride || (storyRef.current || story)?.id === targetStoryId) &&
                targetSeq === Number(selectedSequence) &&
                targetScene === Number(selectedScene);
            let activeQueueToReuse: SharedTtsQueueItem[] | undefined;
            if (
                !forceRegenerate &&
                !forceRerender &&
                isCurrentActiveScene &&
                Array.isArray(ttsQueueRef.current) &&
                ttsQueueRef.current.length > 0 &&
                ttsQueueRef.current[0]?.engine !== 'stored_mp3'
            ) {
                const firstQueueText =
                    ttsQueueRef.current[0]?.spokenText || ttsQueueRef.current[0]?.text || '';
                if (firstQueueText && proseText.includes(firstQueueText.slice(0, 20))) {
                    activeQueueToReuse = ttsQueueRef.current;
                }
            }

            if (onProgress) {
                onProgress({
                    current: 5,
                    total: 100,
                    stage: 'parsing_turns',
                    message: 'Parsing script & dialogue cues...'
                });
            }
            const parsedDramaForExport = parseAudioDramaScript(proseText);
            const isSameActiveStory = (storyRef.current || story)?.id === targetStoryId;
            const storyForExport = ensureAudioDramaVoicesRegistered(
                parsedDramaForExport,
                currentStory,
                isSameActiveStory
                    ? (setStory as Dispatch<SetStateAction<AudioStoryRecord>>)
                    : null
            );
            if (storyForExport && isSameActiveStory && storyRef.current === currentStory) {
                storyRef.current = storyForExport as AudioStoryRecord;
            }
            if (onProgress) {
                onProgress({
                    current: 18,
                    total: 100,
                    stage: 'voice_alignment',
                    message: 'Voice profiles & acoustic seeds registered.'
                });
            }

            const latestExportStory =
                !useOverride && storyRef.current?.id === targetStoryId
                    ? storyRef.current
                    : (storyForExport as AudioStoryRecord) || currentStory;

            const { apiKey, openRouterKey } = getLlmKeysRef.current();
            const exportRes = await exportSceneAudioMp3({
                story: latestExportStory,
                seqIdx: targetSeq,
                sceneIdx: targetScene,
                settings: audioDramaSettingsRef.current || audioDramaSettings,
                mainApiKey: apiKey,
                mainOpenRouterKey: openRouterKey,
                kokoroWorkerRef: ttsWorkerRef,
                activeQueue: activeQueueToReuse,
                triggerDownload,
                forceRerender: Boolean(forceRerender || forceRegenerate),
                forceRecalibrate: Boolean(forceRecalibrate),
                deferFinalize: Boolean(deferFinalize),
                onProgress,
                signal
            });

            const persistRenderedResult = async (
                result: ExportedSceneAudioResult,
                notifyProgress = true
            ): Promise<ExportedSceneAudioResult> => {
                if (signal?.aborted) {
                    throw new DOMException('Aborted', 'AbortError');
                }
                const win = getWindowGlobals();
                const activeAudioStore = win.audioStore || audioStore;
                const outBlob = result?.mp3Blob || result?.blob;
                if (!activeAudioStore) {
                    throw new Error(
                        `AudioStore is unavailable to persist Scene ${targetSeq + 1}.${targetScene + 1}.`
                    );
                }
                if (!(outBlob instanceof Blob) || outBlob.size <= 0) {
                    throw new Error(
                        `Scene ${targetSeq + 1}.${targetScene + 1} audio render produced an empty blob.`
                    );
                }

                try {
                    if (notifyProgress && onProgress) {
                        onProgress({
                            current: 95,
                            total: 100,
                            stage: 'saving',
                            message: 'Saving master audio & cue timeline to offline store...'
                        });
                    }
                    const liveStoryForSig =
                        !useOverride && storyRef.current?.id === targetStoryId
                            ? storyRef.current
                            : latestExportStory;
                    const savedRecord = await activeAudioStore.saveSceneAudio({
                        storyId: targetStoryId,
                        seqIdx: targetSeq,
                        sceneIdx: targetScene,
                        blob: outBlob,
                        mimeType: result?.mimeType || outBlob.type || 'audio/mpeg',
                        durationSec: result.durationSec || 0,
                        textHash: result.textHash || computeSceneProseHash(proseText),
                        voiceSigHash:
                            result.voiceSigHash ||
                            computeSceneVoiceSignatureHash(
                                proseText,
                                liveStoryForSig,
                                audioDramaSettingsRef.current || audioDramaSettings
                            ),
                        cueCount:
                            (Array.isArray(result.cueTimeline) && result.cueTimeline.length) ||
                            result.totalChunks ||
                            parsedDramaForExport?.length ||
                            1,
                        cueTimeline: Array.isArray(result.cueTimeline) ? result.cueTimeline : null
                    });
                    if (typeof win.logAudioDramaPipelineStageComplete === 'function') {
                        win.logAudioDramaPipelineStageComplete(
                            'scene_audio_save',
                            `[Completed] Saved Scene ${targetSeq + 1}.${targetScene + 1} Audio to IndexedDB (${(((savedRecord?.sizeBytes || outBlob.size) as number) / 1024 / 1024).toFixed(2)} MB)`,
                            {
                                storyId: targetStoryId,
                                seqIdx: targetSeq,
                                sceneIdx: targetScene,
                                sizeBytes: savedRecord?.sizeBytes || outBlob.size,
                                durationSec: savedRecord?.durationSec || result.durationSec || 0,
                                mimeType:
                                    savedRecord?.mimeType ||
                                    result?.mimeType ||
                                    outBlob.type ||
                                    'audio/mpeg'
                            }
                        );
                    }
                    if ((storyRef.current || story)?.id === targetStoryId) {
                        await refreshAvailableSceneAudioRef.current(targetStoryId);
                    }
                    if (notifyProgress && onProgress) {
                        onProgress({
                            current: 100,
                            total: 100,
                            stage: 'done',
                            message: 'Saved to offline audio library.'
                        });
                    }
                } catch (saveErr) {
                    if (typeof win.logAudioDramaPipelineStageError === 'function') {
                        win.logAudioDramaPipelineStageError(
                            'scene_audio_save',
                            `Failed saving Scene ${targetSeq + 1}.${targetScene + 1} Audio to IndexedDB`,
                            saveErr,
                            {
                                storyId: targetStoryId,
                                seqIdx: targetSeq,
                                sceneIdx: targetScene,
                                sizeBytes: outBlob.size
                            }
                        );
                    }
                    throw saveErr;
                }

                return result;
            };

            if (
                deferFinalize &&
                exportRes &&
                'finalize' in exportRes &&
                typeof (exportRes as DeferredSceneExportResult).finalize === 'function'
            ) {
                const deferred = exportRes as DeferredSceneExportResult;
                return {
                    deferred: true,
                    totalChunks: deferred.totalChunks || 1,
                    finalize: async () => {
                        const finalizedRes = await deferred.finalize();
                        return await persistRenderedResult(finalizedRes, false);
                    }
                };
            }

            if (!exportRes || 'finalize' in exportRes) {
                throw new Error(
                    `Scene ${targetSeq + 1}.${targetScene + 1} audio render returned no result.`
                );
            }

            return await persistRenderedResult(exportRes as ExportedSceneAudioResult, true);
        },
        [
            story,
            storyRef,
            setStory,
            selectedSequence,
            selectedScene,
            audioDramaSettings,
            audioDramaSettingsRef,
            ttsWorkerRef,
            ttsQueueRef
        ]
    );

    return { generateAndStoreSceneAudio };
}
