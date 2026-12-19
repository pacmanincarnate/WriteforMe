/**
 * @module domain/audio/voiceIdentity
 * Deterministic voice seeds, backend voice mappers (ElevenLabs/Gemini/Kokoro/AudioCpp),
 * speaker identity resolution, and master-voice/signature hashing.
 */

import { migrateAudioDramaSettings, type AudioDramaSettings } from '@/config';
import { parseAudioDramaScript } from './scriptParser';
import { getVoiceDescriptionForCharacter } from './voiceDescription';
import { getLiveStoryForAudio } from './voiceSession';
import {
    BREEZE_MASTER_GUIDANCE_SCALE,
    RAIN_SENTENCE
} from './voiceProfileTypes';
import type {
    AudioStoryLike,
    MasterVoiceRecordLike,
    SpeakerVoiceIdentity,
    VoiceCastMember
} from './voiceProfileTypes';
import {
    cleanCharacterNameFromVoiceProfile,
    computeVoiceVarietyHash
} from './voiceProfileValidation';
import {
    getVoiceReferenceTextForCharacter,
    isValidVoiceRefPath,
    resolveCastMemberForSpeaker
} from './voiceReferenceText';

/** Returns a deterministic positive 31-bit voice seed for Narrator or cast member. */
export function getDeterministicVoiceSeed(
    speakerName: VoiceCastMember | string | null | undefined,
    story: AudioStoryLike | null | undefined
): number {
    const passedObj =
        typeof speakerName === 'object' && speakerName !== null
            ? (speakerName as VoiceCastMember)
            : null;
    const cleanName = passedObj ? String(passedObj.name || '').trim() : String(speakerName || '').trim();

    if (!cleanName || cleanName.toLowerCase() === 'narrator') {
        if (story && typeof story.narrator_voice_seed === 'number' && Number.isFinite(story.narrator_voice_seed)) {
            return Math.floor(Math.abs(story.narrator_voice_seed)) % 2147483647 || 424242;
        }
        return 718281;
    }

    const { found } = resolveCastMemberForSpeaker(speakerName, story);

    if (found && typeof found.voice_seed === 'number' && Number.isFinite(found.voice_seed)) {
        return Math.floor(Math.abs(found.voice_seed)) % 2147483647 || 101010;
    }

    if (passedObj && typeof passedObj.voice_seed === 'number' && Number.isFinite(passedObj.voice_seed)) {
        return Math.floor(Math.abs(passedObj.voice_seed)) % 2147483647 || 101010;
    }

    const canonicalName = String(found?.name || cleanName)
        .replace(
            /^(?:Dr\.|Mr\.|Mrs\.|Ms\.|Miss|Capt\.|Captain|Det\.|Detective|Cmdr\.|Commander|Prof\.|Professor|Lord|Lady|Sir|Dame)\s+/i,
            ''
        )
        .trim()
        .toLowerCase();

    let hash = 2166136261;
    for (let i = 0; i < canonicalName.length; i++) {
        hash ^= canonicalName.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    const positiveHash = Math.abs(hash >>> 0) % 2147483647;
    return positiveHash === 0 ? 123456 : positiveHash;
}

/** Automatically maps a character's voice description to ElevenLabs standard voice IDs. */
export function mapCharacterToElevenLabsVoice(voiceDesc: string, charName: string): string {
    const text = `${charName || ''} ${voiceDesc || ''}`.toLowerCase();

    if (charName && charName.toLowerCase() === 'narrator') {
        return 'george';
    }

    const isFemale =
        /\b(female|woman|girl|mother|sister|her|she|lady|daughter|queen|matron|actress)\b/i.test(
            text
        );
    const isElder = /\b(old|elder|grandfather|grandmother|aged|weathered|ancient|veteran|retired)\b/i.test(text);
    const isYoung = /\b(young|teen|youth|student|boy|girl|child|kid|adolescent)\b/i.test(text);
    const isDeepCommanding =
        /\b(deep|commanding|raspy|gravelly|authoritative|harsh|intense|growl|baritone|bass)\b/i.test(
            text
        );
    const isBritish = /\b(british|uk|english|london|aristocratic|posh)\b/i.test(text);

    if (isFemale) {
        if (isBritish) return isYoung ? 'alice' : 'lily';
        if (isYoung) return 'bella';
        if (isDeepCommanding) return 'alice';
        if (/\b(playful|witty|quirky)\b/i.test(text)) return 'jessica';
        return 'sarah';
    }
    if (isElder) return isBritish ? 'roger' : 'bill';
    if (isBritish) return isDeepCommanding ? 'daniel' : 'harry';
    if (isDeepCommanding) return 'adam';
    if (isYoung) return 'liam';
    if (/\b(cinematic|trailer|epic)\b/i.test(text)) return 'brian';
    if (/\b(charming|friendly|casual)\b/i.test(text)) return 'chris';
    return 'adam';
}

/** Automatically maps a character's voice description to Gemini 30 prebuilt studio voices. */
export function mapCharacterToGeminiVoice(voiceDesc: string, charName: string): string {
    const text = `${charName || ''} ${voiceDesc || ''}`.toLowerCase();

    if (charName && charName.toLowerCase() === 'narrator') {
        return 'Charon';
    }

    const isFemale = /\b(female|woman|girl|mother|sister|her|she|lady|daughter|queen|matron)\b/i.test(text);
    const isDeepOrFirm = /\b(deep|commanding|firm|authoritative|gravelly|baritone|stern)\b/i.test(text);
    const isUpbeat = /\b(upbeat|cheerful|fast|excitable|young|playful|bright)\b/i.test(text);

    if (isFemale) {
        if (isDeepOrFirm) return 'Kore';
        if (isUpbeat) return 'Zephyr';
        if (/\b(soft|gentle|quiet)\b/i.test(text)) return 'Achernar';
        if (/\b(smooth|warm)\b/i.test(text)) return 'Sulafat';
        return 'Aoede';
    }
    if (isDeepOrFirm) return 'Orus';
    if (/\b(gravelly|rough|harsh)\b/i.test(text)) return 'Algenib';
    if (isUpbeat) return 'Fenrir';
    if (/\b(calm|casual|friendly)\b/i.test(text)) return 'Achird';
    return 'Puck';
}

/** Automatically maps a character's voice description to Kokoro-82M ONNX voices. */
export function mapCharacterToKokoroVoice(voiceDesc: string, charName: string): string {
    const text = `${charName || ''} ${voiceDesc || ''}`.toLowerCase();

    if (charName && charName.toLowerCase() === 'narrator') {
        return 'bm_george';
    }

    const isFemale = /\b(female|woman|girl|mother|sister|her|she|lady|daughter)\b/i.test(text);
    const isBritish = /\b(british|uk|english|london|posh)\b/i.test(text);

    if (isFemale) {
        if (isBritish) return 'bf_alice';
        if (/\b(whisper|soft|quiet)\b/i.test(text)) return 'af_nicole';
        if (/\b(bright|youthful|energetic)\b/i.test(text)) return 'af_bella';
        return 'af_heart';
    }
    if (isBritish) return 'bm_daniel';
    if (/\b(deep|resonant|commanding)\b/i.test(text)) return 'am_adam';
    if (/\b(warm|friendly|casual)\b/i.test(text)) return 'am_michael';
    return 'am_adam';
}

/** Automatically maps character traits to local Audio.cpp voice presets. */
export function mapCharacterToAudioCppVoice(voiceDesc: string, charName: string): string {
    const text = `${charName || ''} ${voiceDesc || ''}`.toLowerCase();

    if (/^(demo_[12]_man|demo_[34]_woman)$/i.test((voiceDesc || '').trim())) {
        return (voiceDesc || '').trim();
    }

    if (charName && charName.toLowerCase() === 'narrator') {
        return 'demo_1_man';
    }

    const isFemale = /\b(female|woman|girl|mother|sister|her|she|lady|daughter|soprano)\b/i.test(text);

    if (isFemale) {
        if (/\b(bright|youthful|energetic|fast|lively)\b/i.test(text)) return 'demo_4_woman';
        return 'demo_3_woman';
    }
    if (/\b(casual|secondary|young|friendly)\b/i.test(text)) return 'demo_2_man';
    return 'demo_1_man';
}

/**
 * Resolves a speaker's canonical key, voice prompt, deterministic seed, personalized referenceText,
 * and deterministic signature hash from the freshest available story state.
 */
export function resolveSpeakerVoiceIdentity(
    speakerKey: VoiceCastMember | string | null | undefined,
    story: AudioStoryLike | null | undefined,
    settings: Partial<AudioDramaSettings> | Record<string, unknown> = {}
): SpeakerVoiceIdentity {
    const liveStory = getLiveStoryForAudio(story);
    const passedObj =
        typeof speakerKey === 'object' && speakerKey !== null ? (speakerKey as VoiceCastMember) : null;
    const rawSpk = String(passedObj ? passedObj.name || 'Narrator' : speakerKey || 'Narrator').trim();
    const isNarrator = !rawSpk || rawSpk.toUpperCase() === 'NARRATOR';
    const storyId = String(liveStory?.id || liveStory?.title || 'story').replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
    );

    const effectiveSettings = migrateAudioDramaSettings(settings);

    const matchedChar = isNarrator
        ? null
        : resolveCastMemberForSpeaker(passedObj || rawSpk, liveStory).found;

    const normalizedSpk = isNarrator
        ? 'NARRATOR'
        : String(matchedChar?.name || rawSpk).trim() || rawSpk;
    const masterKey = `${storyId}_${normalizedSpk}_master`;

    const voiceDesc = getVoiceDescriptionForCharacter(matchedChar || normalizedSpk, liveStory);
    const cleanDesc = cleanCharacterNameFromVoiceProfile(voiceDesc, [
        normalizedSpk,
        rawSpk,
        matchedChar?.name
    ]).replace(/\.+$/, '');

    const promptInstruction = isNarrator
        ? cleanDesc
            ? `${cleanDesc}.`
            : 'A calm, clear, evocative adult narrator with warm resonance and steady pacing.'
        : cleanDesc
          ? `${cleanDesc}.`
          : 'A clear, distinctive, natural adult character voice.';

    const baseSeed = getDeterministicVoiceSeed(matchedChar || normalizedSpk, liveStory);
    const guidanceScale = BREEZE_MASTER_GUIDANCE_SCALE;
    const expectedReferenceText =
        getVoiceReferenceTextForCharacter(matchedChar || normalizedSpk, liveStory) || RAIN_SENTENCE;
    const sigHash = computeVoiceVarietyHash(
        `${promptInstruction}|${baseSeed}|${expectedReferenceText}|cfg=${guidanceScale}`
    ).toString(36);
    const uploadKey = `${masterKey}_${sigHash}`;

    return {
        liveStory,
        storyId,
        rawSpk,
        normalizedSpk,
        isNarrator,
        matchedChar,
        masterKey,
        promptInstruction,
        baseSeed,
        guidanceScale,
        expectedReferenceText,
        sigHash,
        uploadKey,
        effectiveSettings
    };
}

/** Verifies whether a cached Master Voice WAV record still matches the resolved speaker identity. */
export function isMasterVoiceRecordMatching(
    cachedRecord: MasterVoiceRecordLike | null | undefined,
    identity: SpeakerVoiceIdentity,
    settings: Partial<AudioDramaSettings> | Record<string, unknown> = {}
): boolean {
    if (!cachedRecord || !cachedRecord.refPath || !isValidVoiceRefPath(cachedRecord.refPath)) {
        return false;
    }
    if (
        (settings as Record<string, unknown>)?.forceRecalibrate ||
        (identity?.effectiveSettings as Record<string, unknown>)?.forceRecalibrate
    ) {
        return false;
    }
    return (
        cachedRecord.promptInstruction === identity.promptInstruction &&
        cachedRecord.seed === identity.baseSeed &&
        (cachedRecord.referenceText || RAIN_SENTENCE) === identity.expectedReferenceText &&
        cachedRecord.signatureHash === identity.sigHash
    );
}

/** Computes a combined signature hash across a list of speakers for audio cache invalidation. */
export function computeSpeakersVoiceSignatureHash(
    speakersList: Array<VoiceCastMember | string> | null | undefined,
    story: AudioStoryLike | null | undefined,
    settings: Partial<AudioDramaSettings> | Record<string, unknown> = {}
): string {
    const liveStory = getLiveStoryForAudio(story);
    const list =
        Array.isArray(speakersList) && speakersList.length > 0 ? speakersList : ['NARRATOR'];
    const bySpeaker = new Map<string, string>();
    for (const spk of list) {
        if (!spk) continue;
        const id = resolveSpeakerVoiceIdentity(spk, liveStory, settings);
        if (!bySpeaker.has(id.normalizedSpk)) {
            bySpeaker.set(id.normalizedSpk, id.sigHash);
        }
    }
    if (bySpeaker.size === 0) {
        const nar = resolveSpeakerVoiceIdentity('NARRATOR', liveStory, settings);
        bySpeaker.set(nar.normalizedSpk, nar.sigHash);
    }
    const canonical = Array.from(bySpeaker.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([spk, hash]) => `${spk}:${hash}`)
        .join('|');
    return computeVoiceVarietyHash(canonical).toString(36);
}

/** Computes a scene-level cast voice signature hash covering Narrator and every speaker in the scene. */
export function computeSceneVoiceSignatureHash(
    proseText: unknown,
    story: AudioStoryLike | null | undefined,
    settings: Partial<AudioDramaSettings> | Record<string, unknown> = {}
): string {
    const speakers: string[] = ['NARRATOR'];
    const text = String(proseText || '').trim();
    if (text) {
        try {
            const parsed = parseAudioDramaScript(text, { raw: true, collapseNarrator: false });
            if (Array.isArray(parsed)) {
                for (const ch of parsed) {
                    const rec = ch as Record<string, unknown>;
                    const spk = String(rec?.speakerKey || ch?.speaker || '').trim();
                    if (spk) speakers.push(spk);
                }
            }
        } catch {
            // Fall back to NARRATOR signature on malformed scene input
        }
    }
    return computeSpeakersVoiceSignatureHash(speakers, story, settings);
}
