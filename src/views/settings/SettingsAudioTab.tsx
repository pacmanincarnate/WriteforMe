/**
 * @module views/settings/SettingsAudioTab
 * Audio (`settingsTab === 'audio_drama'`): the voices, how a recording is put together, and the
 * cast of the open story. The voice of the device is one for everyone, so it has no cast to show.
 */

import { hasStoryStarted } from '@/domain/lifecycle';
import { useVoicesThatRead } from '@/hooks';
import { SettingsAudioCpp } from './SettingsAudioCpp';
import { SettingsRecording } from './SettingsRecording';
import { SettingsStoryVoices } from './SettingsStoryVoices';
import { SettingsVoiceChoice } from './SettingsVoiceChoice';
import type { SettingsAudioTabProps } from './settingsTypes';

export function SettingsAudioTab(props: SettingsAudioTabProps) {
    const { audioDramaSettings, updateAudioDramaSetting, story } = props;
    const { reads, audioCpp, needsAudioCpp } = useVoicesThatRead(
        audioDramaSettings,
        updateAudioDramaSetting,
        audioDramaSettings.backgroundMusic
    );
    return (
        <div className="space-y-8 animate-fade-in">
            <SettingsVoiceChoice {...props} audioCpp={audioCpp} reads={reads} />
            <SettingsRecording {...props} audioCpp={audioCpp} />
            {reads > 0 && hasStoryStarted(story) && <SettingsStoryVoices {...props} reads={reads} />}
            {needsAudioCpp && <SettingsAudioCpp {...props} />}
        </div>
    );
}
