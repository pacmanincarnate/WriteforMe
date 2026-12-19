/**
 * @module services/audio/studioRenderJob
 * 4-Wave Hybrid Audio Drama Studio render orchestrator (`runStudioRenderJob`):
 * script parsing, master-voice alignment, chunk synthesis dispatch, and mastering.
 */

import {
    DEFAULT_SERVICE_URLS,
    migrateAudioDramaSettings,
    type AudioDramaSettings
} from '@/config';
import {
    chunkAudioDramaTurns,
    chunkAudioDramaTurnsLineByLine,
    chunkNovelProseForDrama3,
    chunkNovelProseForDrama3LineByLine,
    computeSpeakersVoiceSignatureHash,
    getDeterministicVoiceSeed,
    getLiveStoryForAudio,
    isAudioDramaScriptText,
    parseAudioDramaScript,
    sceneAudioText,
    type AudioStoryLike,
    type DramaTurnLike
} from '@/domain/audio';
import { withLocalGpuLease } from '@/services/vram';
import { activateAudioCppWave, enqueueAudioCppTask } from './audiocppQueue';
import { logAudioStageComplete, logAudioStageError, logAudioStageStart } from './logger';
import { resolveSpeakersMasterMap } from './masterVoices';
import { probeDrama3ModelRegistry, synthesizeStudioChunk } from './studioChunkSynthesis';
import { runStudioMasteringPass } from './studioRenderWorker';
import type {
    DeferredStudioRenderResult,
    ExtendedDramaSegment,
    StudioRenderJobParams,
    StudioRenderJobResult
} from './studioRenderTypes';
export async function runStudioRenderJob(
    params: StudioRenderJobParams & { deferMastering: true }
): Promise<DeferredStudioRenderResult>;
export async function runStudioRenderJob(
    params: StudioRenderJobParams
): Promise<StudioRenderJobResult | DeferredStudioRenderResult>;
export async function runStudioRenderJob({
    story: initialStory,
    scope = 'scene',
    seqIdx = 0,
    sceneIdx = 0,
    settings = {},
    onProgress = null,
    signal = null,
    deferMastering = false
}: StudioRenderJobParams): Promise<StudioRenderJobResult | DeferredStudioRenderResult> {
    const story = (getLiveStoryForAudio(initialStory) || initialStory) as AudioStoryLike;
    const jobStartTime = performance.now();
    const targetSeq = Number(seqIdx);
    const targetScene = Number(sceneIdx);

    logAudioStageStart(
        'studio_render_job',
        `[Running] Audio Drama Studio Master Render Job Started (Scope: ${scope.toUpperCase()})`,
        { scope, seqIdx: targetSeq, sceneIdx: targetScene }
    );

    const effectiveSettings = migrateAudioDramaSettings(settings) as Partial<AudioDramaSettings> &
        Record<string, unknown>;
    const bridgeUrl = String(
        effectiveSettings.studioBridgeUrl || DEFAULT_SERVICE_URLS.audioStudioBridge
    ).replace(/\/+$/, '');
    const audioCppUrl = String(
        effectiveSettings.audioCppUrl || DEFAULT_SERVICE_URLS.audioCpp
    ).replace(/\/+$/, '');

    if (onProgress) {
        onProgress({
            wave: 0,
            step: 'parsing_turns',
            done: 0,
            total: 100,
            message: 'Parsing audio drama script...'
        });
    }

    const proseTexts: Array<{ seq: number; scene: number; text: string }> = [];
    if (scope === 'scene') {
        const pText = sceneAudioText(story, targetSeq, targetScene);
        if (pText.trim()) proseTexts.push({ seq: targetSeq, scene: targetScene, text: pText });
    } else {
        const scenesMap = story?.scenes as Record<string, unknown[]> | undefined;
        const rawScenes = (scenesMap && (scenesMap[String(targetSeq)] || scenesMap[targetSeq])) || [];
        rawScenes.forEach((_, sIdx) => {
            const pText = sceneAudioText(story, targetSeq, sIdx);
            if (pText.trim()) proseTexts.push({ seq: targetSeq, scene: sIdx, text: pText });
        });
    }

    if (proseTexts.length === 0) {
        logAudioStageError(
            'parsing_turns',
            'No drafted prose or script found to render audio.',
            undefined,
            { scope, targetSeq, targetScene }
        );
        throw new Error('No drafted prose or script found to render audio.');
    }

    logAudioStageStart(
        'parsing_turns',
        '[Running] Wave 0: Parsing Audio Drama Script & Extracting Dialogue Cues',
        {
            scope,
            seqIdx: targetSeq,
            sceneIdx: targetScene,
            proseItemCount: proseTexts.length
        }
    );

    const storyId = String(story?.id || story?.title || 'story').replace(/[^a-zA-Z0-9_-]/g, '_');
    const hashChunkText = (str: string): string => {
        let h = 2166136261;
        for (let k = 0; k < str.length; k++) {
            h ^= str.charCodeAt(k);
            h = Math.imul(h, 16777619);
        }
        return (h >>> 0).toString(36);
    };
    const isLineByLineDrama3 =
        effectiveSettings.backend === 'drama3_lines' || effectiveSettings.pipelineTier === 3;
    const allChunks: ExtendedDramaSegment[] = [];
    for (let itemIdx = 0; itemIdx < proseTexts.length; itemIdx++) {
        const item = proseTexts[itemIdx];
        const isDramaScript =
            story?.writing_mode === 'audio_drama' || isAudioDramaScriptText(item.text);
        const sceneSeed = getDeterministicVoiceSeed(`scene_${item.seq}_${item.scene}`, story);
        let sceneChunks: ExtendedDramaSegment[] = [];
        if (isDramaScript) {
            const rawParsed = parseAudioDramaScript(item.text, {
                raw: true,
                collapseNarrator: false
            }) as unknown as DramaTurnLike[];
            if (rawParsed && rawParsed.length > 0) {
                sceneChunks = (
                    isLineByLineDrama3
                        ? chunkAudioDramaTurnsLineByLine(rawParsed, { sceneSeed })
                        : chunkAudioDramaTurns(rawParsed, {
                              maxSpeakersPerChunk: 4,
                              sceneSeed
                          })
                ) as ExtendedDramaSegment[];
            }
        } else {
            sceneChunks = (
                isLineByLineDrama3
                    ? chunkNovelProseForDrama3LineByLine(item.text, { sceneSeed })
                    : chunkNovelProseForDrama3(item.text, { sceneSeed })
            ) as unknown as ExtendedDramaSegment[];
        }
        if (sceneChunks && sceneChunks.length > 0) {
            sceneChunks.forEach((c, cIdx) => {
                c.seqIdx = item.seq;
                c.sceneIdx = item.scene;
                const subId = c.chunkId || `chunk_${cIdx}`;
                const chunkSpeakers = Array.from(
                    new Set(
                        (c.turns || []).map((t) =>
                            String(t.speakerKey || t.speaker || 'Narrator')
                        )
                    )
                ).filter(Boolean);
                const chunkVoiceSig = computeSpeakersVoiceSignatureHash(
                    chunkSpeakers,
                    story,
                    effectiveSettings
                );
                const chunkTextSig =
                    (c.turns || [])
                        .map(
                            (t) =>
                                `${String(t.speakerKey || t.speaker || 'Narrator')}:${String(
                                    t.drama3Text || t.spokenText || t.cleanText || t.text || ''
                                )}`
                        )
                        .join('|') + `||voices:${chunkVoiceSig}`;
                c.voiceSigHash = chunkVoiceSig;
                c.textHash = hashChunkText(chunkTextSig);
                c.id = `${storyId}_seq${item.seq}_sc${item.scene}_${subId}_w${
                    c.wordCount || 0
                }_h${c.textHash}`;
                c.boundaryBefore = cIdx === 0 && itemIdx > 0 ? 'scene' : c.boundaryBefore;
                console.log(
                    `[Hybrid Studio] Prepared Segment ${cIdx + 1}/${sceneChunks.length} (Scene ${
                        item.seq + 1
                    }.${item.scene + 1}): ~${c.estimatedDurationSec || 60}s, ${
                        c.wordCount
                    } words, ${c.speakers?.length || 1} speakers [${(c.speakers || []).join(
                        ', '
                    )}], split=${c.splitReason || 'auto'}`
                );
                allChunks.push(c);
            });
        }
    }

    if (allChunks.length === 0) {
        throw new Error('No speakable audio drama chunks generated.');
    }

    const speakersSet = new Set<string>();
    allChunks.forEach((c) =>
        c.turns.forEach((t) => speakersSet.add(String(t.speakerKey || t.speaker || 'Narrator')))
    );
    const uniqueSpeakers = Array.from(speakersSet).filter(Boolean);

    logAudioStageComplete(
        'parsing_turns',
        `[Completed] Wave 0: Parsed ${allChunks.length} Speakable Chunks across ${uniqueSpeakers.length} Character Voices`,
        {
            totalChunks: allChunks.length,
            speakers: uniqueSpeakers,
            proseItemCount: proseTexts.length
        }
    );

    if (onProgress) {
        onProgress({
            wave: 1,
            step: 'voice_tournaments',
            done: 10,
            total: 100,
            message: 'Resolving character master voices...'
        });
    }

    logAudioStageStart('voice_alignment', '[Running] Wave 1: Resolving Character Master Voices', {
        uniqueSpeakersCount: uniqueSpeakers.length,
        speakers: uniqueSpeakers
    });

    const ensureBreezeWaveActive = (): Promise<boolean> =>
        activateAudioCppWave(bridgeUrl, 1, signal, 30000);
    const ensureDramaWaveActive = (): Promise<boolean> =>
        activateAudioCppWave(bridgeUrl, 2, signal, 60000, effectiveSettings);

    const bypassCache = Boolean(
        effectiveSettings.bypassCache || effectiveSettings.forceRerender
    );
    const synthesizedBlobs: Array<{
        chunk: ExtendedDramaSegment;
        blob: Blob;
        transcript: unknown;
    }> = [];

    await withLocalGpuLease('audio', { bridgeUrl }, async () => {
        const { anchorsMap, calibratedFromCache } = await enqueueAudioCppTask(
            () =>
                resolveSpeakersMasterMap(
                    uniqueSpeakers,
                    story,
                    effectiveSettings,
                    bridgeUrl,
                    signal,
                    ensureBreezeWaveActive
                ),
            bridgeUrl
        );

        logAudioStageComplete(
            'voice_alignment',
            `[Completed] Wave 1: Calibrated Master Voices for ${uniqueSpeakers.length} Cast Members (${
                calibratedFromCache ? 'cached' : 'synthesized'
            })`,
            {
                alignedCastCount: anchorsMap.size,
                uniqueSpeakers,
                calibratedFromCache
            }
        );

        if (onProgress) {
            onProgress({
                wave: 2,
                step: 'chunk_synthesis',
                done: 30,
                total: 100,
                message: 'Synthesizing multi-character segments...'
            });
        }

        logAudioStageStart(
            'chunk_synthesis',
            `[Running] Wave 2: Drama-3 Multi-Character Scene Segments (${allChunks.length} Segments)`,
            { totalChunks: allChunks.length, bridgeUrl, audioCppUrl }
        );
        const { isDrama3Available, activeDramaModelId } = await probeDrama3ModelRegistry({
            bridgeUrl,
            audioCppUrl,
            signal,
            effectiveSettings,
            ensureDramaWaveActive
        });

        for (let i = 0; i < allChunks.length; i++) {
            if (signal?.aborted) throw new Error('Aborted');
            const entry = await synthesizeStudioChunk({
                ch: allChunks[i],
                chunkIndex: i,
                totalChunks: allChunks.length,
                story,
                effectiveSettings,
                bridgeUrl,
                audioCppUrl,
                signal,
                bypassCache,
                isDrama3Available,
                activeDramaModelId,
                anchorsMap,
                uniqueSpeakers,
                onProgress,
                ensureBreezeWaveActive,
                ensureDramaWaveActive
            });
            synthesizedBlobs.push(entry);
        }
    });
    logAudioStageComplete(
        'chunk_synthesis',
        `[Completed] Wave 2: Synthesized All ${synthesizedBlobs.length}/${allChunks.length} Dialogue & Narration Chunks`,
        {
            totalSynthesized: synthesizedBlobs.length,
            totalChunks: allChunks.length
        }
    );
    const finalizeMastering = (): Promise<StudioRenderJobResult> =>
        runStudioMasteringPass({
            synthesizedBlobs,
            allChunks,
            effectiveSettings,
            jobStartTime,
            bypassCache,
            deferMastering,
            onProgress
        });
    if (deferMastering) {
        return {
            deferredMastering: finalizeMastering,
            totalChunks: allChunks.length
        };
    }

    return finalizeMastering();
}
