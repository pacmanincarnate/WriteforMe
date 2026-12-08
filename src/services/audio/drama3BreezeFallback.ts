/**
 * @module services/audio/drama3BreezeFallback
 * Per-turn Breeze 2 Wave 1 fallback for Live Reader Drama-3 segments: synthesizes each
 * turn against its cached master anchor (clone or tts) and stitches the turn blobs.
 */

import {
    RAIN_SENTENCE,
    getDeterministicVoiceSeed,
    isValidVoiceRefPath,
    type AudioStoryLike,
    type MasterVoiceRecordLike
} from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { stitchAudioBlobsWithPause } from './codec';
import type { TtsChunkInput } from './synthesizerTypes';

interface Drama3BreezeFallbackParams {
    turns: Array<Record<string, unknown>>;
    anchorsMap: Map<string, MasterVoiceRecordLike>;
    bridgeUrl: string;
    audioCppUrl: string;
    breezeModelId: string;
    story: AudioStoryLike | null | undefined;
    signal: AbortSignal | null;
    activateBridgeWave: (waveNum: number, timeoutMs?: number) => Promise<boolean>;
    chunk: TtsChunkInput;
}

export async function synthesizeBreeze2FallbackTurns({
    turns,
    anchorsMap,
    bridgeUrl,
    audioCppUrl,
    breezeModelId,
    story,
    signal,
    activateBridgeWave,
    chunk
}: Drama3BreezeFallbackParams): Promise<string | null> {
    await activateBridgeWave(1, 30000);
    const turnBlobs: Blob[] = [];
    for (const turn of turns) {
        if (signal?.aborted) {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            throw abortErr;
        }
        const spk = String(turn.speakerKey || turn.speaker || 'NARRATOR');
        const anchor = anchorsMap.get(spk + '_master') || anchorsMap.get(spk);
        const turnText = String(
            turn.breezeText || turn.spokenText || turn.cleanText || turn.text || ''
        );
        const isRefValid = isValidVoiceRefPath(anchor?.refPath);
        const turnDirs = turn.actingDirections as string[] | undefined;
        const turnStyle =
            Array.isArray(turnDirs) && turnDirs.length > 0
                ? `Speaking style: ${turnDirs.join(', ')}.`
                : 'Speak clearly and naturally.';
        const turnPayload = {
            model: breezeModelId,
            task: isRefValid ? 'clone' : 'tts',
            input: turnText,
            ...(isRefValid && anchor
                ? {
                      voice_ref: anchor.refPath,
                      reference_text: anchor.referenceText || RAIN_SENTENCE
                  }
                : {}),
            instruct: turnStyle,
            temperature: 0.35,
            seed: getDeterministicVoiceSeed(spk, story) || chunk.baseSeed || 42,
            response_format: 'wav'
        };
        const turnInit: RequestInit = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(turnPayload),
            ...(signal ? { signal } : {})
        };
        let tRes = await fetchWithTimeout(
            `${bridgeUrl}/v1/audio/speech`,
            turnInit,
            45000
        ).catch(() => null);
        if (!tRes || tRes.status === 502 || tRes.status === 404) {
            tRes = await fetchWithTimeout(
                `${audioCppUrl}/v1/audio/speech`,
                turnInit,
                45000
            ).catch(() => null);
        }
        if (tRes && tRes.ok) {
            turnBlobs.push(await tRes.blob());
        }
    }
    if (turnBlobs.length > 0) {
        const stitched = await stitchAudioBlobsWithPause(turnBlobs, 0.15, -18.0);
        if (stitched) return URL.createObjectURL(stitched);
    }
    return null;
}
