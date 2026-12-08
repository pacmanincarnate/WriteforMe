/**
 * @module services/audio/studioRenderWorker
 * Wave 3 of the Audio Drama Studio render: broadcast mastering pass with worker
 * offload, main-thread DSP fallback, room tone, and final MP3/WAV encoding.
 */

import {
    applyHighPass75Hz,
    applyRaisedCosineFades,
    encodeFloat32PcmToWavBlob,
    expandSegmentTurnsToCues,
    generatePinkNoiseRoomTone,
    hasAudibleSpeech,
    levelSamplesToLufs,
    type DramaScriptSegmentLike
} from '@/domain/audio';
import { studioCacheStore } from '@/services/storage';
import {
    decodeWavBlobDirect,
    encodeFloat32PcmToMp3Blob,
    ensureStudioMasteringWorkerReady,
    postStudioWorkerTask
} from './codec';
import { logAudioStageComplete, logAudioStageStart } from './logger';
import type {
    ExtendedDramaSegment,
    StudioMasteringPassInput,
    StudioRenderJobResult
} from './studioRenderTypes';

export async function runStudioMasteringPass(
    input: StudioMasteringPassInput
): Promise<StudioRenderJobResult> {
    const {
        synthesizedBlobs,
        allChunks,
        effectiveSettings,
        jobStartTime,
        bypassCache,
        deferMastering,
        onProgress
    } = input;
    if (!deferMastering && onProgress) {
        onProgress({
            wave: 3,
            step: 'audiomastering',
            done: 85,
            total: 100,
            message: 'Mastering broadcast timeline...'
        });
    }

    logAudioStageStart(
        'audio_mastering',
        '[Running] Wave 3: Studio Mastering DSP & Dynamic Loudness Normalization',
        { totalChunks: synthesizedBlobs.length, targetRate: 44100 }
    );

    const targetRate = 44100;
    const sceneGapMs = Number(effectiveSettings.scenePauseGapMs) || 2000;
    const roomToneDb = Number(effectiveSettings.roomToneDb) || -58.0;

    const decodedChunks: Array<{
        chunk: ExtendedDramaSegment;
        samples: Float32Array | null;
        audioBuf?: AudioBuffer | null;
        sampleRate: number;
        duration: number;
    }> = [];
    for (const item of synthesizedBlobs) {
        const decoded = await decodeWavBlobDirect(item.blob);
        decodedChunks.push({
            chunk: item.chunk,
            samples: decoded.samples,
            sampleRate: decoded.sampleRate || targetRate,
            duration: decoded.duration
        });
    }

    const voicedChunkCount = decodedChunks.filter((dc) => hasAudibleSpeech(dc.samples)).length;
    if (decodedChunks.length > 0 && voicedChunkCount === 0) {
        throw new Error(
            `None of the ${decodedChunks.length} synthesized segments has a voice in it, so there is nothing to master.`
        );
    }
    if (voicedChunkCount < decodedChunks.length) {
        console.warn(
            `[Hybrid Studio] ${decodedChunks.length - voicedChunkCount} of ${decodedChunks.length} segments are silent.`
        );
    }

    let totalTimelineSamples = 0;
    const layouts: Array<{
        dc: (typeof decodedChunks)[number];
        chunkSamples: number;
        pauseSamples: number;
    }> = [];
    for (let i = 0; i < decodedChunks.length; i++) {
        const dc = decodedChunks[i];
        const chunkSamples = Math.round(dc.duration * targetRate);
        let pauseMs = 150;
        if (dc.chunk.boundaryBefore === 'scene') pauseMs = sceneGapMs;
        else if (dc.chunk.boundaryBefore === 'narration_paragraph') pauseMs = 450;
        else if (dc.chunk.boundaryBefore === 'dialogue_narration') pauseMs = 280;

        const pauseSamples = Math.round((pauseMs / 1000) * targetRate);
        layouts.push({ dc, chunkSamples, pauseSamples });
        totalTimelineSamples += pauseSamples + chunkSamples;
    }
    totalTimelineSamples += Math.round(0.5 * targetRate);

    let writePos = 0;
    const cueTimeline: Array<Record<string, unknown>> = [];
    for (const lay of layouts) {
        writePos += lay.pauseSamples;
        const chunkStartSamples = writePos;
        writePos += lay.chunkSamples;
        const chunkEndSamples = writePos;
        const chunkStartSec = chunkStartSamples / targetRate;
        const chunkEndSec = Math.max(chunkStartSec + 0.05, chunkEndSamples / targetRate);
        const segCues = expandSegmentTurnsToCues(
            lay.dc.chunk as unknown as DramaScriptSegmentLike,
            chunkStartSec,
            chunkEndSec
        );
        segCues.forEach((c) => cueTimeline.push({ ...c, index: cueTimeline.length }));
    }

    let primaryMasterBlob: Blob | null = null;
    let timelineAudioSec = Number((totalTimelineSamples / targetRate).toFixed(2));
    let masteredInWorker = false;

    try {
        const workerReady = await ensureStudioMasteringWorkerReady();
        if (workerReady && layouts.length > 0) {
            const transferBuffers: Transferable[] = [];
            const workerItems = layouts.map((lay) => {
                const s = lay.dc.samples;
                let transferBuf: ArrayBuffer;
                if (
                    s &&
                    s.buffer instanceof ArrayBuffer &&
                    s.byteOffset === 0 &&
                    s.byteLength === s.buffer.byteLength
                ) {
                    transferBuf = s.buffer;
                } else {
                    transferBuf = new Float32Array(s || []).buffer;
                }
                transferBuffers.push(transferBuf);
                lay.dc.samples = null;
                lay.dc.audioBuf = null;
                return {
                    buffer: transferBuf,
                    sampleRate: lay.dc.sampleRate || targetRate,
                    targetLufs: (lay.dc.chunk.engine as string) === 'breeze_solo' ? -16.5 : -18.0,
                    pauseSamples: lay.pauseSamples,
                    chunkSamples: lay.chunkSamples
                };
            });
            const wRes = await postStudioWorkerTask(
                {
                    type: 'master_timeline',
                    items: workerItems,
                    totalTimelineSamples,
                    targetRate,
                    roomToneDb,
                    kbps: 128
                },
                transferBuffers,
                120000
            );
            if (wRes && Array.isArray(wRes.buffers) && wRes.buffers.length > 0) {
                primaryMasterBlob = new Blob(wRes.buffers, { type: 'audio/mpeg' });
                if (Number.isFinite(wRes.timelineSeconds)) {
                    timelineAudioSec = Number(wRes.timelineSeconds);
                }
                masteredInWorker = true;
            }
        }
    } catch (workerMasterErr) {
        console.warn(
            '[Hybrid Studio] Worker mastering fallback to main thread:',
            workerMasterErr instanceof Error ? workerMasterErr.message : workerMasterErr
        );
    }

    if (!masteredInWorker) {
        const fallbackLayouts: typeof layouts = [];
        for (let idx = 0; idx < layouts.length; idx++) {
            const lay = layouts[idx];
            let dc = lay.dc;
            if (!dc.samples && synthesizedBlobs[idx]?.blob) {
                const redec = await decodeWavBlobDirect(synthesizedBlobs[idx].blob);
                dc = {
                    chunk: dc.chunk,
                    samples: redec.samples,
                    sampleRate: redec.sampleRate || targetRate,
                    duration: redec.duration
                };
            }
            const samples = dc.samples || new Float32Array(0);
            applyHighPass75Hz(samples, dc.sampleRate);
            applyRaisedCosineFades(samples, dc.sampleRate, 15);
            const targetLufs = (dc.chunk.engine as string) === 'breeze_solo' ? -16.5 : -18.0;
            levelSamplesToLufs(samples, dc.sampleRate, targetLufs, -1.5);
            fallbackLayouts.push({
                dc: { ...dc, samples },
                chunkSamples: lay.chunkSamples,
                pauseSamples: lay.pauseSamples
            });
        }

        const masterTimeline = new Float32Array(totalTimelineSamples);
        let fbWritePos = 0;
        for (const lay of fallbackLayouts) {
            fbWritePos += lay.pauseSamples;
            const srcChannel = lay.dc.samples || new Float32Array(0);
            const srcRate = lay.dc.sampleRate;
            if (srcRate === targetRate) {
                const copyLen = Math.min(srcChannel.length, masterTimeline.length - fbWritePos);
                masterTimeline.set(srcChannel.subarray(0, copyLen), fbWritePos);
                fbWritePos += copyLen;
            } else {
                const ratio = srcRate / targetRate;
                for (
                    let s = 0;
                    s < lay.chunkSamples && fbWritePos + s < masterTimeline.length;
                    s++
                ) {
                    const srcIdx = s * ratio;
                    const idxFloor = Math.floor(srcIdx);
                    const idxCeil = Math.min(srcChannel.length - 1, idxFloor + 1);
                    const frac = srcIdx - idxFloor;
                    masterTimeline[fbWritePos + s] =
                        srcChannel[idxFloor] * (1 - frac) + srcChannel[idxCeil] * frac;
                }
                fbWritePos += lay.chunkSamples;
            }
            lay.dc.samples = null;
            lay.dc.audioBuf = null;
        }

        const pinkBed = generatePinkNoiseRoomTone(masterTimeline.length, roomToneDb);
        for (let i = 0; i < masterTimeline.length; i++) {
            masterTimeline[i] += pinkBed[i];
        }
        const peakLimit = Math.pow(10, -1.5 / 20);
        for (let i = 0; i < masterTimeline.length; i++) {
            if (masterTimeline[i] > peakLimit) masterTimeline[i] = peakLimit;
            else if (masterTimeline[i] < -peakLimit) masterTimeline[i] = -peakLimit;
        }
        try {
            primaryMasterBlob = await encodeFloat32PcmToMp3Blob(masterTimeline, targetRate, 128);
        } catch (mp3Err) {
            console.warn('[Hybrid Studio] MP3 encoding fallback to WAV:', mp3Err);
            primaryMasterBlob = encodeFloat32PcmToWavBlob(masterTimeline, targetRate);
        }
        timelineAudioSec = Number((masterTimeline.length / targetRate).toFixed(2));
    }

    synthesizedBlobs.length = 0;
    for (const dc of decodedChunks) {
        dc.samples = null;
        dc.audioBuf = null;
    }

    if (!bypassCache && allChunks.length > 0) {
        const idsToDelete = allChunks.map((c) => c.id).filter((id): id is string => Boolean(id));
        if (idsToDelete.length > 0) {
            await studioCacheStore.deleteRenderIds(idsToDelete);
        }
    }

    const finalBlob = primaryMasterBlob || new Blob([], { type: 'audio/mpeg' });
    const wallSecNum = Math.max(0.05, (performance.now() - jobStartTime) / 1000);
    const totalDurationSec = wallSecNum.toFixed(2);
    const realtimeFactorNum = Number((timelineAudioSec / wallSecNum).toFixed(2));

    logAudioStageComplete(
        'audio_mastering',
        `[Completed] Wave 3: Master Timeline Assembled & Encoded (${timelineAudioSec}s Broadcast MP3${
            masteredInWorker ? ', Worker' : ''
        })`,
        {
            timelineSeconds: timelineAudioSec,
            renderedChunksCount: decodedChunks.length,
            masteredInWorker
        }
    );
    logAudioStageComplete(
        'studio_render_job',
        `[Completed] Audio Drama Studio Master Render Job Finished in ${totalDurationSec}s (${timelineAudioSec}s Audio -> ${realtimeFactorNum}x realtime)`,
        {
            totalDurationSec,
            timelineSeconds: timelineAudioSec,
            realtimeFactor: realtimeFactorNum,
            totalChunks: allChunks.length
        }
    );

    if (!deferMastering && onProgress) {
        onProgress({
            wave: 3,
            step: 'done',
            done: 100,
            total: 100,
            message: 'Master audio render complete!'
        });
    }

    return {
        masterWavBlob: null,
        masterMp3Blob: finalBlob,
        blob: finalBlob,
        mp3Blob: finalBlob,
        masterAudioUrl: URL.createObjectURL(finalBlob),
        totalChunks: allChunks.length,
        timelineSeconds: timelineAudioSec,
        realtimeFactor: realtimeFactorNum,
        wallSeconds: Number(totalDurationSec),
        cueTimeline,
        renderedChunks: decodedChunks
    };
}
