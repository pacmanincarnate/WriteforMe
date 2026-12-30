/**
 * @module hooks/sequenceStoryAudioExport
 * Downloads a sequence as one MP3: asks about scenes without audio, records what is missing, joins
 * the clips, and keeps the result when all of it was recorded here.
 */

import { othersReadNotice } from '@/config';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
    askAboutSequenceGaps,
    scenesInWords,
    computeSceneProseHash,
    outOfDateRecordings,
    resolveSequenceAudioPlan,
    type AudioStorageRecordLike
} from '@/domain/audio';
import { stitchAudioBlobsToMp3 } from '@/services/audio';
import { formatSequenceScopeTag } from '@/services/export';
import { audioStore } from '@/services/storage';
import { reportAudioFailure, runAudioJob } from './audioJob';
import { getWindowGlobals } from './audioProductionTypes';
import type {
    UseAudioProductionParams,
    UseAudioProductionResult
} from './audioProductionTypes';
import { downloadMp3 } from './mp3Download';
import type { AudioStoryRecord, ToastOptionsLike } from './useVoiceManagement';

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
    setIsExportingSequenceAudio: Dispatch<SetStateAction<boolean>>;
    refreshAvailableSceneAudioRef: MutableRefObject<(targetStoryId?: string) => Promise<void>>;
};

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
    setIsExportingSequenceAudio,
    audioDramaSettingsRef,
    refreshAvailableSceneAudioRef
}: UseSequenceStoryAudioExportParams) {
    /** What is saved for the sequence, and the MP3 those clips make. */
    const planOf = async (currentStory: AudioStoryRecord | null | undefined, targetSeq: number) => {
        const activeAudioStore = getWindowGlobals().audioStore || audioStore;
        let scenes: AudioStorageRecordLike[] = [];
        let sequence: AudioStorageRecordLike | null = null;
        if (activeAudioStore && currentStory?.id) {
            try {
                scenes = (await activeAudioStore.getAllStoryAudioRecords(
                    currentStory.id
                )) as unknown as AudioStorageRecordLike[];
                sequence = (await activeAudioStore.getSequenceAudio?.(
                    currentStory.id,
                    targetSeq
                )) as unknown as AudioStorageRecordLike | null;
            } catch (err) {
                console.warn('Could not read the saved audio of the sequence:', err);
            }
        }
        return {
            plan: resolveSequenceAudioPlan(currentStory, targetSeq, scenes, sequence),
            old: outOfDateRecordings(
                scenes.filter(({ seqIdx }) => Number(seqIdx) === targetSeq),
                currentStory
            ).map((place) => Number(place.split('-')[1])),
            lengthOf: (sceneIdx: number) =>
                Number(scenes.find((r) => Number(r.seqIdx) === targetSeq && Number(r.sceneIdx) === sceneIdx)?.durationSec) || 0
        };
    };

    /** Keeps the joined sequence, voice only: the EPUB takes it from here. */
    const saveSequence = async (
        currentStory: AudioStoryRecord | null | undefined,
        { plan, lengthOf }: Awaited<ReturnType<typeof planOf>>,
        blob: Blob
    ) => {
        const activeAudioStore = getWindowGlobals().audioStore || audioStore;
        if (!currentStory?.id || !activeAudioStore?.saveSequenceAudio) return;
        const scenes = plan.coveredSceneIndices;
        try {
            await activeAudioStore.saveSequenceAudio({
                storyId: currentStory.id,
                seqIdx: plan.seqIdx,
                blob,
                durationSec: scenes.reduce((sum, sceneIdx) => sum + lengthOf(sceneIdx), 0),
                includedSceneIndices: scenes,
                totalScenesInStructure: plan.totalScenes,
                sceneHashes: Object.fromEntries(
                    scenes.map((sceneIdx) => [
                        String(sceneIdx),
                        computeSceneProseHash(getSceneProseText(currentStory, plan.seqIdx, sceneIdx))
                    ])
                )
            });
            await refreshAvailableSceneAudioRef.current(currentStory.id);
        } catch (err) {
            console.warn('Could not keep the audio of the sequence:', err);
        }
    };

    const handleDownloadSequenceAudio = async (seqIdx?: number | null) => {
        if (isExportingSequenceAudio || isExportingSceneAudio || isExportingStoryAudio) return;
        const currentStory = storyRef.current || story;
        const targetSeq = Number(seqIdx ?? selectedSequence ?? 0);
        let saved = await planOf(currentStory, targetSeq);
        const { seqNum, missingIndices } = saved.plan;
        const hasAudio = saved.plan.items.length > 0;
        let toRecord = missingIndices.filter((sceneIdx) => getSceneProseText(currentStory, targetSeq, sceneIdx));

        if (!hasAudio && toRecord.length === 0) {
            showToastRef.current(`No scene in sequence ${seqNum} has text to record yet`, 'warning');
            return;
        }
        if (hasAudio && missingIndices.length + saved.old.length > 0) {
            const choice = await requestConfirm(askAboutSequenceGaps(saved.plan, toRecord, saved.old));
            if (!choice) return;
            toRecord = choice === true ? [...toRecord, ...saved.old].sort((a, b) => a - b) : [];
        }

        setIsExportingSequenceAudio(true);
        try {
            await runAudioJob(`Making the MP3 of sequence ${seqNum}`, async (job) => {
                let othersRead = '';
                for (const sceneIdx of toRecord) {
                    const name = `${seqNum}.${sceneIdx + 1}`;
                    job.say(`Scene ${name}`);
                    const recorded = await generateAndStoreSceneAudio(targetSeq, sceneIdx, {
                        triggerDownload: false,
                        forceRegenerate: hasAudio,
                        onProgress: job.sayLine(name),
                        signal: job.signal
                    });
                    const { readBy } = 'deferred' in recorded ? await recorded.finalize() : recorded;
                    othersRead ||= othersReadNotice(audioDramaSettingsRef.current?.backend, readBy);
                }
                if (toRecord.length > 0) saved = await planOf(currentStory, targetSeq);
                const clips = saved.plan.items;
                if (clips.length === 0) throw new Error('The recordings are empty');
                const settings = audioDramaSettingsRef.current;
                const file = await downloadMp3({
                    story: currentStory,
                    clips,
                    name: `Sequence ${seqNum}`,
                    leftOut: hasAudio ? '' : scenesInWords(seqNum, saved.plan.missingIndices),
                    othersRead,
                    format: `seq_mp3:${seqNum}`,
                    scopeTag: formatSequenceScopeTag(seqNum),
                    settings,
                    job,
                    showToast: showToastRef.current
                });
                if (hasAudio) return;
                const voiceOnly = settings.backgroundMusic
                    ? await stitchAudioBlobsToMp3(clips, { kbps: 128, defaultPauseMs: 2000 })
                    : file;
                await saveSequence(currentStory, saved, voiceOnly);
            });
        } catch (err) {
            console.error('Failed to export sequence MP3:', err);
            const { backend } = audioDramaSettingsRef.current;
            reportAudioFailure(showToastRef.current, `Sequence ${seqNum} was not downloaded`, err, backend);
        } finally {
            setIsExportingSequenceAudio(false);
        }
    };

    return { handleDownloadSequenceAudio };
}
