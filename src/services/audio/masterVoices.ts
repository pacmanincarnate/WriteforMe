/**
 * @module services/audio/masterVoices
 * Master Identity Voice calibration (Wave 1 Breeze 2), cached WAV verification against
 * the local Audio Studio Bridge, Drama-3 multi-speaker payload assembly, and
 * non-destructive cast voice registration.
 */

export type {
    Drama3ChunkInput,
    Drama3HttpBody,
    Drama3Payload,
    Drama3ReferenceEntry,
    MasterVoiceRecord
} from './masterVoiceTypes';
export {
    findSpeakerAnchor,
    getCachedSpeakerMasterVoice,
    resolveSpeakersMasterMap
} from './masterVoiceCache';
export { buildDrama3Payload, toDrama3HttpBody } from './drama3RequestBuilder';
export { ensureAudioDramaVoicesRegistered } from './masterVoiceCastRegistration';
export { ensureSpeakerMasterVoice } from './masterVoiceSynthesizer';
