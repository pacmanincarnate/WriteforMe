/**
 * @module services/audio/sequenceAudioMp3Exporter
 * Sequence-level MP3 export: multi-scene timeline assembly with narrator intro,
 * Hybrid Studio delegation, per-chunk synthesis fallback, and master stitching.
 */

import {
    AUDIO_DSP_DEFAULTS,
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    type AudioDramaSettings
} from '@/config';
import {
    chunkProseForTts,
    computeSceneProseHash,
    parseAudioDramaScript,
    sceneAudioText,
    speakAs
} from '@/domain/audio';
import { downloadBlob } from '@/services/browser';
import {
    buildStoryExportFilename,
    formatSequenceScopeTag
} from '@/services/export/exportFilename';
import { stitchAndEncodeChunksToMp3 } from './audioChunkStitcher';
import { getExportFallbackBackend, getWindowStudioRenderJob } from './audioExportHelpers';
import type {
    ExportedSequenceAudioResult,
    ExportSequenceAudioParams
} from './audioExportTypes';
import { logAudioStageComplete, logAudioStageStart } from './logger';
import type { StudioRenderJobResult } from './studioPipeline';
import { synthesizeAudioDramaChunk, type TtsChunkInput } from './synthesizer';
export async function exportSequenceAudioMp3({
    story,
    seqIdx,
    settings,
    mainApiKey,
    mainOpenRouterKey,
    kokoroWorkerRef,
    activeQueue,
    onProgress,
    triggerDownload = true
}: ExportSequenceAudioParams): Promise<ExportedSequenceAudioResult> {
    const seqAudioStartTime = performance.now();
    const safeSeq = parseInt(String(seqIdx), 10);
    logAudioStageStart(
        'sequence_audio_export',
        `[Running] Export Sequence Audio: Stage 1/5 Validating Scenes & Parsing Sequence Timeline (Sequence ${
            safeSeq + 1
        })`,
        { seqIdx: safeSeq }
    );

    if (isNaN(safeSeq) || safeSeq < 0) {
        throw new Error('Invalid sequence specified for export.');
    }

    const sequence = (story?.sequences || [])[safeSeq] || {};
    const seqNum = sequence.number || safeSeq + 1;
    const rawTitle = String(sequence.title || `Sequence ${seqNum}`).trim();
    const seqTitle = rawTitle.replace(/^Sequence\s+\d+[:\s-]*/i, '').trim() || rawTitle;

    const scenesMap = story?.scenes as Record<string, Array<Record<string, unknown>>> | undefined;
    const rawSceneList = (scenesMap && (scenesMap[String(safeSeq)] || scenesMap[safeSeq])) || [];
    const sceneList = Array.isArray(rawSceneList) ? rawSceneList : [];

    if (sceneList.length === 0) {
        throw new Error(`No scenes found in Sequence ${seqNum} to export.`);
    }

    const validScenes: Array<{
        sceneItem: Record<string, unknown>;
        sceneIdx: number;
        proseText: string;
    }> = [];
    sceneList.forEach((sceneItem, sIdx) => {
        const proseText = sceneAudioText(story, Number(safeSeq), Number(sIdx));
        if (proseText && proseText.trim()) {
            validScenes.push({
                sceneItem,
                sceneIdx: sIdx,
                proseText: proseText.trim()
            });
        }
    });

    if (validScenes.length === 0) {
        throw new Error(`No drafted prose found in any scene of Sequence ${seqNum} to export.`);
    }

    const introSpoken = speakAs(
        seqTitle ? `Sequence ${seqNum}: ${seqTitle}.` : `Sequence ${seqNum}.`,
        story?.pronunciations
    );
    const allChunks: TtsChunkInput[] = [
        {
            speaker: 'Narrator',
            spokenText: introSpoken,
            text: introSpoken,
            isSequenceIntro: true,
            pauseAfterMs: 1500
        }
    ];

    const settingsRec = (settings || {}) as Partial<AudioDramaSettings> & Record<string, unknown>;
    const backend = String(settingsRec.backend || 'audiocpp');

    validScenes.forEach((vs, idx) => {
        const isLastScene = idx === validScenes.length - 1;
        const dramaChunks = parseAudioDramaScript(vs.proseText, {
            collapseNarrator: backend === 'breeze'
        }) as unknown as TtsChunkInput[];
        const hasExplicitDialogue = Boolean(
            dramaChunks &&
                dramaChunks.some((c) => c.speaker && c.speaker.toLowerCase() !== 'narrator')
        );
        const isDrama =
            story?.writing_mode === 'audio_drama' ||
            (hasExplicitDialogue && dramaChunks.length >= 2);
        const sceneChunks: TtsChunkInput[] = isDrama
            ? dramaChunks
            : (chunkProseForTts(vs.proseText) as unknown as TtsChunkInput[]);

        if (Array.isArray(sceneChunks) && sceneChunks.length > 0) {
            sceneChunks.forEach((c) => {
                c._sceneNumber = `${seqNum}.${vs.sceneIdx + 1}`;
            });
            if (!isLastScene) {
                sceneChunks[sceneChunks.length - 1].pauseAfterMs = 2000;
            }
            allChunks.push(...sceneChunks);
        }
    });

    if (allChunks.length <= 1) {
        throw new Error(`No speakable dialogue or narration found in Sequence ${seqNum} to export.`);
    }

    if (Array.isArray(activeQueue) && activeQueue.length > 0) {
        allChunks.forEach((targetChunk) => {
            if (targetChunk.audioUrl) return;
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

    const total = allChunks.length;
    const initialCachedCount = allChunks.filter((c) => c.audioUrl).length;

    logAudioStageComplete(
        'sequence_audio_export',
        `[Completed] Export Sequence Audio: Stage 1/5 Parsed ${validScenes.length} Scenes into ${allChunks.length} Broadcast Chunks`,
        { scenesCount: validScenes.length, totalChunks: allChunks.length, seqTitle, seqNum }
    );
    logAudioStageStart(
        'sequence_audio_export',
        '[Running] Export Sequence Audio: Stage 2/5 Voice Assignment & Cache Alignment',
        { totalChunks: allChunks.length, cachedCount: initialCachedCount }
    );
    logAudioStageComplete(
        'sequence_audio_export',
        `[Completed] Export Sequence Audio: Stage 2/5 Voice Assignment & Cache Alignment Ready (${initialCachedCount}/${allChunks.length} Cached)`,
        { cachedCount: initialCachedCount, uncachedCount: allChunks.length - initialCachedCount }
    );

    if (backend === 'hybrid' || backend === 'drama3_lines' || backend === 'audiocpp') {
        if (onProgress) {
            onProgress({
                current: 0,
                total: 100,
                stage: 'rendering',
                message: 'Starting Sequence Audio Studio render job...'
            });
        }
        try {
            const renderRunner = getWindowStudioRenderJob();
            const renderRes = (await renderRunner({
                story,
                scope: 'sequence',
                seqIdx: safeSeq,
                settings: settingsRec,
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
            })) as StudioRenderJobResult;

            const masterBlob =
                renderRes?.masterMp3Blob ||
                renderRes?.mp3Blob ||
                renderRes?.blob ||
                renderRes?.masterWavBlob;
            if (renderRes && masterBlob) {
                const seq = (story?.sequences || [])[safeSeq];
                const resolvedSeqNum = Number(seq?.number) || safeSeq + 1;
                const fileName = buildStoryExportFilename(story, {
                    format: `seq_mp3:${resolvedSeqNum}`,
                    scopeTag: formatSequenceScopeTag(resolvedSeqNum),
                    ext: 'mp3',
                    increment: triggerDownload !== false
                });

                if (triggerDownload !== false) {
                    downloadBlob(masterBlob, fileName);
                }
                const durationSec =
                    Number(renderRes.timelineSeconds) ||
                    Number(((performance.now() - seqAudioStartTime) / 1000).toFixed(2)) ||
                    0;
                return {
                    fileName,
                    blob: masterBlob,
                    mp3Blob: masterBlob,
                    masterWavBlob: null,
                    durationSec,
                    totalChunks: renderRes.totalChunks || 1,
                    includedSceneIndices: validScenes.map((vs) => vs.sceneIdx),
                    totalScenesInStructure: sceneList.length,
                    sceneHashes: Object.fromEntries(
                        validScenes.map((vs) => [vs.sceneIdx, computeSceneProseHash(vs.proseText)])
                    )
                };
            }
        } catch (studioErr) {
            console.warn(
                '[Audio Studio] runStudioRenderJob encountered an error, falling back to per-chunk sequence synthesis:',
                studioErr
            );
        }
    }

    logAudioStageStart(
        'sequence_audio_export',
        `[Running] Export Sequence Audio: Stage 3/5 Multi-Voice Synthesis for ${
            allChunks.length - initialCachedCount
        } Sequence Chunks`,
        {
            totalChunks: allChunks.length,
            uncachedCount: allChunks.length - initialCachedCount,
            backend
        }
    );

    let effectiveSeqBackend = backend;
    for (let i = 0; i < total; i++) {
        const chunk = allChunks[i];
        if (!chunk.audioUrl) {
            if (onProgress) {
                onProgress({
                    current: i + 1,
                    total,
                    stage: 'synthesizing',
                    speaker: chunk.speaker || 'Narrator',
                    sceneNumber: chunk._sceneNumber || null,
                    isIntro: Boolean(chunk.isSequenceIntro),
                    spokenText: chunk.spokenText || chunk.text,
                    pauseAfterMs: chunk.pauseAfterMs
                });
            }
            try {
                if (effectiveSeqBackend === 'system') effectiveSeqBackend = 'kokoro';
                const audioUrl = await synthesizeAudioDramaChunk({
                    chunk,
                    chunkIndex: i,
                    totalChunks: total,
                    backend: effectiveSeqBackend,
                    story,
                    settings: settingsRec || DEFAULT_AUDIO_DRAMA_SETTINGS,
                    mainApiKey,
                    mainOpenRouterKey,
                    kokoroWorkerRef
                });
                chunk.audioUrl = audioUrl;
            } catch (synthErr) {
                let fallbackSucceeded = false;
                let nextFb = getExportFallbackBackend(effectiveSeqBackend);
                while (nextFb && !fallbackSucceeded) {
                    try {
                        console.warn(
                            `[Audio Drama] ${effectiveSeqBackend} sequence export failed on chunk ${
                                i + 1
                            }, falling back to ${nextFb}:`,
                            synthErr
                        );
                        effectiveSeqBackend = nextFb;
                        const fallbackUrl = await synthesizeAudioDramaChunk({
                            chunk,
                            chunkIndex: i,
                            totalChunks: total,
                            backend: effectiveSeqBackend,
                            story,
                            settings: settingsRec || DEFAULT_AUDIO_DRAMA_SETTINGS,
                            mainApiKey,
                            mainOpenRouterKey,
                            kokoroWorkerRef
                        });
                        chunk.audioUrl = fallbackUrl;
                        fallbackSucceeded = true;
                    } catch {
                        nextFb = getExportFallbackBackend(nextFb);
                    }
                }
                if (!fallbackSucceeded) throw synthErr;
            }
        }
    }

    logAudioStageComplete(
        'sequence_audio_export',
        `[Completed] Export Sequence Audio: Stage 3/5 All ${total} Sequence Chunks Synthesized`,
        { totalChunks: total, backend: effectiveSeqBackend }
    );

    if (onProgress) onProgress({ current: total, total, stage: 'encoding' });

    logAudioStageStart(
        'sequence_audio_export',
        '[Running] Export Sequence Audio: Stage 4/5 Stitching & Encoding Master Sequence MP3 (128kbps, Inter-Scene Cadence Gaps)',
        { totalChunks: allChunks.length, scenesCount: validScenes.length }
    );

    const mp3Blob = (await stitchAndEncodeChunksToMp3(allChunks, {
        dialoguePauseMs: Number(settingsRec?.dialoguePauseMs ?? 240),
        narratorPauseMs: Number(settingsRec?.narratorPauseMs ?? 440),
        kbps: AUDIO_DSP_DEFAULTS.mp3BitrateKbps
    })) as Blob;

    logAudioStageComplete(
        'sequence_audio_export',
        `[Completed] Export Sequence Audio: Stage 4/5 Master Sequence MP3 Encoded Successfully (${(
            mp3Blob.size /
            1024 /
            1024
        ).toFixed(2)} MB)`,
        { sizeBytes: mp3Blob.size, totalChunks: allChunks.length }
    );

    const fileName = buildStoryExportFilename(story, {
        format: `seq_mp3:${seqNum}`,
        scopeTag: formatSequenceScopeTag(seqNum),
        ext: 'mp3',
        increment: triggerDownload !== false
    });

    if (triggerDownload !== false) {
        downloadBlob(mp3Blob, fileName);
    }

    const totalSeqSec = ((performance.now() - seqAudioStartTime) / 1000).toFixed(2);
    logAudioStageComplete(
        'sequence_audio_export',
        `[Completed] Export Sequence Audio: Stage 5/5 Sequence Audio Download Dispatched: ${fileName} (${totalSeqSec}s Total)`,
        { fileName, sizeBytes: mp3Blob.size, totalSeqSec, scenesCount: validScenes.length }
    );

    return {
        fileName,
        blob: mp3Blob,
        mp3Blob,
        durationSec: Number(totalSeqSec) || 0,
        totalChunks: total,
        includedSceneIndices: validScenes.map((vs) => vs.sceneIdx),
        totalScenesInStructure: sceneList.length,
        sceneHashes: Object.fromEntries(
            validScenes.map((vs) => [vs.sceneIdx, computeSceneProseHash(vs.proseText)])
        )
    };
}
