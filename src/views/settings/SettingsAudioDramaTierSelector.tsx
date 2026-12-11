/**
 * @module views/settings/SettingsAudioDramaTierSelector
 * TTS generation pipeline tier selector.
 */

import { Sliders } from '@/components';
import { TTS_PIPELINE_TIERS } from '@/config';
import type { SettingsAudioDramaTabProps } from './settingsTypes';

type SettingsAudioDramaTierSelectorProps = Pick<
    SettingsAudioDramaTabProps,
    | 'updateAudioDramaSetting'
    | 'audioDramaSettings'
> & {
    currentBackend: string;
};

export function SettingsAudioDramaTierSelector({
    updateAudioDramaSetting,
    audioDramaSettings,
    currentBackend,
}: SettingsAudioDramaTierSelectorProps) {
    const currentTierIndex =
        typeof audioDramaSettings.pipelineTier === 'number'
            ? audioDramaSettings.pipelineTier
            : currentBackend === 'system'
              ? 0
              : currentBackend === 'breeze'
                ? 2
                : currentBackend === 'drama3_lines' || currentBackend === 'drama3'
                  ? 3
                  : currentBackend === 'browser' || currentBackend === 'kokoro'
                    ? 1
                    : 4;
    const activeTier =
        TTS_PIPELINE_TIERS[currentTierIndex] || TTS_PIPELINE_TIERS[TTS_PIPELINE_TIERS.length - 1];

    return (
            <div className="p-4 sm:p-5 rounded-2xl border border-edge-strong bg-wash space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-edge pb-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <Sliders size={16} className="text-gold-ink" />
                            <h4 className="text-xs font-bold text-ink-900 font-mono uppercase tracking-wider">
                                TTS Generation Pipeline
                            </h4>
                        </div>
                        <p className="text-xs text-ink-500 mt-0.5">
                            The engine will synthesize using this tier and automatically cascade to lighter options if
                            unavailable.
                        </p>
                    </div>
                </div>

                {/* One segment per tier, so the label is the control */}
                <div className="space-y-4 pt-1">
                    <div
                        role="radiogroup"
                        aria-label="TTS Generation Pipeline"
                        className="flex flex-col xl:flex-row gap-1.5 bg-mist-100 p-1 rounded-xl border border-edge-strong"
                    >
                        {TTS_PIPELINE_TIERS.map((t) => {
                            const selected = t.tier === currentTierIndex;
                            return (
                                <button
                                    key={t.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    onClick={() => updateAudioDramaSetting('pipelineTier', t.tier)}
                                    className={`xl:flex-1 flex flex-col items-center px-3 py-2 rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                                        selected
                                            ? 'bg-btn text-btn-ink shadow-2xs'
                                            : 'text-ink-600 hover:text-ink-900'
                                    }`}
                                >
                                    <span className="text-xs font-bold">{t.label.split(':')[0]}</span>
                                    <span
                                        className={`text-[0.625rem] font-mono ${selected ? 'opacity-70' : 'text-ink-400'}`}
                                    >
                                        {t.shortLabel}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Active Tier Summary Card */}
                    <div className="p-3.5 rounded-xl border border-gold-edge bg-gold-tint/20 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                        <div className="space-y-0.5">
                            <p className="text-[0.6875rem] text-ink-600">{activeTier.desc}</p>
                        </div>
                        <div className="text-[0.625rem] font-mono text-gold-ink shrink-0 bg-surface/80 px-2 py-1 rounded-md border border-gold-edge/60">
                            {activeTier.tier === 0
                                ? 'Zero setup required'
                                : `Smart fallback → ${
                                      TTS_PIPELINE_TIERS.find((t) => t.id === activeTier.fallbackTo)
                                          ?.shortLabel || 'System'
                                  }`}
                        </div>
                    </div>
                </div>
            </div>
    );
}
