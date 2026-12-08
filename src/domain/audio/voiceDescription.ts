/**
 * @module domain/audio/voiceDescription
 * Resolution of a speaker's canonical natural-language Studio Voice Design prompt from
 * cast dossiers, synthesizing deterministic profiles when none is stored.
 */

import { isCastFieldLocked } from '@/domain/cast';
import { resolveCastMemberForSpeaker } from './voiceReferenceText';
import { synthesizeVoiceDesignProfile } from './voiceProfileSynthesis';
import {
    cleanCharacterNameFromVoiceProfile,
    hasGenderRegisterContradiction,
    isLegacyBoilerplateVoiceProfile,
    isUsableVocalDescription,
    isValidVoiceDesignProfile
} from './voiceProfileValidation';
import type { AudioStoryLike, VoiceCastMember } from './voiceProfileTypes';

/** Resolves a speaker's canonical natural-language Studio Voice Design prompt. */
export function getVoiceDescriptionForCharacter(
    speakerName: VoiceCastMember | string | null | undefined,
    story: AudioStoryLike | null | undefined
): string {
    const passedObj =
        typeof speakerName === 'object' && speakerName !== null
            ? (speakerName as VoiceCastMember)
            : null;
    const cleanName = passedObj ? String(passedObj.name || '').trim() : String(speakerName || '').trim();

    if (!cleanName || cleanName.toLowerCase() === 'narrator') {
        const customNarrator = story?.narrator_vocal_cadence || '';
        const defaultGenericNarrator =
            'A calm, middle-aged male voice, with a measured pace, low pitch, and a deep, magnetic tone, suitable for audiobook and audio drama narration.';
        const isUserEditedNarrator = Boolean(story?.user_edited?.narrator_vocal_cadence);
        if (isUserEditedNarrator && customNarrator && String(customNarrator).trim().length > 0) {
            return cleanCharacterNameFromVoiceProfile(customNarrator, ['Narrator']);
        }
        const isUneditedDefault =
            (customNarrator === defaultGenericNarrator ||
                isLegacyBoilerplateVoiceProfile(customNarrator)) &&
            !isUserEditedNarrator;
        if (customNarrator && isUsableVocalDescription(customNarrator) && !isUneditedDefault) {
            return cleanCharacterNameFromVoiceProfile(customNarrator, ['Narrator']);
        }
        return synthesizeVoiceDesignProfile({ name: 'Narrator' }, 'Narrator', story);
    }

    const { found, castList } = resolveCastMemberForSpeaker(speakerName, story);

    let desc: string;
    if (found) {
        const foundIdx = castList.indexOf(found);
        const isUserEditedCadence = isCastFieldLocked(
            story,
            found,
            'vocal_cadence',
            foundIdx >= 0 ? foundIdx : undefined
        );
        const directUserCadence = cleanCharacterNameFromVoiceProfile(found.vocal_cadence || '', [
            cleanName,
            found.name
        ]);
        if (isUserEditedCadence && directUserCadence.length > 0) {
            desc = directUserCadence;
        } else {
            const cadenceCandidates = [
                found.vocal_cadence,
                typeof found.voice === 'string' ? found.voice : ''
            ].map((c) => cleanCharacterNameFromVoiceProfile(c || '', [cleanName, found.name]));
            const primaryUsable =
                isUsableVocalDescription(directUserCadence) &&
                !isLegacyBoilerplateVoiceProfile(directUserCadence) &&
                !hasGenderRegisterContradiction(directUserCadence)
                    ? directUserCadence
                    : '';
            const strippedCadence =
                primaryUsable ||
                cadenceCandidates.find(
                    (c) => isValidVoiceDesignProfile(c) && !hasGenderRegisterContradiction(c)
                ) ||
                cadenceCandidates.find(
                    (c) =>
                        isUsableVocalDescription(c) &&
                        !isLegacyBoilerplateVoiceProfile(c) &&
                        !hasGenderRegisterContradiction(c)
                ) ||
                '';
            if (isUsableVocalDescription(strippedCadence)) {
                const cleanCadence = strippedCadence
                    .replace(
                        /^An?\s+(?:middle-aged|elderly|young adult|teenager|child(?:\s+around\s+\d+\s+years\s+old)?)\s+(?:male|female|neutral)\s+voice\.\s*/i,
                        ''
                    )
                    .trim();
                const hasExplicitGender =
                    /\b(male|female|neutral|man|woman|boy|girl|androgynous|contralto|soprano|alto|mezzo|tenor|baritone|bass)\b/i.test(
                        cleanCadence
                    );
                const hasExplicitAge =
                    /\b(child|kid|teen|teenage|teenager|young|youthful|adult|middle-aged|elderly|old|aged|\d{1,2}s|\d{1,2}\s*years?\s+old|twenties|thirties|forties|fifties|sixties|seventies|eighties|nineties|late\s+twenties|early\s+twenties|mid-30s|mid-40s|mid-50s|mid-20s|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|twenty-[a-z]+|thirty|thirty-[a-z]+|forty|forty-[a-z]+|fifty|fifty-[a-z]+|sixty|sixty-[a-z]+|seventy|seventy-[a-z]+|eighty|eighty-[a-z]+|ninety|ninety-[a-z]+|age\s*:\s*\d{1,2})\b/i.test(
                        cleanCadence
                    );
                if (hasExplicitGender && hasExplicitAge) {
                    desc = cleanCadence;
                } else {
                    const synthesizedBase = synthesizeVoiceDesignProfile(
                        found,
                        found.name || cleanName,
                        story
                    );
                    const anchorMatch = synthesizedBase.match(
                        /(child|teenager|young adult|middle-aged|elderly)\s+(male|female|neutral)\s+voice/i
                    );
                    const leadArt = anchorMatch && /^[aeiou]/i.test(anchorMatch[1]) ? 'An' : 'A';
                    const genderAgePrefix = anchorMatch
                        ? `${leadArt} ${anchorMatch[1]} ${anchorMatch[2]} voice`
                        : 'A distinct character voice';
                    desc = `${genderAgePrefix}. ${cleanCadence}`;
                }
            } else {
                const safeChar: VoiceCastMember = { ...found };
                if (hasGenderRegisterContradiction(safeChar.vocal_cadence)) {
                    delete safeChar.vocal_cadence;
                }
                if (
                    typeof safeChar.voice === 'string' &&
                    hasGenderRegisterContradiction(safeChar.voice)
                ) {
                    delete safeChar.voice;
                }
                desc = synthesizeVoiceDesignProfile(safeChar, safeChar.name || cleanName, story);
            }
        }
    } else {
        const speakerObj = passedObj || { name: cleanName };
        desc = synthesizeVoiceDesignProfile(speakerObj, cleanName, story);
    }

    desc = cleanCharacterNameFromVoiceProfile(desc, [cleanName, found?.name]);
    if (desc.length > 2048) {
        desc = desc.substring(0, 2045).trim() + '...';
    }
    return desc.trim();
}
