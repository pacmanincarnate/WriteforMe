/**
 * @module views/cast/CharacterVoice
 * The Voice tab of the character reader: hear how someone sounds, and change it.
 */

import { Play, Square, VoiceDetails } from '@/components';
import { FIRST_AUDIO_CPP_TIER } from '@/config';
import { castVoiceOf, type AudioStoryLike, type VoiceCastMember } from '@/domain/audio';
import {
    useSpeakerVoice,
    useVoicesThatRead,
    type UseVoiceManagementResult,
    type VoiceActions
} from '@/hooks';

export type CastAudio = VoiceActions &
    Pick<
        UseVoiceManagementResult,
        'audioDramaSettings' | 'updateAudioDramaSetting' | 'commitVoiceEditUpdate' | 'isAuditioningVoice'
    >;

export interface CharacterVoiceProps {
    character: VoiceCastMember;
    index: number;
    story: AudioStoryLike;
    audio: CastAudio;
}

export function CharacterVoice({ character, index, story, audio }: CharacterVoiceProps) {
    const voice = castVoiceOf(character, story, index);
    const { reads } = useVoicesThatRead(audio.audioDramaSettings, audio.updateAudioDramaSetting);
    const isMadeForSpeaker = reads >= FIRST_AUDIO_CPP_TIER;
    const { isPlaying, togglePlay, changes } = useSpeakerVoice(voice, audio);
    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={togglePlay}
                    className="min-h-11 md:min-h-[2.5rem] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 bg-surface hover:bg-lift border border-edge-strong text-ink-900 cursor-pointer transition-colors"
                >
                    {isPlaying ? (
                        <Square size={13} aria-hidden="true" className="fill-current text-gold-ink" />
                    ) : (
                        <Play size={14} aria-hidden="true" className="fill-current text-gold-ink" />
                    )}
                    {isPlaying ? 'Stop' : 'Listen'}
                </button>
                {!isMadeForSpeaker && voice.kokoroVoice && (
                    <span className="text-sm text-ink-500">{voice.kokoroVoice} reads</span>
                )}
            </div>
            <VoiceDetails voice={voice} isMadeForSpeaker={isMadeForSpeaker} {...changes} />
        </div>
    );
}
