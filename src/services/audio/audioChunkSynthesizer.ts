/**
 * @module services/audio/audioChunkSynthesizer
 * Public TTS synthesis entry point wrapped with pipeline stage activity telemetry.
 */

import { cleanDialogueSpokenText } from '@/domain/audio';
import { synthesizeAudioDramaChunkRaw } from './audioChunkSynthesizerRaw';
import { logAudioStageComplete, logAudioStageError, logAudioStageStart } from './logger';
import type { SynthesizeChunkParams } from './synthesizerTypes';
export async function synthesizeAudioDramaChunk(params: SynthesizeChunkParams): Promise<string> {
    const synthStartTime = performance.now();
    const { chunk, chunkIndex = 0, totalChunks = 1, backend = 'audiocpp' } = params || {};
    const speakerLabel = chunk?.speaker || 'Narrator';
    const cleanText = String(chunk?.spokenText || chunk?.text || '').trim();
    const spokenTextOnly = cleanDialogueSpokenText(cleanText);
    const isBreezeTarget =
        backend === 'breeze' || backend === 'audiocpp' || backend === 'hybrid';
    const displayPreview = isBreezeTarget && chunk?.breezeText ? chunk.breezeText : spokenTextOnly;

    logAudioStageStart(
        'chunk_synthesis',
        `[Running] Synthesizing Chunk ${chunkIndex + 1}/${totalChunks} (${speakerLabel}) via ${backend}`,
        {
            chunkIndex: chunkIndex + 1,
            totalChunks,
            speaker: speakerLabel,
            backend,
            preview: displayPreview.slice(0, 70) + (displayPreview.length > 70 ? '...' : '')
        }
    );

    try {
        const url = await synthesizeAudioDramaChunkRaw(params);
        const durationSec = ((performance.now() - synthStartTime) / 1000).toFixed(2);
        logAudioStageComplete(
            'chunk_synthesis',
            `[Completed] Synthesized Chunk ${chunkIndex + 1}/${totalChunks} (${speakerLabel}) via ${backend} in ${durationSec}s`,
            {
                chunkIndex: chunkIndex + 1,
                totalChunks,
                speaker: speakerLabel,
                backend,
                durationSec
            }
        );
        return url;
    } catch (err) {
        const durationSec = ((performance.now() - synthStartTime) / 1000).toFixed(2);
        logAudioStageError(
            'chunk_synthesis',
            `[Failed] Synthesis Error on Chunk ${chunkIndex + 1}/${totalChunks} (${speakerLabel}) via ${backend}`,
            err,
            {
                chunkIndex: chunkIndex + 1,
                totalChunks,
                speaker: speakerLabel,
                backend,
                durationSec
            }
        );
        throw err;
    }
}
