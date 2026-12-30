/**
 * @module views/settings/SettingsAudioCppStatus
 * Whether Audio.cpp can do what was just switched on, what happens while it cannot, and what to do
 * about it. The desktop app sets it up in a window of its own; elsewhere two files do it.
 */

import { SettingRow } from '@/components';
import { audioStudioUrl, isOutOfReach, type UseAudioCppStatusResult } from '@/hooks';

export interface SettingsAudioCppStatusProps {
    audioCpp: UseAudioCppStatusResult;
    /** Its address, as typed. */
    url: string;
    /** What happens without it, as a sentence that goes on ("Kokoro reads"). */
    meanwhile: string;
    /** The models it lacks, in the plural or not. Null when it has them. */
    missing: 'Voice models' | 'Music model' | null;
}

const BUTTON =
    'min-h-11 md:min-h-[2.25rem] px-4 rounded-xl bg-surface hover:bg-lift border border-edge-strong text-ink-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60';

export function SettingsAudioCppStatus({ audioCpp, url, meanwhile, missing }: SettingsAudioCppStatusProps) {
    const { health, check } = audioCpp;
    const openSetup = window.ellipsisDesktopBackends?.openBackendsWindow;

    if (isOutOfReach(audioStudioUrl(url))) {
        return <SettingRow title="Audio.cpp" help={`${meanwhile} here. It runs on a computer only.`} />;
    }
    const isOff = health?.isRunning === false;
    const lacks = health?.isRunning ? missing : null;
    const it = missing === 'Voice models' ? 'them' : 'it';
    const remedy = openSetup
        ? ''
        : isOff
          ? ' “Launch EllipsisProse.bat” starts it.'
          : ` “Download Audio Models.bat” gets ${it}.`;
    const help = isOff
        ? `${meanwhile} until it runs.${remedy}`
        : lacks
          ? `${meanwhile} without ${it}.${remedy}`
          : undefined;
    return (
        <SettingRow title="Audio.cpp" help={help}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span
                    role="status"
                    className={`text-xs font-semibold ${help ? 'text-blush-700' : 'text-ink-700'}`}
                >
                    {!health ? 'Checking…' : isOff ? 'Not running' : lacks ? `${lacks} missing` : 'Running'}
                </span>
                {openSetup && help && (
                    <button type="button" onClick={() => void openSetup()} className={BUTTON}>
                        Set up
                    </button>
                )}
                <button type="button" onClick={() => void check()} disabled={!health} className={BUTTON}>
                    Check again
                </button>
            </div>
        </SettingRow>
    );
}
