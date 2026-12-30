/**
 * @module domain/audio/castVoices
 * The voice of each speaker of a story, as a list an author can go through: how it sounds, what its
 * sample says, and its seed.
 */

import { isCastFieldLocked } from '@/domain/cast';
import { getVoiceDescriptionForCharacter } from './voiceDescription';
import { kokoroVoiceName, kokoroVoiceOf } from './kokoroVoices';
import { getDeterministicVoiceSeed } from './voiceIdentity';
import { synthesizeVoiceDesignProfile, voiceFitsProfile } from './voiceProfileSynthesis';
import { getVoiceReferenceTextForCharacter } from './voiceReferenceText';
import { RAIN_SENTENCE, type AudioStoryLike, type VoiceCastMember } from './voiceProfileTypes';

export const NARRATOR = 'Narrator';

export interface CastVoice {
    /** The cast member, or `NARRATOR`. */
    speaker: VoiceCastMember | typeof NARRATOR;
    name: string;
    description: string;
    /**
     * What their profile gives, when the description says something else. Null for the narrator, and
     * for a description the author wrote.
     */
    descriptionFromProfile: string | null;
    /** The same description, sample and seed always make the same voice. */
    seed: number;
    /** What the voice reads for its sample. Its recording is what the lines are spoken after. */
    sample: string;
    /** The author wrote the sample, or it is not the one that would be used without them. */
    canResetSample: boolean;
    /** The voice of Kokoro that reads for them. */
    kokoroVoice: string;
}

/** Older stories can have the description itself as the sample: the voice then reads that aloud. */
const saysTheSame = (a: string, b: string): boolean => {
    const plain = (text: string) =>
        text
            .trim()
            .replace(/[.!?]+$/, '')
            .toLowerCase();
    return Boolean(a.trim()) && plain(a) === plain(b);
};

/** An earlier version of the app, or an earlier profile, can have written another voice. */
function descriptionFromProfile(
    member: VoiceCastMember,
    name: string,
    story: AudioStoryLike | null | undefined,
    description: string
): string | null {
    const profile = { ...member, vocal_cadence: '' };
    return voiceFitsProfile(description, profile, name)
        ? null
        : synthesizeVoiceDesignProfile(profile, name, story);
}

export function castVoiceOf(
    speaker: VoiceCastMember | typeof NARRATOR,
    story: AudioStoryLike | null | undefined,
    index?: number
): CastVoice {
    const isNarrator = speaker === NARRATOR;
    const name = isNarrator ? NARRATOR : speaker.name || `Character ${(index ?? 0) + 1}`;
    const description = getVoiceDescriptionForCharacter(speaker, story);
    const sample = getVoiceReferenceTextForCharacter(speaker, story);
    const isWrittenByAuthor = (field: 'vocal_cadence' | 'reference_text') =>
        !isNarrator &&
        isCastFieldLocked(story as Parameters<typeof isCastFieldLocked>[0], speaker, field, index);
    return {
        speaker,
        name,
        description,
        descriptionFromProfile:
            isNarrator || isWrittenByAuthor('vocal_cadence')
                ? null
                : descriptionFromProfile(speaker, name, story, description),
        seed: getDeterministicVoiceSeed(speaker, story),
        sample,
        canResetSample:
            saysTheSame(sample, description) ||
            (isNarrator ? sample !== RAIN_SENTENCE : isWrittenByAuthor('reference_text')),
        kokoroVoice: kokoroVoiceName(kokoroVoiceOf(speaker, story))
    };
}

/** The narrator first, then the cast in its order. */
export function castVoices(story: AudioStoryLike | null | undefined): CastVoice[] {
    const cast = (story?.cast?.length ? story.cast : story?.characters || []) as VoiceCastMember[];
    return [castVoiceOf(NARRATOR, story), ...cast.map((member, index) => castVoiceOf(member, story, index))];
}
