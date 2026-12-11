/**
 * @module views/settings/SettingsAudioDramaDirectionPassCard
 * Direction pass toggle card.
 */

import { Switch } from '@/components/common';
import type { SettingsAudioDramaTabProps } from './settingsTypes';

type SettingsAudioDramaDirectionPassCardProps = Pick<
    SettingsAudioDramaTabProps,
    | 'enableAudioDramaDirectionPass'
    | 'setEnableAudioDramaDirectionPass'
>;

export function SettingsAudioDramaDirectionPassCard({
    enableAudioDramaDirectionPass,
    setEnableAudioDramaDirectionPass,
}: SettingsAudioDramaDirectionPassCardProps) {
    return (
            <div className="p-4 sm:p-5 rounded-xl border border-edge-strong bg-surface space-y-1">
                <div className="flex items-center justify-between gap-3">
                    <h4 className="text-xs font-bold text-ink-900 uppercase font-mono tracking-wider">
                        Voice Director Pass
                    </h4>
                    <Switch
                        checked={enableAudioDramaDirectionPass}
                        onChange={setEnableAudioDramaDirectionPass}
                        name="Voice Director Pass"
                    />
                </div>
                <p className="text-xs text-ink-500 text-pretty">
                    Adds cues and pauses to a flat scene. One extra call, only when a scene needs it.
                </p>
            </div>
    );
}
