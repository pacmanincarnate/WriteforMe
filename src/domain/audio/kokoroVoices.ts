/**
 * @module domain/audio/kokoroVoices
 * Which of Kokoro's ready-made voices reads each character. A character gets one that fits how they
 * sound and that nobody else in the cast has yet, and keeps it (`kokoro_voice`), so a book does not
 * change its voices half-way.
 */

import { KOKORO_VOICES } from '@/config';
import { getVoiceDescriptionForCharacter } from './voiceDescription';
import { mapCharacterToKokoroVoice } from './voiceIdentity';
import { resolveCastMemberForSpeaker } from './voiceReferenceText';
import type { AudioStoryLike, VoiceCastMember } from './voiceProfileTypes';

interface Reader {
    id: string;
    /** Words in a description that this voice is a good answer to. */
    suits: RegExp;
}

/** The best recordings first. George reads the narration, so nobody in the cast gets him. */
const READERS: Record<'am' | 'af' | 'bm' | 'bf', Reader[]> = {
    am: [
        { id: 'am_michael', suits: /\b(warm|friendly|gentle|kind)\b/ },
        { id: 'am_fenrir', suits: /\b(firm|commanding|stern|rough|harsh|gravelly)\b/ },
        { id: 'am_puck', suits: /\b(young|bright|playful|lively|fast)\b/ },
        { id: 'am_echo', suits: /\b(soft|quiet|calm|measured)\b/ },
        { id: 'am_onyx', suits: /\b(deep|low|resonant|baritone|bass)\b/ },
        { id: 'am_eric', suits: /\b(clear|precise|crisp|dry)\b/ },
        { id: 'am_liam', suits: /\b(boy|teenage|youthful|energetic)\b/ },
        { id: 'am_adam', suits: /\b(heavy|slow)\b/ }
    ],
    af: [
        { id: 'af_heart', suits: /\b(warm|friendly|gentle|kind)\b/ },
        { id: 'af_bella', suits: /\b(young|bright|playful|lively|energetic)\b/ },
        { id: 'af_nicole', suits: /\b(whisper\w*|hushed|breathy)\b/ },
        { id: 'af_aoede', suits: /\b(soft|quiet|calm|measured)\b/ },
        { id: 'af_kore', suits: /\b(firm|commanding|stern|clear|precise)\b/ },
        { id: 'af_sarah', suits: /\b(low|deep|slow|mature)\b/ },
        { id: 'af_nova', suits: /\b(crisp|dry|fast)\b/ },
        { id: 'af_alloy', suits: /\b(rough|harsh|gravelly)\b/ },
        { id: 'af_sky', suits: /\b(girl|teenage|youthful)\b/ },
        { id: 'af_jessica', suits: /\b(excitable|cheerful)\b/ },
        { id: 'af_river', suits: /\b(casual|flat)\b/ }
    ],
    bm: [
        { id: 'bm_fable', suits: /\b(warm|friendly|gentle|kind|young|bright|playful|lively)\b/ },
        { id: 'bm_lewis', suits: /\b(deep|low|resonant|slow|rough|gravelly|baritone)\b/ },
        { id: 'bm_daniel', suits: /\b(firm|commanding|stern|clear|precise|crisp)\b/ }
    ],
    bf: [
        { id: 'bf_emma', suits: /\b(warm|friendly|gentle|kind|mature)\b/ },
        { id: 'bf_isabella', suits: /\b(firm|commanding|stern|clear|precise|low)\b/ },
        { id: 'bf_alice', suits: /\b(crisp|dry|fast|posh)\b/ },
        { id: 'bf_lily', suits: /\b(young|bright|playful|lively|soft|quiet|girl)\b/ }
    ]
};

/** The voices of the right sex and accent, the best answer to the description first. */
export function kokoroVoicesThatFit(description: string, name: string): string[] {
    const text = description.toLowerCase();
    const isWoman = /\b(female|woman|girl)\b/.test(text)
        ? true
        : /\b(male|man|boy)\b/.test(text)
          ? false
          : /^.f_/.test(mapCharacterToKokoroVoice(description, name));
    const accent = /\b(british|uk|english|london|posh)\b/.test(text) ? 'b' : 'a';
    const readers = READERS[`${accent}${isWoman ? 'f' : 'm'}`];
    const answers = ({ suits }: Reader) => (suits.test(text) ? 0 : 1);
    return [...readers].sort((a, b) => answers(a) - answers(b)).map(({ id }) => id);
}

/** The voice a character keeps. None when theirs is of another sex or accent than they have by now. */
function keptVoice(member: VoiceCastMember, story: AudioStoryLike | null | undefined): string {
    const kept = String(member.kokoro_voice || '');
    if (!kept) return '';
    const [best] = kokoroVoicesThatFit(getVoiceDescriptionForCharacter(member, story), member.name || '');
    return best.slice(0, 2) === kept.slice(0, 2) ? kept : '';
}

/**
 * The cast with a voice for everyone, or null when all have theirs. In a story with recordings from
 * before voices were kept, each keeps the one those recordings have.
 */
export function castWithKokoroVoices(
    story: AudioStoryLike | null | undefined,
    hasRecordings: boolean
): VoiceCastMember[] | null {
    const cast = (story?.cast || []) as VoiceCastMember[];
    const voices = cast.map((member) => keptVoice(member, story));
    if (voices.every(Boolean)) return null;
    const keepsOldVoices = hasRecordings && !cast.some((member) => member.kokoro_voice);
    const readers = (voice: string) => voices.filter((other) => other === voice).length;
    cast.forEach((member, index) => {
        if (voices[index]) return;
        const description = getVoiceDescriptionForCharacter(member, story);
        voices[index] = keepsOldVoices
            ? mapCharacterToKokoroVoice(description, member.name || '')
            : kokoroVoicesThatFit(description, member.name || '').reduce((best, voice) =>
                  readers(voice) < readers(best) ? voice : best
              );
    });
    return cast.map((member, index) =>
        member.kokoro_voice === voices[index] ? member : { ...member, kokoro_voice: voices[index] }
    );
}

/** The Kokoro voice that reads this speaker. */
export function kokoroVoiceOf(
    speaker: VoiceCastMember | string,
    story: AudioStoryLike | null | undefined
): string {
    const { found, cleanName } = resolveCastMemberForSpeaker(speaker, story);
    return (
        (found && keptVoice(found, story)) ||
        mapCharacterToKokoroVoice(getVoiceDescriptionForCharacter(found || speaker, story), cleanName)
    );
}

/** What the voice is called on screen. */
export const kokoroVoiceName = (id: string): string =>
    KOKORO_VOICES.find((voice) => voice.id === id)?.shortName || '';
