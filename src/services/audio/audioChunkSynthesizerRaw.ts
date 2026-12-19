/**
 * @module services/audio/audioChunkSynthesizerRaw
 * Core backend dispatcher for synthesizing a single Audio Drama turn or multi-character
 * Drama-3 segment into an Object URL across Audio.cpp, OpenRouter, Gemini, and Kokoro.
 */

import type { AudioDramaSettings } from '@/config';
import {
    cleanDialogueSpokenText,
    extractSpokenAndTags,
    getVoiceDescriptionForCharacter
} from '@/domain/audio';
import { synthesizeViaAudioCppBackend } from './audioCppTtsBackend';
import { synthesizeViaGeminiBackend, synthesizeViaOpenRouterBackend } from './cloudTtsBackends';
import { stitchAudioBlobsWithPause } from './codec';
import { synthesizeDrama3SegmentChunk } from './drama3SegmentSynthesizer';
import { synthesizeViaKokoroBackend } from './kokoroTtsBackend';
import type { SynthesizeChunkParams, TtsChunkInput } from './synthesizerTypes';
/**
 * Core backend dispatcher for synthesizing a single Audio Drama turn or multi-character
 * Drama-3 segment into an Object URL.
 */
export async function synthesizeAudioDramaChunkRaw({
    chunk,
    chunkIndex = 0,
    totalChunks = 1,
    backend = 'audiocpp',
    story = null,
    settings = {},
    mainApiKey = '',
    mainOpenRouterKey = '',
    kokoroWorkerRef = null,
    signal = null
}: SynthesizeChunkParams): Promise<string> {
    if (
        !chunk ||
        (!chunk.spokenText && !chunk.text && !(Array.isArray(chunk.turns) && chunk.turns.length > 0))
    ) {
        throw new Error('No spoken text provided for audio synthesis chunk.');
    }

    if (chunk.engine === 'drama3_multi' && Array.isArray(chunk.turns) && chunk.turns.length > 0) {
        if (backend === 'hybrid' || backend === 'drama3_lines' || backend === 'audiocpp') {
            return synthesizeDrama3SegmentChunk({
                chunk,
                chunkIndex,
                totalChunks,
                story,
                settings,
                signal
            });
        }
        if (chunk.turns.length > 1 && backend !== 'system') {
            const turnBlobs: Blob[] = [];
            for (let tIdx = 0; tIdx < chunk.turns.length; tIdx++) {
                if (signal?.aborted) {
                    const abortErr = new Error('Aborted');
                    abortErr.name = 'AbortError';
                    throw abortErr;
                }
                const t = chunk.turns[tIdx];
                const subChunk: TtsChunkInput = {
                    ...t,
                    speaker: String(t.speaker || 'Narrator'),
                    spokenText: String(t.cleanText || t.spokenText || t.text || ''),
                    rawSpoken: String(t.rawSpoken || t.drama3Text || t.text || ''),
                    breezeText: String(t.breezeText || t.cleanText || t.text || '')
                };
                const turnUrl = await synthesizeAudioDramaChunkRaw({
                    chunk: subChunk,
                    chunkIndex: tIdx,
                    totalChunks: chunk.turns.length,
                    backend,
                    story,
                    settings,
                    mainApiKey,
                    mainOpenRouterKey,
                    kokoroWorkerRef,
                    signal
                });
                try {
                    const resp = await fetch(turnUrl);
                    turnBlobs.push(await resp.blob());
                } finally {
                    try {
                        URL.revokeObjectURL(turnUrl);
                    } catch {
                        // Ignore revoke failure
                    }
                }
            }
            const stitched = await stitchAudioBlobsWithPause(turnBlobs, 0.15, -18.0);
            if (!stitched) throw new Error('Failed stitching multi-turn fallback audio.');
            return URL.createObjectURL(stitched);
        }
    }

    const synthStartTime = performance.now();
    const cleanText = String(chunk.spokenText || chunk.text || '').trim();
    const spokenTextOnly = cleanDialogueSpokenText(cleanText);
    const spokenWordCount = (spokenTextOnly.match(/\b\w+\b/g) || []).length || 1;
    const rawSourceText = String(chunk.rawSpoken || chunk.text || chunk.spokenText || cleanText);
    const tagData = extractSpokenAndTags(rawSourceText);
    const breezeSpokenText = String(chunk.breezeText || tagData?.breezeText || cleanText).trim();

    const isAudioCppOrBreeze =
        backend === 'hybrid' ||
        backend === 'drama3_lines' ||
        backend === 'audiocpp' ||
        backend === 'breeze';
    const hasSpeakableWords = Boolean(spokenTextOnly && /[a-zA-Z0-9]/.test(spokenTextOnly));
    const hasVocalEvents = Boolean(breezeSpokenText && /\([a-z\s]+\)/i.test(breezeSpokenText));

    if (!hasSpeakableWords && (!isAudioCppOrBreeze || !hasVocalEvents)) {
        throw new Error('Chunk contains no speakable words after stripping stage directions.');
    }

    const speakerLabel = chunk.speaker || 'Narrator';
    const voiceDescription = getVoiceDescriptionForCharacter(speakerLabel, story);
    const lineTag = `Line ${chunkIndex + 1}/${totalChunks}`;
    const effSettingsRec = settings as Partial<AudioDramaSettings> & Record<string, unknown>;

    // Backend 1: Audio.cpp (Breeze 2 Single-Line Previews / Expressive Narration / Drama-3 Previews)
    if (
        backend === 'hybrid' ||
        backend === 'drama3_lines' ||
        backend === 'audiocpp' ||
        backend === 'breeze'
    ) {
        return synthesizeViaAudioCppBackend({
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
        });
    }

    // Backend 2: OpenRouter (ElevenLabs v4 with inline tag & voice auto-mapping)
    if (backend === 'openrouter') {
        return synthesizeViaOpenRouterBackend({
            chunk,
            signal,
            mainOpenRouterKey,
            voiceDescription,
            speakerLabel,
            spokenTextOnly,
            spokenWordCount,
            effSettingsRec
        });
    }

    // Backend 3: Gemini API (Google 3.8 Flash TTS / Interactions endpoint)
    if (backend === 'gemini') {
        return synthesizeViaGeminiBackend({
            chunk,
            signal,
            mainApiKey,
            voiceDescription,
            speakerLabel,
            spokenTextOnly,
            spokenWordCount,
            effSettingsRec
        });
    }

    // Backend 4: In-Browser (Kokoro Neural Worker with Character Voice Mapping)
    if (backend === 'kokoro' || backend === 'browser') {
        return synthesizeViaKokoroBackend({
            chunk,
            kokoroWorkerRef,
            voiceDescription,
            speakerLabel,
            spokenTextOnly,
            spokenWordCount,
            signal
        });
    }

    if (backend === 'system') {
        throw new Error('System Voices use device speech synthesis directly for playback.');
    }

    throw new Error(`Unsupported Audio Drama TTS backend: "${backend}"`);
}
