/**
 * @module views/settings/SettingsVoiceChoice
 * Which voices read, from the ones that need nothing to the ones that need the most. For those of
 * Audio.cpp the row under them says whether they can, and who reads if not.
 */

import { ChoiceList, SettingGroup } from '@/components';
import { FIRST_AUDIO_CPP_TIER, TTS_PIPELINE_TIERS, readerName, tierOf } from '@/config';
import type { UseAudioCppStatusResult } from '@/hooks';
import { SettingsAudioCppStatus } from './SettingsAudioCppStatus';
import type { SettingsAudioTabProps } from './settingsTypes';

type Props = Pick<SettingsAudioTabProps, 'audioDramaSettings' | 'updateAudioDramaSetting'> & {
    audioCpp: UseAudioCppStatusResult;
    /** The tier of the voices that read right now. */
    reads: number;
};

export function SettingsVoiceChoice({ audioDramaSettings, updateAudioDramaSetting, audioCpp, reads }: Props) {
    const tier = tierOf(audioDramaSettings.backend);
    const reader = readerName(reads);
    return (
        <SettingGroup>
            <ChoiceList
                name="Voices"
                value={tier}
                options={TTS_PIPELINE_TIERS.map((voices) => ({
                    value: voices.tier,
                    label: voices.shortLabel,
                    detail: voices.desc
                }))}
                onChange={(next) => updateAudioDramaSetting('pipelineTier', next)}
            />
            {tier >= FIRST_AUDIO_CPP_TIER && (
                <SettingsAudioCppStatus
                    audioCpp={audioCpp}
                    url={audioDramaSettings.studioBridgeUrl}
                    meanwhile={`${reader[0].toUpperCase()}${reader.slice(1)} reads`}
                    missing={reads < tier ? 'Voice models' : null}
                />
            )}
        </SettingGroup>
    );
}
