/**
 * @module hooks/sequenceStoryAudioExport
 * Sequence MP3 export: stored-audio plan resolution, missing-scene confirm
 * flow, per-scene generation, stitching (voice-only storage + optional
 * music download), and sequence cache persistence. Dependency array verbatim.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
    computeSceneProseHash,
    resolveSequenceAudioPlan,
    type AudioStorageRecordLike
} from '@/domain/audio';
import { stitchAudioBlobsToMp3, stitchExportMp3 } from '@/services/audio';
import { downloadBlob } from '@/services/browser';
import { buildStoryExportFilename, formatSequenceScopeTag } from '@/services/export';
import { audioStore } from '@/services/storage';
import { getWindowGlobals } from './audioProductionTypes';
import type {
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';
import type { ToastOptionsLike } from './useVoiceManagement';

export type UseSequenceStoryAudioExportParams = Pick<
    UseAudioProductionParams,
    'story' | 'storyRef' | 'selectedSequence' | 'requestConfirm' | 'audioDramaSettingsRef'
> & {
    isExportingSequenceAudio: boolean;
    isExportingSceneAudio: boolean;
    isExportingStoryAudio: boolean;
    getSceneProseText: UseAudioProductionResult['getSceneProseText'];
    generateAndStoreSceneAudio: UseAudioProductionResult['generateAndStoreSceneAudio'];
    showToastRef: MutableRefObject<
        (
            message: string,
            variant?: 'success' | 'error' | 'info' | 'warning',
            options?: ToastOptionsLike | null
        ) => void
    >;
    warnNoMusic: (reason: string) => void;
    setIsExportingSequenceAudio: Dispatch<SetStateAction<boolean>>;
    refreshAvailableSceneAudioRef: MutableRefObject<(targetStoryId?: string) => Promise<void>>;
};

/** Sequence MP3 download/export handler; deps verbatim. */
export function useSequenceStoryAudioExport({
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
}: UseSequenceStoryAudioExportParams) {
    const handleDownloadSequenceAudio = useCallback(
        async (seqIdx: number | null = selectedSequence) => {
            if (isExportingSequenceAudio || isExportingSceneAudio || isExportingStoryAudio) return;

            const currentStory = storyRef.current || story;
            const targetSeq =
                seqIdx !== undefined && seqIdx !== null
                    ? Number(seqIdx)
                    : Number(selectedSequence ?? 0);
            const seq = (currentStory?.sequences || [])[targetSeq] as
                | { number?: number | string; title?: string }
                | undefined;
            const seqNum = seq?.number || targetSeq + 1;
            const rawScenes =
                (currentStory?.scenes &&
                    (currentStory.scenes[targetSeq] || currentStory.scenes[String(targetSeq)])) ||
                [];
            const sceneList = Array.isArray(rawScenes) ? rawScenes : [];

            let storedSceneRecords: AudioStorageRecordLike[] = [];
            let storedSeqRecord: AudioStorageRecordLike | null = null;
            const activeAudioStore = getWindowGlobals().audioStore || audioStore;
            if (activeAudioStore && currentStory?.id) {
                try {
                    storedSceneRecords = (await activeAudioStore.getAllStoryAudioRecords(
                        currentStory.id
                    )) as unknown as AudioStorageRecordLike[];
                    if (typeof activeAudioStore.getSequenceAudio === 'function') {
                        storedSeqRecord = (await activeAudioStore.getSequenceAudio(
                            currentStory.id,
                            targetSeq
                        )) as unknown as AudioStorageRecordLike | null;
                    }
                } catch (storeErr) {
                    console.warn('Failed checking AudioStore for sequence audio:', storeErr);
                }
            }

            let plan = resolveSequenceAudioPlan(
                currentStory,
                targetSeq,
                storedSceneRecords,
                storedSeqRecord
            );

            if (plan.items.length > 0) {
                const coveredSet = new Set(plan.coveredSceneIndices || []);
                const missingDraftedIndices: number[] = [];
                sceneList.forEach((_, sIdx) => {
                    if (!coveredSet.has(sIdx) && getSceneProseText(currentStory, targetSeq, sIdx)) {
                        missingDraftedIndices.push(sIdx);
                    }
                });

                let shouldGenerateMissing = false;
                if (plan.status === 'missing_in_structure' || plan.status === 'incomplete') {
                    const missingList = [
                        ...(plan.internalMissingIndices || []),
                        ...(plan.trailingMissingIndices || [])
                    ].map((i) => `${plan.seqNum}.${i + 1}`);
                    const msg =
                        plan.status === 'missing_in_structure'
                            ? `Scene(s) ${missingList.join(', ')} are missing saved audio in Sequence ${plan.seqNum} (${plan.coveredSceneIndices.length}/${plan.totalScenes} ready).\n\n${missingDraftedIndices.length > 0 ? 'Would you like to generate the missing drafted scenes first, or stitch only the currently available scenes?' : 'Exporting now will stitch only the generated scenes into an MP3.'}`
                            : `Sequence ${plan.seqNum} MP3 is incomplete: audio is saved for ${plan.coveredSceneIndices.length} of ${plan.totalScenes} scenes.\n\nMissing scene(s): ${missingList.join(', ')}.\n\n${missingDraftedIndices.length > 0 ? 'Generate missing drafted scenes before stitching, or export the currently saved scenes only?' : 'Stitch and export the saved scenes now?'}`;

                    const choice = await requestConfirm({
                        title:
                            plan.status === 'missing_in_structure'
                                ? `Missing Scenes in Sequence ${plan.seqNum}`
                                : `Incomplete Sequence ${plan.seqNum} Audio`,
                        message: msg,
                        confirmLabel:
                            missingDraftedIndices.length > 0
                                ? 'Generate Missing & Export'
                                : 'Export Available Audio',
                        secondaryLabel:
                            missingDraftedIndices.length > 0 ? 'Export Available Only' : null,
                        cancelLabel: 'Cancel',
                        warning: true
                    });
                    if (!choice) return;
                    if (choice === true && missingDraftedIndices.length > 0) {
                        shouldGenerateMissing = true;
                    }
                }

                setIsExportingSequenceAudio(true);
                try {
                    if (shouldGenerateMissing) {
                        for (let mi = 0; mi < missingDraftedIndices.length; mi++) {
                            const mIdx = missingDraftedIndices[mi];
                            showToastRef.current(
                                `Sequence ${plan.seqNum}: Generating Scene ${plan.seqNum}.${mIdx + 1} (${mi + 1}/${missingDraftedIndices.length})...`,
                                'info'
                            );
                            const genRes = await generateAndStoreSceneAudio(targetSeq, mIdx, {
                                triggerDownload: false,
                                forceRegenerate: true,
                                onProgress: ({ current, total, stage, speaker }) => {
                                    if (stage === 'synthesizing' && Number(total) > 0) {
                                        showToastRef.current(
                                            `[Scene ${plan.seqNum}.${mIdx + 1}] ${String(speaker || 'Synthesizing')} (${String(current)}/${String(total)})...`,
                                            'info'
                                        );
                                    }
                                }
                            });
                            if ('deferred' in genRes) {
                                await genRes.finalize();
                            }
                        }
                        if (activeAudioStore && currentStory?.id) {
                            storedSceneRecords = (await activeAudioStore.getAllStoryAudioRecords(
                                currentStory.id
                            )) as unknown as AudioStorageRecordLike[];
                            plan = resolveSequenceAudioPlan(
                                currentStory,
                                targetSeq,
                                storedSceneRecords,
                                storedSeqRecord
                            );
                        }
                    }

                    showToastRef.current(
                        `Stitching ${plan.items.length} scene audio track(s) for Sequence ${plan.seqNum}...`,
                        'info'
                    );
                    const mp3Blob = await stitchExportMp3(currentStory, plan.items, {
                        settings: audioDramaSettingsRef.current,
                        onUnavailable: warnNoMusic,
                        onProgress: ({ current, total, label }) => {
                            if (total > 1) {
                                showToastRef.current(
                                    `Stitching Sequence ${plan.seqNum} MP3 (${current}/${total}: ${label})...`,
                                    'info'
                                );
                            }
                        }
                    });

                    const fileName = buildStoryExportFilename(currentStory, {
                        format: `seq_mp3:${plan.seqNum}`,
                        scopeTag: formatSequenceScopeTag(plan.seqNum),
                        ext: 'mp3',
                        increment: true
                    });

                    downloadBlob(mp3Blob, fileName);
                    showToastRef.current(`Sequence MP3 downloaded: ${fileName}`, 'success');
                } catch (err) {
                    console.error('Failed to stitch sequence MP3:', err);
                    const message = err instanceof Error ? err.message : 'Unknown error';
                    showToastRef.current(`Sequence audio stitching failed: ${message}`, 'error');
                } finally {
                    setIsExportingSequenceAudio(false);
                }
                return;
            }

            const draftedIndices: number[] = [];
            sceneList.forEach((_, sIdx) => {
                if (getSceneProseText(currentStory, targetSeq, sIdx)) {
                    draftedIndices.push(sIdx);
                }
            });

            if (draftedIndices.length === 0) {
                showToastRef.current(
                    `No prose drafted in Sequence ${seqNum} to generate audio.`,
                    'warning'
                );
                return;
            }

            setIsExportingSequenceAudio(true);
            showToastRef.current(
                `Generating ${draftedIndices.length} scene(s) for Sequence ${seqNum}...`,
                'info'
            );

            try {
                const generatedItems: Array<{ blob: Blob; label: string; seqIdx: number; sceneIdx: number }> = [];
                const sceneHashes: Record<string, string> = {};
                let totalDurationSec = 0;
                for (let di = 0; di < draftedIndices.length; di++) {
                    const sIdx = draftedIndices[di];
                    showToastRef.current(
                        `Sequence ${seqNum}: Generating Scene ${seqNum}.${sIdx + 1} (${di + 1}/${draftedIndices.length})...`,
                        'info'
                    );
                    const rawScResult = await generateAndStoreSceneAudio(targetSeq, sIdx, {
                        triggerDownload: false,
                        forceRegenerate: false,
                        onProgress: ({ current, total, stage, speaker }) => {
                            if (stage === 'synthesizing' && Number(total) > 0) {
                                showToastRef.current(
                                    `[Scene ${seqNum}.${sIdx + 1}] ${String(speaker || 'Synthesizing')} (${String(current)}/${String(total)})...`,
                                    'info'
                                );
                            }
                        }
                    });
                    const scResult =
                        'deferred' in rawScResult ? await rawScResult.finalize() : rawScResult;
                    const blob = scResult?.mp3Blob || scResult?.blob;
                    if (blob) {
                        generatedItems.push({ blob, label: `Scene ${seqNum}.${sIdx + 1}`, seqIdx: targetSeq, sceneIdx: sIdx });
                        totalDurationSec += Number(scResult?.durationSec || 0);
                        sceneHashes[String(sIdx)] =
                            scResult?.textHash ||
                            computeSceneProseHash(getSceneProseText(currentStory, targetSeq, sIdx));
                    }
                }

                if (generatedItems.length === 0) {
                    throw new Error('No scene audio tracks were produced.');
                }

                showToastRef.current(
                    `Sequence ${seqNum}: Stitching ${generatedItems.length} scenes into master MP3...`,
                    'info'
                );
                const stitchedBlob = await stitchAudioBlobsToMp3(generatedItems, {
                    kbps: 128,
                    defaultPauseMs: 2000,
                    onProgress: ({ current, total, label }) => {
                        if (total > 1) {
                            showToastRef.current(
                                `Stitching Sequence ${seqNum} MP3 (${current}/${total}: ${label})...`,
                                'info'
                            );
                        }
                    }
                });

                const resolvedSeqNum = Number(seqNum) || targetSeq + 1;
                const fileName = buildStoryExportFilename(currentStory, {
                    format: `seq_mp3:${resolvedSeqNum}`,
                    scopeTag: formatSequenceScopeTag(resolvedSeqNum),
                    ext: 'mp3',
                    increment: true
                });
                // The stored sequence clip stays voice-only; music goes into the download alone.
                downloadBlob(
                    audioDramaSettingsRef.current.backgroundMusic
                        ? await stitchExportMp3(currentStory, generatedItems, {
                              settings: audioDramaSettingsRef.current,
                              onUnavailable: warnNoMusic
                          })
                        : stitchedBlob,
                    fileName
                );

                if (
                    activeAudioStore &&
                    typeof activeAudioStore.saveSequenceAudio === 'function' &&
                    currentStory?.id
                ) {
                    try {
                        await activeAudioStore.saveSequenceAudio({
                            storyId: currentStory.id,
                            seqIdx: targetSeq,
                            blob: stitchedBlob,
                            durationSec: totalDurationSec,
                            includedSceneIndices: draftedIndices,
                            totalScenesInStructure: sceneList.length,
                            sceneHashes
                        });
                        await refreshAvailableSceneAudioRef.current(currentStory.id);
                    } catch (saveErr) {
                        console.warn('Failed saving sequence audio cache:', saveErr);
                    }
                }

                showToastRef.current(`Sequence MP3 downloaded: ${fileName}`, 'success');
            } catch (err) {
                console.error('Failed to export sequence MP3:', err);
                const message = err instanceof Error ? err.message : 'Unknown error';
                showToastRef.current(`Sequence audio export failed: ${message}`, 'error');
            } finally {
                setIsExportingSequenceAudio(false);
            }
        },
        [
            isExportingSequenceAudio,
            isExportingSceneAudio,
            isExportingStoryAudio,
            selectedSequence,
            story,
            storyRef,
            requestConfirm,
            getSceneProseText,
            generateAndStoreSceneAudio
        ]
    );

    return { handleDownloadSequenceAudio };
}
