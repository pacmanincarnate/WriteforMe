/**
 * @module views/settings/SettingsStoryVoices
 * The voice of each speaker of the open story: play it, and open it to change how it sounds.
 */

import { FoldRow, Play, SettingGroup, Square, VoiceDetails } from '@/components';
import { FIRST_AUDIO_CPP_TIER } from '@/config';
import { NARRATOR, castVoices, type AudioStoryLike, type CastVoice } from '@/domain/audio';
import { useSpeakerVoice } from '@/hooks';
import type { SettingsAudioTabProps } from './settingsTypes';

const PLAY =
    'shrink-0 w-11 h-11 md:w-9 md:h-9 -ml-3.5 md:-ml-2 rounded-full flex items-center justify-center text-gold-ink hover:bg-lift transition-colors cursor-pointer';
const DELETE =
    'min-h-11 md:min-h-[2.375rem] -ml-3 px-3 rounded-xl text-xs font-bold text-blush-700 hover:bg-blush-tint transition-colors cursor-pointer';

type Props = SettingsAudioTabProps & {
    /** The tier of the voices that read right now, which can be others than the chosen ones. */
    reads: number;
};

function SpeakerRow({ settings, voice }: { settings: Props; voice: CastVoice }) {
    const isMadeForSpeaker = settings.reads >= FIRST_AUDIO_CPP_TIER;
    const { isPlaying, togglePlay, changes } = useSpeakerVoice(voice, settings);
    return (
        <FoldRow
            action={
                <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={
                        isPlaying ? `Stop the voice of ${voice.name}` : `Play the voice of ${voice.name}`
                    }
                    className={PLAY}
                >
                    {isPlaying ? (
                        <Square size={14} aria-hidden="true" className="fill-current" />
                    ) : (
                        <Play size={16} aria-hidden="true" />
                    )}
                </button>
            }
            heading={
                <span className="flex items-baseline gap-3">
                    <span className="flex-1 min-w-0 break-words">{voice.name}</span>
                    {!isMadeForSpeaker && (
                        <span className="shrink-0 text-xs font-normal text-ink-500">{voice.kokoroVoice}</span>
                    )}
                </span>
            }
        >
            <div className="pb-5 md:pl-9">
                <VoiceDetails voice={voice} isMadeForSpeaker={isMadeForSpeaker} {...changes} />
            </div>
        </FoldRow>
    );
}

export function SettingsStoryVoices(props: Props) {
    const { story, handleResetAllVoiceAndAudioCaches } = props;
    return (
        <SettingGroup title={story.title}>
            {castVoices(story as AudioStoryLike).map((voice, index) => (
                <SpeakerRow
                    key={voice.speaker === NARRATOR ? NARRATOR : voice.speaker.id || index}
                    settings={props}
                    voice={voice}
                />
            ))}
            <div className="py-3">
                <button
                    type="button"
                    onClick={() => void handleResetAllVoiceAndAudioCaches()}
                    className={DELETE}
                >
                    Delete voices and audio
                </button>
            </div>
        </SettingGroup>
    );
}
