/**
 * @module services/audio/synthesizer
 * Multi-backend Audio Drama TTS synthesizer routing across Audio.cpp (Breeze 2 &
 * Fish Drama-3), OpenRouter (ElevenLabs v4), Gemini 3.8 Flash TTS, and Kokoro Web Worker.
 */

export type {
    SynthesizeChunkParams,
    SynthesizeDrama3SegmentParams,
    TtsChunkInput
} from './synthesizerTypes';
export { hashLiveSegmentSig, synthesizeDrama3SegmentChunk } from './drama3SegmentSynthesizer';
export { synthesizeAudioDramaChunk } from './audioChunkSynthesizer';
export { synthesizeAudioDramaChunkRaw } from './audioChunkSynthesizerRaw';
