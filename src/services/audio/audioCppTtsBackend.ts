/**
 * @module services/audio/audioCppTtsBackend
 * Audio.cpp single-line TTS backend: Breeze 2 expressive narration and Drama-3 previews
 * with master-voice acoustic anchoring, deterministic seeding, and queue gating.
 */

import { DEFAULT_SERVICE_URLS, migrateAudioDramaSettings, type AudioDramaSettings } from '@/config';
import {
    RAIN_SENTENCE,
    cleanCharacterNameFromVoiceProfile,
    estimateReferenceTextSeconds,
    getDeterministicVoiceSeed,
    getVoiceReferenceTextForCharacter,
    isValidVoiceRefPath,
    type AudioStoryLike,
    type ExtractedSpokenAndTags,
    type VoiceCastMember
} from '@/domain/audio';
import { resolveCharacter } from '@/domain/story';
import { fetchWithTimeout } from '@/services/http';
import { activateAudioCppWave, enqueueAudioCppTask } from './audiocppQueue';
import { sanitizeAudioBlob } from './codec';
import { logDrama3RequestDispatch } from './drama3RequestLog';
import { ensureSpeakerMasterVoice } from './masterVoices';
import type { TtsChunkInput } from './synthesizerTypes';

interface AudioCppBackendParams {
    chunk: TtsChunkInput;
    chunkIndex: number;
    totalChunks: number;
    backend: string;
    story: AudioStoryLike | null;
    settings: Partial<AudioDramaSettings> | Record<string, unknown>;
    effSettingsRec: Partial<AudioDramaSettings> & Record<string, unknown>;
    voiceDescription: string;
    speakerLabel: string;
    lineTag: string;
    synthStartTime: number;
    tagData: ExtractedSpokenAndTags;
    breezeSpokenText: string;
    spokenTextOnly: string;
    cleanText: string;
    signal: AbortSignal | null;
}

export async function synthesizeViaAudioCppBackend({
    chunk,
    chunkIndex,
    totalChunks,
    backend,
    story,
    settings,
    effSettingsRec,
    voiceDescription,
    speakerLabel,
    lineTag,
    synthStartTime,
    tagData,
    breezeSpokenText,
    spokenTextOnly,
    cleanText,
    signal
}: AudioCppBackendParams): Promise<string> {
    const effectiveSettings = migrateAudioDramaSettings(settings) as Partial<AudioDramaSettings> &
        Record<string, unknown>;
    let targetUrl = String(
        effectiveSettings.studioBridgeUrl ||
            effectiveSettings.audioCppUrl ||
            DEFAULT_SERVICE_URLS.audioStudioBridge
    ).trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
        targetUrl = 'http://' + targetUrl;
    }
    targetUrl = targetUrl.replace(/\/+$/, '');

    const modelId =
        backend === 'breeze'
            ? typeof effectiveSettings.breezeModelId === 'string' &&
              effectiveSettings.breezeModelId &&
              effectiveSettings.breezeModelId !== 'breeze_director'
                ? effectiveSettings.breezeModelId
                : 'breeze-tts'
            : chunk.model ||
              chunk.modelId ||
              (typeof effectiveSettings.breezeModelId === 'string' &&
              effectiveSettings.breezeModelId &&
              effectiveSettings.breezeModelId !== 'breeze_director'
                  ? effectiveSettings.breezeModelId
                  : 'breeze-tts');
    const castList = Array.isArray(story?.cast) ? story.cast : [];
    const matchedChar = resolveCharacter(speakerLabel, castList) as VoiceCastMember | null;

    const baseDesc = cleanCharacterNameFromVoiceProfile(voiceDescription, [
        speakerLabel,
        matchedChar?.name
    ]).replace(/\.+$/, '');
    const dirParts: string[] = [];
    if (chunk.emotion && chunk.emotion.trim()) {
        const cleanedEmo = chunk.emotion
            .trim()
            .replace(/^[[(*]+|[\])*]+$/g, '')
            .replace(/^(?:speaking style|speaking-style|style|tone|emotional delivery|delivery)\s*:\s*/i, '')
            .trim()
            .replace(/\.+$/, '');
        if (cleanedEmo) dirParts.push(cleanedEmo);
    }
    if (tagData && Array.isArray(tagData.actingDirections)) {
        for (const d of tagData.actingDirections) {
            const dt = String(d || '').trim().replace(/\.+$/, '');
            if (dt && !dirParts.some((p) => p.toLowerCase() === dt.toLowerCase())) {
                dirParts.push(dt);
            }
        }
    }
    const expressionText = dirParts.join(', ');

    let promptInstruction = baseDesc
        ? expressionText
            ? `${baseDesc}. speaking style: ${expressionText}.`
            : `${baseDesc}.`
        : expressionText
          ? `speaking style: ${expressionText}.`
          : '';
    if (promptInstruction.length > 2048) {
        promptInstruction = promptInstruction.substring(0, 2045).trim() + '...';
    }

    const enableSeed = effSettingsRec?.enableDeterministicSeed !== false;
    const speakerSeed = enableSeed ? getDeterministicVoiceSeed(speakerLabel, story) : undefined;
    const isDramaModel = /drama/i.test(String(modelId));
    const dramaRawText = String(chunk.drama3Text || tagData?.drama3Text || cleanText).trim();
    const finalInput = isDramaModel
        ? dramaRawText
        : (breezeSpokenText || spokenTextOnly || '').trim();

    const rawCppTemp = effSettingsRec?.audioCppTemperature;
    const effectiveTemp = isDramaModel
        ? typeof effectiveSettings.dramaAudioTemperature === 'number'
            ? effectiveSettings.dramaAudioTemperature
            : 1.0
        : typeof effectiveSettings.breezeAudioTemperature === 'number'
          ? effectiveSettings.breezeAudioTemperature
          : typeof rawCppTemp === 'number' && Number.isFinite(rawCppTemp)
            ? Math.max(0.1, Math.min(1.0, rawCppTemp))
            : 0.35;

    const wordCount = (finalInput.match(/\b\w+\b/g) || []).length || 1;
    const tokenCap = Math.min(2048, Math.max(64, Math.ceil(wordCount * 20) + 48));

    return enqueueAudioCppTask(async () => {
        if (signal?.aborted) {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            throw abortErr;
        }

        if (!isDramaModel) {
            await activateAudioCppWave(targetUrl, 1, signal, 30000);
        }

        let anchorRecord = null;
        try {
            anchorRecord = await ensureSpeakerMasterVoice(
                chunk.speakerObj || speakerLabel,
                story,
                effectiveSettings,
                targetUrl,
                signal
            );
        } catch (anchorErr) {
            console.warn(
                `[Audio Drama TTS] Master voice calibration error for "${speakerLabel}":`,
                anchorErr instanceof Error ? anchorErr.message : anchorErr
            );
        }

        const isAnchored = isValidVoiceRefPath(anchorRecord?.refPath);
        const refText =
            anchorRecord?.referenceText ||
            getVoiceReferenceTextForCharacter(chunk.speakerObj || speakerLabel, story) ||
            RAIN_SENTENCE;
        const dramaRefsJson =
            isDramaModel && isAnchored && anchorRecord
                ? JSON.stringify([
                      {
                          text: `<|speaker:0|> ${refText}`,
                          audio_path: String(anchorRecord.refPath).replace(/\\/g, '/')
                      }
                  ])
                : null;
        const dramaTopP =
            typeof effectiveSettings.dramaAudioTopP === 'number'
                ? effectiveSettings.dramaAudioTopP
                : 0.9;
        const dramaTopK =
            typeof effectiveSettings.dramaAudioTopK === 'number'
                ? effectiveSettings.dramaAudioTopK
                : 30;
        const payload = isDramaModel
            ? {
                  model: modelId,
                  task: isAnchored ? 'clon' : 'tts',
                  input: isAnchored ? `<|speaker:0|> ${finalInput}` : finalInput,
                  temperature: effectiveTemp,
                  top_p: dramaTopP,
                  top_k: dramaTopK,
                  max_tokens: tokenCap,
                  ...(speakerSeed !== undefined ? { seed: speakerSeed } : {}),
                  response_format: 'wav',
                  options: {
                      ...(dramaRefsJson ? { references: dramaRefsJson } : {}),
                      text_chunk_size: '4000',
                      max_tokens: String(tokenCap),
                      temperature: String(effectiveTemp),
                      top_p: String(dramaTopP),
                      top_k: String(dramaTopK)
                  }
              }
            : {
                  model: modelId,
                  task: isAnchored ? 'clone' : 'tts',
                  input: finalInput,
                  ...(isAnchored && anchorRecord
                      ? {
                            voice_ref: anchorRecord.refPath,
                            reference_text: refText
                        }
                      : {}),
                  instruct: promptInstruction,
                  max_tokens: tokenCap,
                  max_new_tokens: tokenCap,
                  ...(speakerSeed !== undefined ? { seed: speakerSeed } : {}),
                  temperature: effectiveTemp,
                  response_format: 'wav'
              };

        console.log(
            `[Audio Drama TTS] Dispatching ${lineTag} to Audio.cpp Studio [${modelId}] (${targetUrl}/v1/audio/speech) | Speaker: "${speakerLabel}" (Seed #${
                speakerSeed ?? 'none'
            }, Temp ${effectiveTemp}) [Acoustic Anchor: ${
                isAnchored
                    ? `LOCKED (Master, Ref ~${estimateReferenceTextSeconds(refText)}s)`
                    : 'UNLOCKED'
            }]${expressionText ? ` | Delivery: [${expressionText}]` : ''}\n` +
                `  -> Spoken Input (${finalInput.length} chars, ${wordCount} words): "${finalInput.substring(
                    0,
                    120
                )}${finalInput.length > 120 ? '...' : ''}"` +
                (isAnchored
                    ? `\n  -> Reference Text (${refText.length} chars): "${refText.substring(
                          0,
                          120
                      )}${refText.length > 120 ? '...' : ''}"`
                    : '')
        );

        if (isDramaModel) {
            let normAudioCppUrl = String(
                effectiveSettings.audioCppUrl || DEFAULT_SERVICE_URLS.audioCpp
            ).trim();
            if (!/^https?:\/\//i.test(normAudioCppUrl)) {
                normAudioCppUrl = 'http://' + normAudioCppUrl;
            }
            normAudioCppUrl = normAudioCppUrl.replace(/\/+$/, '');
            let normBridgeUrl = String(
                effectiveSettings.studioBridgeUrl || DEFAULT_SERVICE_URLS.audioStudioBridge
            ).trim();
            if (!/^https?:\/\//i.test(normBridgeUrl)) {
                normBridgeUrl = 'http://' + normBridgeUrl;
            }
            normBridgeUrl = normBridgeUrl.replace(/\/+$/, '');
            const singleRoute =
                targetUrl === normAudioCppUrl && targetUrl !== normBridgeUrl
                    ? 'direct_audiocpp'
                    : 'bridge';
            logDrama3RequestDispatch({
                source: 'single_line',
                route: singleRoute,
                endpoint: `${targetUrl}/v1/audio/speech`,
                chunk,
                chunkIndex,
                totalChunks,
                attempt: 1,
                wireBody: payload as Record<string, unknown>,
                singleSpeaker: speakerLabel,
                singleAnchor: anchorRecord
            });
        }

        let res: Response;
        const dynamicTimeoutMs = Math.min(90000, Math.max(30000, wordCount * 1200 + 10000));
        try {
            res = await fetchWithTimeout(
                `${targetUrl}/v1/audio/speech`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    ...(signal ? { signal } : {})
                },
                dynamicTimeoutMs
            );
        } catch (fetchErr) {
            if (signal?.aborted || (fetchErr instanceof Error && fetchErr.name === 'AbortError')) {
                throw fetchErr;
            }
            let errMsg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
            if (/failed to fetch|networkerror/i.test(errMsg)) {
                errMsg = `Could not reach Audio Studio Bridge or Audio.cpp at ${targetUrl}. Ensure 'Launch EllipsisProse.bat' or 'node audio-studio-bridge.js' is running.`;
            }
            throw new Error(errMsg, { cause: fetchErr });
        }

        if (!res.ok) {
            const errText = await res.text().catch(() => '');
            throw new Error(
                `Audio.cpp Hybrid Studio TTS error (${res.status}): ${errText || res.statusText}`
            );
        }

        const rawBlob = await res.blob();
        const sanitized = await sanitizeAudioBlob(rawBlob, wordCount);
        const finalBlob = sanitized.blob;

        const elapsedMs = Math.round(performance.now() - synthStartTime);
        console.log(
            `[Audio Drama TTS] Completed ${lineTag} (${speakerLabel}) in ${elapsedMs}ms — ready (${(
                finalBlob.size / 1024
            ).toFixed(1)} KB WAV).`
        );
        return URL.createObjectURL(finalBlob);
    }, targetUrl);
}
