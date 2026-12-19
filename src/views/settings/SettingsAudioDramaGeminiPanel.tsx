/**
 * @module views/settings/SettingsAudioDramaGeminiPanel
 * Gemini API panel: voice design and studio presets.
 */

import { Sparkles } from '@/components';
import { DEFAULT_TTS_MODELS } from '@/config';
import type { SettingsAudioDramaTabProps } from './settingsTypes';

type SettingsAudioDramaGeminiPanelProps = Pick<
    SettingsAudioDramaTabProps,
    | 'apiKey'
    | 'audioDramaSettings'
    | 'updateAudioDramaSetting'
>;

export function SettingsAudioDramaGeminiPanel({
    apiKey,
    audioDramaSettings,
    updateAudioDramaSetting,
}: SettingsAudioDramaGeminiPanelProps) {
    return (
                <div className="p-4 sm:p-5 rounded-xl border border-edge-strong bg-inset space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Sparkles size={16} className="text-gold-ink" />
                            <h4 className="text-xs font-bold text-ink-900 uppercase font-mono tracking-wider">
                                Gemini 3.8 Flash TTS Configuration
                            </h4>
                        </div>
                        <span className="text-[0.625rem] font-mono px-2 py-0.5 rounded-full bg-sage-tint border border-sage-edge text-sage-800 font-semibold">
                            Google Voice Design &amp; Presets
                        </span>
                    </div>
                    <p className="text-xs text-ink-500">
                        Google Gemini 3.8 Flash TTS synthesizes multi-speaker drama using natural language Voice Design
                        descriptions and 30 curated studio voice presets with style metadata and expressive prosody.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                Gemini Dedicated API Key (Optional)
                            </label>
                            <input
                                type="password"
                                value={audioDramaSettings.geminiApiKey || ''}
                                onChange={(e) => updateAudioDramaSetting('geminiApiKey', e.target.value)}
                                placeholder={apiKey ? 'Inheriting master Gemini API key' : 'Paste Gemini API Key...'}
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                            />
                            <span className="text-[0.625rem] text-ink-400 mt-1 block">
                                {apiKey ? 'Using main Gemini API key by default.' : 'Requires a Gemini API key.'}
                            </span>
                        </div>
                        <div>
                            <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                Gemini TTS Model
                            </label>
                            <select
                                value={audioDramaSettings.geminiModel || DEFAULT_TTS_MODELS.geminiTts}
                                onChange={(e) => updateAudioDramaSetting('geminiModel', e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 font-mono outline-none focus:border-gold cursor-pointer"
                            >
                                <option value={DEFAULT_TTS_MODELS.geminiTts}>
                                    {DEFAULT_TTS_MODELS.geminiTts} (High Fidelity Studio)
                                </option>
                                <option value={DEFAULT_TTS_MODELS.geminiTtsLite}>
                                    {DEFAULT_TTS_MODELS.geminiTtsLite} (Ultra-Fast Flash Lite)
                                </option>
                            </select>
                        </div>
                    </div>
                </div>
    );
}
