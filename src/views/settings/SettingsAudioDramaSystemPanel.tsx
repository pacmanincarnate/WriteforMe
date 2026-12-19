/**
 * @module views/settings/SettingsAudioDramaSystemPanel
 * Lightweight system voices panel.
 */

import { Volume2 } from '@/components';

export function SettingsAudioDramaSystemPanel() {
    return (
                <div className="p-4 sm:p-5 rounded-xl border border-edge-strong bg-inset space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Volume2 size={16} className="text-gold-ink" />
                            <h4 className="text-xs font-bold text-ink-900 uppercase font-mono tracking-wider">
                                Device Native System Voices
                            </h4>
                        </div>
                        <span className="text-[0.625rem] font-mono px-2 py-0.5 rounded-full bg-sage-tint border border-sage-edge text-sage-800 font-semibold">
                            Zero Download • Instant
                        </span>
                    </div>
                    <p className="text-xs text-ink-500">
                        Plays multi-character audio directly using your operating system&apos;s built-in speech
                        synthesis (Web Speech API). Works instantly without downloading any model weights or running a
                        local server.
                    </p>
                </div>
    );
}
