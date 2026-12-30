/**
 * @module services/audio/sceneAudioMp3Exporter
 * Scene-level MP3 export: Hybrid Studio delegation with smart backend fallback,
 * per-chunk multi-voice synthesis, broadcast stitching, and deferred finalization.
 */

import {
    AUDIO_DSP_DEFAULTS,
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    type AudioDramaSettings
} from '@/config';
import {
    chunkProseForTts,
    computeSceneProseHash,
    computeSceneVoiceSignatureHash,
    getLiveStoryForAudio,
    parseAudioDramaScript,
    sceneAudioText,
    type AudioStoryLike
} from '@/domain/audio';
import { downloadBlob } from '@/services/browser';
import { buildStoryExportFilename, formatSceneScopeTag } from '@/services/export/exportFilename';
import { stitchAndEncodeChunksToMp3 } from './audioChunkStitcher';
import { getExportFallbackBackend, getWindowStudioRenderJob } from './audioExportHelpers';
import type {
    DeferredSceneExportResult,
    ExportedSceneAudioResult,
    ExportSceneAudioParams
} from './audioExportTypes';
import { logAudioStageComplete, logAudioStageError, logAudioStageStart } from './logger';
import type { StudioRenderJobResult } from './studioPipeline';
import { synthesizeAudioDramaChunk, type TtsChunkInput } from './synthesizer';
export async function exportSceneAudioMp3({
    story: initialStory,
    seqIdx,
    sceneIdx,
    settings,
    mainApiKey,
    mainOpenRouterKey,
    kokoroWorkerRef,
    activeQueue,
    onProgress,
    triggerDownload = true,
    forceRerender = false,
    forceRecalibrate = false,
    deferFinalize = false,
    signal = null
}: ExportSceneAudioParams): Promise<ExportedSceneAudioResult | DeferredSceneExportResult> {
    const isAbortErr = (err: unknown): boolean =>
        Boolean(
            signal?.aborted ||
                (err instanceof Error && (err.name === 'AbortError' || err.message === 'Aborted'))
        );
    if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }
    const story = (getLiveStoryForAudio(initialStory) || initialStory) as AudioStoryLike;
    const sceneAudioStartTime = performance.now();
    logAudioStageStart(
        'scene_audio_export',
        `[Running] Export Scene Audio: Stage 1/5 Parsing Script & Dialogue Cues (Scene ${
            Number(seqIdx) + 1
        }.${Number(sceneIdx) + 1})`,
        { seqIdx, sceneIdx }
    );

    const proseText = sceneAudioText(story, Number(seqIdx), Number(sceneIdx));

    if (!proseText.trim()) {
        throw new Error('The scene has no text to read');
    }

    const runSettings: Partial<AudioDramaSettings> & Record<string, unknown> = {
        ...(settings || DEFAULT_AUDIO_DRAMA_SETTINGS),
        ...(forceRerender ? { bypassCache: true, forceRerender: true } : {}),
        ...(forceRecalibrate ? { forceRecalibrate: true } : {})
    };
    const backend = String(runSettings.backend || 'audiocpp');

    if (backend === 'hybrid' || backend === 'drama3_lines' || backend === 'audiocpp') {
        if (onProgress) {
            onProgress({
                current: 0,
                total: 100,
                stage: 'rendering',
                message: 'Starting Scene Audio Studio render job...'
            });
        }
        try {
            const renderRunner = getWindowStudioRenderJob();
            const jobRes = await renderRunner({
                story,
                scope: 'scene',
                seqIdx: Number(seqIdx),
                sceneIdx: Number(sceneIdx),
                settings: runSettings,
                deferMastering: Boolean(deferFinalize),
                signal,
                onProgress: ({
                    done,
                    total: rTotal,
                    step,
                    message,
                    chunkCurrent,
                    chunkTotal,
                    speaker
                }) => {
                    if (onProgress) {
                        onProgress({
                            current: done,
                            total: rTotal || 100,
                            stage: step,
                            message,
                            chunkCurrent,
                            chunkTotal,
                            speaker
                        });
                    }
                }
            });
            const buildExportFromRender = (
                renderRes: StudioRenderJobResult | null | undefined
            ): ExportedSceneAudioResult | null => {
                if (renderRes?.masterAudioUrl) {
                    try {
                        URL.revokeObjectURL(renderRes.masterAudioUrl);
                    } catch {
                        // Ignore revoke failure
                    }
                }
                const masterBlob =
                    renderRes?.masterMp3Blob ||
                    renderRes?.mp3Blob ||
                    renderRes?.blob ||
                    renderRes?.masterWavBlob;
                if (!renderRes || !masterBlob) return null;
                const liveAfterRender = (getLiveStoryForAudio(story) || story) as AudioStoryLike;
                const resolvedMime = masterBlob.type || 'audio/mpeg';
                const ext = resolvedMime.includes('wav') ? 'wav' : 'mp3';
                const seqNum = Number(seqIdx) + 1;
                const sceneNum = Number(sceneIdx) + 1;
                const fileName = buildStoryExportFilename(liveAfterRender, {
                    format: `scene_mp3:${seqNum}.${sceneNum}`,
                    scopeTag: formatSceneScopeTag(seqNum, sceneNum),
                    ext,
                    increment: triggerDownload !== false
                });
                if (triggerDownload !== false) {
                    downloadBlob(masterBlob, fileName);
                }
                const durationSec =
                    Number(renderRes.timelineSeconds) ||
                    Number(((performance.now() - sceneAudioStartTime) / 1000).toFixed(2)) ||
                    0;
                const textHash = computeSceneProseHash(proseText);
                const voiceSigHash = computeSceneVoiceSignatureHash(
                    proseText,
                    liveAfterRender,
                    runSettings
                );
                return {
                    fileName,
                    blob: masterBlob,
                    mp3Blob: masterBlob,
                    mimeType: resolvedMime,
                    masterWavBlob: null,
                    durationSec,
                    realtimeFactor: renderRes.realtimeFactor || null,
                    wallSeconds: renderRes.wallSeconds || null,
                    cueTimeline: Array.isArray(renderRes.cueTimeline)
                        ? renderRes.cueTimeline
                        : [],
                    textHash,
                    voiceSigHash,
                    totalChunks: renderRes.totalChunks || 1
                };
            };
            if (
                deferFinalize &&
                jobRes &&
                'deferredMastering' in jobRes &&
                typeof jobRes.deferredMastering === 'function'
            ) {
                return {
                    totalChunks: jobRes.totalChunks || 1,
                    finalize: async (): Promise<ExportedSceneAudioResult> => {
                        const renderRes = await jobRes.deferredMastering();
                        const out = buildExportFromRender(renderRes);
                        if (!out) throw new Error('Scene studio mastering produced empty audio.');
                        return out;
                    }
                };
            }
            const immediateOut = buildExportFromRender(jobRes as StudioRenderJobResult);
            if (immediateOut) return immediateOut;
        } catch (studioErr) {
            if (isAbortErr(studioErr)) {
                throw studioErr;
            }
            console.warn(
                '[Audio Studio] runStudioRenderJob encountered an error for scene, falling back to per-chunk synthesis:',
                studioErr
            );
        }
    }

    const dramaChunks = parseAudioDramaScript(proseText, {
        collapseNarrator: backend === 'breeze'
    }) as unknown as TtsChunkInput[];
    const hasExplicitDialogue = Boolean(
        dramaChunks &&
            dramaChunks.some((c) => c.speaker && c.speaker.toLowerCase() !== 'narrator')
    );
    const isDrama =
        story?.writing_mode === 'audio_drama' ||
        (hasExplicitDialogue && dramaChunks.length >= 2);
    const workingChunks: TtsChunkInput[] = isDrama
        ? dramaChunks
        : (chunkProseForTts(proseText) as unknown as TtsChunkInput[]);

    if (!workingChunks || workingChunks.length === 0) {
        logAudioStageError(
            'scene_audio_export',
            'No dialogue or narration lines found in this scene to export.',
            undefined,
            { seqIdx, sceneIdx }
        );
        throw new Error('No dialogue or narration lines found in this scene to export.');
    }

    logAudioStageComplete(
        'scene_audio_export',
        `[Completed] Export Scene Audio: Stage 1/5 Parsed ${workingChunks.length} Audio Drama Chunks`,
        {
            chunksCount: workingChunks.length,
            isDrama,
            hasExplicitDialogue
        }
    );

    logAudioStageStart(
        'scene_audio_export',
        '[Running] Export Scene Audio: Stage 2/5 Reusing In-Memory Blobs & Voice Alignment',
        {
            totalChunks: workingChunks.length,
            hasActiveQueue: Array.isArray(activeQueue) && activeQueue.length > 0
        }
    );

    if (Array.isArray(activeQueue) && activeQueue.length > 0) {
        workingChunks.forEach((targetChunk) => {
            const match = activeQueue.find(
                (qChunk) =>
                    qChunk &&
                    qChunk.audioUrl &&
                    (qChunk.spokenText || qChunk.text) ===
                        (targetChunk.spokenText || targetChunk.text) &&
                    (qChunk.speaker || 'Narrator').toLowerCase() ===
                        (targetChunk.speaker || 'Narrator').toLowerCase()
            );
            if (match && match.audioUrl) {
                targetChunk.audioUrl = match.audioUrl;
            }
        });
    }

    const total = workingChunks.length;
    const reusedCount = workingChunks.filter((c) => c.audioUrl).length;

    logAudioStageComplete(
        'scene_audio_export',
        `[Completed] Export Scene Audio: Stage 2/5 Voice Alignment Complete (${reusedCount}/${total} Chunks Reused from Memory)`,
        { reusedCount, pendingSynthesisCount: total - reusedCount, backend }
    );

    logAudioStageStart(
        'scene_audio_export',
        `[Running] Export Scene Audio: Stage 3/5 Multi-Voice Synthesis for ${
            total - reusedCount
        } Chunks`,
        { totalChunks: total, neededChunks: total - reusedCount, backend }
    );

    let effectiveBackend = backend;
    for (let i = 0; i < total; i++) {
        if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
        }
        const chunk = workingChunks[i];
        if (!chunk.audioUrl) {
            if (onProgress) {
                onProgress({
                    current: i + 1,
                    total,
                    stage: 'synthesizing',
                    speaker: chunk.speaker || 'Narrator'
                });
            }
            try {
                if (effectiveBackend === 'system') effectiveBackend = 'kokoro';
                const audioUrl = await synthesizeAudioDramaChunk({
                    chunk,
                    chunkIndex: i,
                    totalChunks: total,
                    backend: effectiveBackend,
                    story,
                    settings: runSettings,
                    mainApiKey,
                    mainOpenRouterKey,
                    kokoroWorkerRef,
                    signal
                });
                chunk.audioUrl = audioUrl;
            } catch (synthErr) {
                if (isAbortErr(synthErr)) {
                    throw synthErr;
                }
                let fallbackSucceeded = false;
                let nextFb = getExportFallbackBackend(effectiveBackend);
                while (nextFb && !fallbackSucceeded) {
                    if (signal?.aborted) {
                        throw new DOMException('Aborted', 'AbortError');
                    }
                    try {
                        console.warn(
                            `[Audio Drama] ${effectiveBackend} export failed on chunk ${
                                i + 1
                            }, falling back to ${nextFb}:`,
                            synthErr
                        );
                        effectiveBackend = nextFb;
                        const fallbackUrl = await synthesizeAudioDramaChunk({
                            chunk,
                            chunkIndex: i,
                            totalChunks: total,
                            backend: effectiveBackend,
                            story,
                            settings: runSettings,
                            mainApiKey,
                            mainOpenRouterKey,
                            kokoroWorkerRef,
                            signal
                        });
                        chunk.audioUrl = fallbackUrl;
                        fallbackSucceeded = true;
                    } catch (fbErr) {
                        if (isAbortErr(fbErr)) {
                            throw fbErr;
                        }
                        nextFb = getExportFallbackBackend(nextFb);
                    }
                }
                if (!fallbackSucceeded) throw synthErr;
            }
        }
    }

    logAudioStageComplete(
        'scene_audio_export',
        `[Completed] Export Scene Audio: Stage 3/5 All ${total} Chunks Synthesized & Ready`,
        { totalChunks: total, backend: effectiveBackend }
    );

    if (onProgress) onProgress({ current: total, total, stage: 'encoding' });

    const dialoguePauseMs = Number(runSettings?.dialoguePauseMs ?? 240);
    const narratorPauseMs = Number(runSettings?.narratorPauseMs ?? 440);
    logAudioStageStart(
        'scene_audio_export',
        '[Running] Export Scene Audio: Stage 4/5 Stitching & Encoding Broadcast MP3 (128kbps, DSP leveling)',
        {
            totalChunks: workingChunks.length,
            dialoguePauseMs,
            narratorPauseMs
        }
    );

    const stitchedMeta = await stitchAndEncodeChunksToMp3(workingChunks, {
        dialoguePauseMs,
        narratorPauseMs,
        kbps: AUDIO_DSP_DEFAULTS.mp3BitrateKbps,
        returnMeta: true
    });
    const mp3Blob = stitchedMeta.blob;
    const resolvedFallbackMime = mp3Blob?.type || 'audio/mpeg';
    const fallbackExt = resolvedFallbackMime.includes('wav') ? 'wav' : 'mp3';

    logAudioStageComplete(
        'scene_audio_export',
        `[Completed] Export Scene Audio: Stage 4/5 Master Broadcast MP3 Encoded (${(
            mp3Blob.size /
            1024 /
            1024
        ).toFixed(2)} MB)`,
        { sizeBytes: mp3Blob.size, totalChunks: workingChunks.length }
    );

    const seqNum = Number(seqIdx) + 1;
    const sceneNum = Number(sceneIdx) + 1;
    const fileName = buildStoryExportFilename(story, {
        format: `scene_mp3:${seqNum}.${sceneNum}`,
        scopeTag: formatSceneScopeTag(seqNum, sceneNum),
        ext: fallbackExt,
        increment: triggerDownload !== false
    });

    if (triggerDownload !== false) {
        downloadBlob(mp3Blob, fileName);
    }

    const totalExportSec = ((performance.now() - sceneAudioStartTime) / 1000).toFixed(2);
    logAudioStageComplete(
        'scene_audio_export',
        `[Completed] Export Scene Audio: Stage 5/5 Download Dispatched: ${fileName} (${totalExportSec}s Total)`,
        { fileName, sizeBytes: mp3Blob.size, totalExportSec }
    );

    const durationSec = Number(stitchedMeta.durationSec) || Number(totalExportSec) || 0;
    const textHash = computeSceneProseHash(proseText);
    const voiceSigHash = computeSceneVoiceSignatureHash(proseText, story, runSettings);
    return {
        fileName,
        blob: mp3Blob,
        mp3Blob,
        mimeType: resolvedFallbackMime,
        durationSec,
        cueTimeline: Array.isArray(stitchedMeta.cueTimeline) ? stitchedMeta.cueTimeline : [],
        textHash,
        voiceSigHash,
        totalChunks: workingChunks.length,
        ...(effectiveBackend !== backend ? { readBy: effectiveBackend } : {})
    };
}
