/**
 * @module hooks/useSpeakerVoice
 * One speaker's voice with the ways to hear and to change it, for every page that shows one. The
 * narrator is a speaker too, kept with the story and not with the cast.
 */

import { NARRATOR, type CastVoice, type VoiceCastMember } from '@/domain/audio';
import { useVoiceTrials } from './useVoiceTrials';
import type { UseVoiceManagementResult } from './voiceManagementTypes';

export type VoiceActions = Pick<
    UseVoiceManagementResult,
    | 'auditioningTarget'
    | 'stopAllAudioPlayback'
    | 'testAuditionCharacterVoice'
    | 'handleSetVoiceSeed'
    | 'handleEditNarratorVoiceProfile'
    | 'handleEditNarratorReferenceText'
    | 'handleResetNarratorReferenceText'
    | 'handleEditNarratorSeed'
    | 'handleEditCharacterVoiceProfile'
    | 'handleEditCharacterReferenceText'
    | 'handleResetCharacterReferenceText'
    | 'handleEditCharacterSeed'
>;

export interface UseSpeakerVoiceResult {
    isPlaying: boolean;
    togglePlay: () => void;
    /** What `VoiceDetails` calls to change it. */
    changes: {
        onEditDescription: () => void;
        /** Shows the voice the profile gives, to save or leave. Null when it is the one they have. */
        onMatchProfile: (() => void) | null;
        onEditSample: () => void;
        onResetSample: () => void;
        onEditSeed: () => void;
        onTryAnother: () => void;
        onGoBack: (() => void) | null;
    };
}

export function useSpeakerVoice(voice: CastVoice, actions: VoiceActions): UseSpeakerVoiceResult {
    const speaker = voice.speaker;
    const member = speaker === NARRATOR ? null : (speaker as VoiceCastMember);
    const suggestion = voice.descriptionFromProfile;
    const isPlaying = actions.auditioningTarget === voice.name;
    const play = () => void actions.testAuditionCharacterVoice(speaker);
    const { tryAnother, goBack } = useVoiceTrials({
        seed: voice.seed,
        setSeed: (seed) => actions.handleSetVoiceSeed(speaker, seed),
        play
    });
    return {
        isPlaying,
        togglePlay: isPlaying ? actions.stopAllAudioPlayback : play,
        changes: {
            onEditDescription: () =>
                member
                    ? actions.handleEditCharacterVoiceProfile(member)
                    : actions.handleEditNarratorVoiceProfile(),
            onMatchProfile:
                member && suggestion
                    ? () => actions.handleEditCharacterVoiceProfile(member, suggestion)
                    : null,
            onEditSample: () =>
                member
                    ? actions.handleEditCharacterReferenceText(member)
                    : actions.handleEditNarratorReferenceText(),
            onResetSample: () =>
                member
                    ? actions.handleResetCharacterReferenceText(member)
                    : actions.handleResetNarratorReferenceText(),
            onEditSeed: () =>
                member ? actions.handleEditCharacterSeed(member) : actions.handleEditNarratorSeed(),
            onTryAnother: tryAnother,
            onGoBack: goBack
        }
    };
}
