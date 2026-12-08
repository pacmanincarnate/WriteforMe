/**
 * @module services/audio/codec
 * Client-side WAV decoding, AudioBuffer VAD trimming/static cleanup, Float32 PCM
 * stitching with LUFS mastering, base64 conversion, and reusable Web Worker + main-thread
 * MP3 encoding via bundled `lamejs`.
 */

export type { AudioBufferWithFlags, SanitizeAudioResult } from './audioSampleUtils';
export {
    cleanAndTrimAudioBuffer,
    sanitizeAudioBlob,
    stitchAudioBlobsWithPause,
    trimTrailingAudioStatic
} from './audioSampleUtils';
export type { DecodedAudioResult } from './audioWavCodec';
export {
    decodeAudioBlobToSamples,
    decodeWavBlobDirect,
    encodeAudioBufferToWavBlob
} from './audioWavCodec';
export { base64AudioToBlob, blobToBase64 } from './audioBase64Codec';
export type { StudioWorkerTaskResponse } from './studioMasteringWorker';
export {
    encodeFloat32PcmToMp3Blob,
    encodePcmInMasteringWorker,
    ensureMp3AudioBlob,
    ensureStudioMasteringWorkerReady,
    getStudioMasteringWorker,
    postStudioWorkerTask
} from './studioMasteringWorker';
