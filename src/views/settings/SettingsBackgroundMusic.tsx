/**
 * @module views/settings/SettingsBackgroundMusic
 * The switch that lays generated music under exported MP3s, and how loud it sits.
 */

import React from 'react';
import { Switch } from '@/components';
import { DEFAULT_AUDIO_DRAMA_SETTINGS } from '@/config';
import type { SettingsAudioDramaTabProps } from './settingsTypes';

type Props = Pick<SettingsAudioDramaTabProps, 'audioDramaSettings' | 'updateAudioDramaSetting'>;

export const BACKGROUND_MUSIC_LABEL = 'Background music';
const MUSIC_VOLUME_MIN_DB = -42;
const MUSIC_VOLUME_MAX_DB = -18;

/** The stored level in dB as the 0 to 100 a writer reads; the default of -30 dB is 50. */
export function musicVolumePercent(db: number): number {
    const span = MUSIC_VOLUME_MAX_DB - MUSIC_VOLUME_MIN_DB;
    return Math.round((Math.max(0, Math.min(span, db - MUSIC_VOLUME_MIN_DB)) / span) * 100);
}

export const SettingsBackgroundMusic: React.FC<Props> = ({ audioDramaSettings, updateAudioDramaSetting }) => {
    const on = Boolean(audioDramaSettings.backgroundMusic);
    const volume = Number.isFinite(Number(audioDramaSettings.musicVolumeDb))
        ? Number(audioDramaSettings.musicVolumeDb)
        : DEFAULT_AUDIO_DRAMA_SETTINGS.musicVolumeDb;
    return (
        <div className="p-4 sm:p-5 rounded-xl border border-edge-strong bg-surface space-y-4">
            <div className="space-y-1">
                <div className="flex items-center justify-between gap-3">
                    <h4 className="text-xs font-bold text-ink-900 uppercase font-mono tracking-wider">
                        {BACKGROUND_MUSIC_LABEL}
                    </h4>
                    <Switch
                        checked={on}
                        onChange={(next) => updateAudioDramaSetting('backgroundMusic', next)}
                        name={BACKGROUND_MUSIC_LABEL}
                    />
                </div>
                <p className="text-xs text-ink-500 text-pretty">
                    In exported MP3s only. Needs the optional 10.7 GB music model.
                </p>
            </div>
            {on && (
                <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-ink-700">Volume</span>
                        <span className="font-mono text-gold-ink font-bold">{musicVolumePercent(volume)}%</span>
                    </div>
                    <input
                        type="range"
                        min={MUSIC_VOLUME_MIN_DB}
                        max={MUSIC_VOLUME_MAX_DB}
                        step="1"
                        value={volume}
                        aria-label={`${BACKGROUND_MUSIC_LABEL} volume`}
                        aria-valuetext={`${musicVolumePercent(volume)}%`}
                        onChange={(e) => updateAudioDramaSetting('musicVolumeDb', parseInt(e.target.value, 10))}
                        className="w-full accent-[#C9A96E] cursor-pointer"
                    />
                </div>
            )}
        </div>
    );
};
