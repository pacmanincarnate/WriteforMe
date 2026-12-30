/**
 * @module domain/audio/voiceProfileSynthesis
 * The voice of a cast member, written from their profile: age, gender and manner as the story tells
 * them (`voicePerson`), pitch and timbre so that the cast can be told apart.
 */

import { narratorVoiceProfile } from './voiceNarratorProfile';
import {
    isWrittenByTheApp,
    voiceAge,
    voiceGender,
    voiceManners,
    writtenVoice,
    type VoiceGender
} from './voicePerson';
import type { Manner } from './voicePersonWords';
import {
    AGE_DETAIL_POOLS,
    ANY_ADULT,
    LIGHT,
    OPEN_DELIVERY,
    OPEN_PACE,
    PITCH_POOLS,
    TIMBRES,
    WORN
} from './voiceProfilePools';
import { computeVoiceVarietyHash, isValidVoiceDesignProfile } from './voiceProfileValidation';
import type { AudioStoryLike, VoiceCastMember } from './voiceProfileTypes';

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const withArticle = (text: string) => `${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`;

/** A pitch that the profile names. A bass that somebody plays or catches is not one. */
function toldPitch(description: string, gender: VoiceGender): string | null {
    if (
        gender !== 'female' &&
        /\b(?:baritone|bass(?=\s+(?:voice|pitch|tone|register)))\b/i.test(description)
    ) {
        return 'deep baritone';
    }
    if (/\b(?:contralto|low-pitched|husky\s+low|(?:deep|low)\s+voice)\b/i.test(description)) {
        return gender === 'female' ? 'low contralto pitch' : 'deep low pitch';
    }
    if (gender !== 'male' && /\b(?:soprano|bright\s+high)\b/i.test(description)) {
        return 'high-pitched with resonance';
    }
    if (/\b(?:high-pitched|shrill|piercing\s+voice|high\s+voice)\b/i.test(description)) {
        return gender === 'male' ? 'high tenor pitch' : 'high pitch';
    }
    return null;
}

function toldTimbre(description: string): string | null {
    if (/\b(?:gravelly|raspy|rasping|gruff|rough\s+voice)\b/i.test(description))
        return 'gravelly and weathered';
    if (/\b(?:hoarse|smoky|husky)\b/i.test(description)) return 'smoky and slightly hoarse';
    if (/\b(?:breathy|whisper(?:y|ing))\b/i.test(description)) return 'soft and breathy';
    if (/\b(?:crisp|clipped)\b/i.test(description)) return 'crisp and articulate';
    if (/\b(?:velvety|silky|mellow)\b/i.test(description)) return 'rich with mellow undertones';
    return null;
}

const deliveryOf = (manner: Manner, second?: Manner) =>
    `${manner.delivery[0]} and ${second ? second.delivery[0] : manner.delivery[1]}`;

/** Whether a description says nothing else about the person than their profile does. */
export function voiceFitsProfile(description: string, person: VoiceCastMember, name: string): boolean {
    const says = (words: string) => description.toLowerCase().includes(words);
    const age = voiceAge(person, name);
    const [manner, second] = voiceManners(person);
    return (
        says(` ${voiceGender(person, name)} voice`) &&
        (age ? says(age.category) && says(age.detail) : !says('child') && !says('teenager')) &&
        (!manner || says(deliveryOf(manner, second)))
    );
}

/** Whether the app should write the voice of somebody nobody has heard yet, now that more is known. */
export function isVoiceOutdated(person: VoiceCastMember, name: string): boolean {
    const voice = String(person.vocal_cadence || '');
    return (
        !isValidVoiceDesignProfile(voice) ||
        (isWrittenByTheApp(voice) && !voiceFitsProfile(voice, person, name))
    );
}

/** Writes the voice that fits what the story says about a cast member, or about its narrator. */
export function synthesizeVoiceDesignProfile(
    charObj: VoiceCastMember | null | undefined,
    speakerName = '',
    storyContext: AudioStoryLike | null | undefined = null
): string {
    const name = String(charObj?.name || speakerName || 'Character').trim();
    if (!name || name.toLowerCase() === 'narrator') return narratorVoiceProfile(storyContext);

    const cast = [storyContext?.cast, storyContext?.characters].find(Array.isArray) || [];
    const place = cast.findIndex((member) => member?.name?.toLowerCase().trim() === name.toLowerCase());
    const hash = computeVoiceVarietyHash(
        `${name}::${charObj?.id || place}::${charObj?.role || ''}::${charObj?.corner_role || ''}`
    );
    const slot = place >= 0 ? place : hash % 7;
    const pick = <T>(pool: T[], step: number): T => pool[(hash + slot * step) % pool.length];

    const gender = voiceGender(charObj, name);
    const age = voiceAge(charObj, name) || pick(ANY_ADULT, 1);
    const ageDetail = age.detail || pick(AGE_DETAIL_POOLS[age.category], 1);
    const isGrown = age.category !== 'child' && age.category !== 'teenager';

    const aboutVoice = [writtenVoice(charObj), charObj?.summary, charObj?.appearance].join('\n');
    const pitch =
        (age.category !== 'child' && toldPitch(aboutVoice, gender)) ||
        pick(PITCH_POOLS[gender][age.category], 2);
    const isYoung = age.category !== 'middle-aged' && age.category !== 'elderly';
    const isLow = /\b(?:baritone|bass|low|contralto)\b/i.test(pitch);
    const timbres = TIMBRES.filter(
        (timbre) => !(isYoung && WORN.test(timbre)) && !(isLow && LIGHT.test(timbre))
    );
    const timbre = (isGrown && toldTimbre(aboutVoice)) || pick(timbres, 7);

    const [manner, second] = voiceManners(charObj);
    const delivery = manner ? deliveryOf(manner, second) : pick(OPEN_DELIVERY, 5);
    const pace = manner ? manner.pace : pick(OPEN_PACE, 3);

    const who = sentence(withArticle(`${age.category} ${gender} voice`));
    const pitched = withArticle(pitch.replace(/^high-pitched/i, 'high pitch'));
    return `${who}, ${ageDetail}, in ${pitched}, ${timbre}. ${sentence(pace)}, ${delivery} delivery.`;
}
