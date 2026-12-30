/**
 * @module views/settings/SettingsRecording
 * How a recording is put together: the pauses, the voice direction, and the music under the MP3.
 */

import { SettingGroup, SettingRow, SettingSlider, Switch } from '@/components';
import { DEFAULT_AUDIO_DRAMA_SETTINGS, FIRST_AUDIO_CPP_TIER, tierOf } from '@/config';
import { MUSIC_MODELS, hasModels, type UseAudioCppStatusResult } from '@/hooks';
import { SettingsAudioCppStatus } from './SettingsAudioCppStatus';
import type { SettingsAudioTabProps } from './settingsTypes';

export const BACKGROUND_MUSIC_LABEL = 'Background music';
const MUSIC_VOLUME = 'Music volume';
const DIRECTION = 'Direct the voices';
const MUSIC_DB = { min: -42, max: -18, step: 1, default: DEFAULT_AUDIO_DRAMA_SETTINGS.musicVolumeDb };

const PAUSES = [
    { key: 'dialoguePauseMs', title: 'Pause between speakers', min: 50, max: 800 },
    { key: 'narratorPauseMs', title: 'Pause around narration', min: 100, max: 1500 }
] as const;

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/** The stored level in dB as the 0 to 100 an author reads; the default of -30 dB is 50. */
export function musicVolumePercent(db: number): number {
    const span = MUSIC_DB.max - MUSIC_DB.min;
    return Math.round((Math.max(0, Math.min(span, db - MUSIC_DB.min)) / span) * 100);
}

type Props = Pick<
    SettingsAudioTabProps,
    | 'audioDramaSettings'
    | 'updateAudioDramaSetting'
    | 'enableAudioDramaDirectionPass'
    | 'setEnableAudioDramaDirectionPass'
> & { audioCpp: UseAudioCppStatusResult };

export function SettingsRecording(props: Props) {
    const { audioDramaSettings, updateAudioDramaSetting, audioCpp } = props;
    const hasMusic = Boolean(audioDramaSettings.backgroundMusic);
    const volume = Number(audioDramaSettings.musicVolumeDb);
    // Voices that need Audio.cpp have its state under them already.
    const isStateAbove = tierOf(audioDramaSettings.backend) >= FIRST_AUDIO_CPP_TIER;
    const lacksMusic = Boolean(audioCpp.health && !hasModels(audioCpp.health, MUSIC_MODELS));
    const isSetUpElsewhere = Boolean(window.ellipsisDesktopBackends);
    return (
        <SettingGroup>
            {PAUSES.map(({ key, title, min, max }) => (
                <SettingRow key={key} title={title}>
                    <SettingSlider
                        name={title}
                        value={Number(audioDramaSettings[key]) || DEFAULT_AUDIO_DRAMA_SETTINGS[key]}
                        range={{ min, max, step: 10, default: DEFAULT_AUDIO_DRAMA_SETTINGS[key] }}
                        format={seconds}
                        onChange={(next) => updateAudioDramaSetting(key, next)}
                    />
                </SettingRow>
            ))}
            <SettingRow
                title={DIRECTION}
                help="Adds pauses and tone to flat scenes of an audio drama. One more call for each."
            >
                <Switch
                    checked={props.enableAudioDramaDirectionPass}
                    onChange={props.setEnableAudioDramaDirectionPass}
                    name={DIRECTION}
                />
            </SettingRow>
            <SettingRow
                title={BACKGROUND_MUSIC_LABEL}
                help={
                    hasMusic && isStateAbove && lacksMusic
                        ? `The music model is missing.${isSetUpElsewhere ? '' : ' “Download Audio Models.bat” gets it.'}`
                        : 'In downloaded MP3s only. It needs Audio.cpp and a music model of 10.7 GB.'
                }
            >
                <Switch
                    checked={hasMusic}
                    onChange={(next) => updateAudioDramaSetting('backgroundMusic', next)}
                    name={BACKGROUND_MUSIC_LABEL}
                />
            </SettingRow>
            {hasMusic && !isStateAbove && (
                <SettingsAudioCppStatus
                    audioCpp={audioCpp}
                    url={audioDramaSettings.studioBridgeUrl}
                    meanwhile="MP3s have no music"
                    missing={lacksMusic ? 'Music model' : null}
                />
            )}
            {hasMusic && (
                <SettingRow title={MUSIC_VOLUME}>
                    <SettingSlider
                        name={MUSIC_VOLUME}
                        value={Number.isFinite(volume) ? volume : MUSIC_DB.default}
                        range={MUSIC_DB}
                        format={(db) => `${musicVolumePercent(db)}%`}
                        onChange={(next) => updateAudioDramaSetting('musicVolumeDb', next)}
                    />
                </SettingRow>
            )}
        </SettingGroup>
    );
}
