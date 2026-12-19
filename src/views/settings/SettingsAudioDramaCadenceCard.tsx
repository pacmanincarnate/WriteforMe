/**
 * @module views/settings/SettingsAudioDramaCadenceCard
 * Dramatic cadence and pause timing card.
 */

import type { SettingsAudioDramaTabProps } from './settingsTypes';

type SettingsAudioDramaCadenceCardProps = Pick<
    SettingsAudioDramaTabProps,
    | 'audioDramaSettings'
    | 'updateAudioDramaSetting'
>;

export function SettingsAudioDramaCadenceCard({
    audioDramaSettings,
    updateAudioDramaSetting,
}: SettingsAudioDramaCadenceCardProps) {
    return (
            <div className="p-4 sm:p-5 rounded-xl border border-edge-strong bg-surface space-y-4">
                <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-ink-900 uppercase font-mono tracking-wider">
                        Dramatic Cadence &amp; Pause Timing
                    </h4>
                </div>
                <p className="text-xs text-ink-500">
                    Control the natural pauses between alternating dialogue lines and descriptive narrative beats to
                    preserve authentic dramatic pacing.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-semibold text-ink-700">Dialogue Turn Pause</span>
                            <span className="font-mono text-gold-ink font-bold">
                                {audioDramaSettings.dialoguePauseMs || 240} ms
                            </span>
                        </div>
                        <input
                            type="range"
                            min="50"
                            max="800"
                            step="10"
                            value={audioDramaSettings.dialoguePauseMs || 240}
                            onChange={(e) => updateAudioDramaSetting('dialoguePauseMs', parseInt(e.target.value, 10))}
                            className="w-full accent-[#C9A96E] cursor-pointer"
                        />
                        <span className="text-[0.625rem] text-ink-400 block mt-0.5">
                            Cadence pause between rapid character dialogue exchanges.
                        </span>
                    </div>

                    <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-semibold text-ink-700">Narrator Scene Beat Pause</span>
                            <span className="font-mono text-gold-ink font-bold">
                                {audioDramaSettings.narratorPauseMs || 440} ms
                            </span>
                        </div>
                        <input
                            type="range"
                            min="100"
                            max="1500"
                            step="20"
                            value={audioDramaSettings.narratorPauseMs || 440}
                            onChange={(e) => updateAudioDramaSetting('narratorPauseMs', parseInt(e.target.value, 10))}
                            className="w-full accent-[#C9A96E] cursor-pointer"
                        />
                        <span className="text-[0.625rem] text-ink-400 block mt-0.5">
                            Atmospheric pause between narrative descriptions and character lines.
                        </span>
                    </div>
                </div>
            </div>
    );
}
