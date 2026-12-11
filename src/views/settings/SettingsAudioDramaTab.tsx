/**
 * @module views/settings/SettingsAudioDramaTab
 * Audio Drama tab (`settingsTab === 'audio_drama'`): 5-tier TTS slider, Audio.cpp hybrid studio,
 * Gemini/OpenRouter/Kokoro/System configuration panels, cadence timing, and Cast Voice Roster & Auditions.
 */

import React from 'react';
import { SettingsBackgroundMusic } from './SettingsBackgroundMusic';
import { SettingsAudioDramaAudioCppPanel } from './SettingsAudioDramaAudioCppPanel';
import { SettingsAudioDramaBrowserPanel } from './SettingsAudioDramaBrowserPanel';
import { SettingsAudioDramaCadenceCard } from './SettingsAudioDramaCadenceCard';
import { SettingsAudioDramaCastRoster } from './SettingsAudioDramaCastRoster';
import { SettingsAudioDramaDirectionPassCard } from './SettingsAudioDramaDirectionPassCard';
import { SettingsAudioDramaGeminiPanel } from './SettingsAudioDramaGeminiPanel';
import { SettingsAudioDramaOpenRouterPanel } from './SettingsAudioDramaOpenRouterPanel';
import { SettingsAudioDramaSystemPanel } from './SettingsAudioDramaSystemPanel';
import { SettingsAudioDramaTierSelector } from './SettingsAudioDramaTierSelector';
import type { SettingsAudioDramaTabProps } from './settingsTypes';

export const SettingsAudioDramaTab: React.FC<SettingsAudioDramaTabProps> = ({
    story,
    apiKey,
    openRouterKey,
    audioDramaSettings,
    updateAudioDramaSetting,
    enableAudioDramaDirectionPass,
    setEnableAudioDramaDirectionPass,
    ttsActiveDevice,
    isAuditioningVoice,
    isAnyAudioPlaying,
    stopAllAudioPlayback,
    testAuditionCharacterVoice,
    handleResetAllVoiceAndAudioCaches,
    handleEditNarratorSeed,
    handleRerollNarratorSeed,
    handleEditNarratorVoiceProfile,
    handleEditNarratorReferenceText,
    handleResetNarratorReferenceText,
    handleEditCharacterSeed,
    handleRerollCharacterSeed,
    handleEditCharacterVoiceProfile,
    handleEditCharacterReferenceText,
    handleResetCharacterReferenceText,
    showToast
}) => {
    const currentBackend = String(audioDramaSettings.backend || 'audiocpp');

    const isLocalStudioBackend =
        currentBackend === 'hybrid' ||
        currentBackend === 'drama3_lines' ||
        currentBackend === 'breeze' ||
        currentBackend === 'audiocpp';

    return (
        <div className="bg-surface p-6 md:p-8 rounded-2xl border border-edge space-y-6 shadow-sm animate-fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-edge pb-4">
                <div>
                    <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-ink-900 font-serif tracking-tight">
                            Audio Drama Multi-Voice Production
                        </h3>
                    </div>
                    <p className="text-xs text-ink-500 mt-1">
                        Direct full-cast audio performances with automatic character voice casting, expressive emotion
                        tags, and broadcast cadence.
                    </p>
                </div>
            </div>

            {/* TTS Generation Pipeline */}
            <SettingsAudioDramaTierSelector
                updateAudioDramaSetting={updateAudioDramaSetting}
                audioDramaSettings={audioDramaSettings}
                currentBackend={currentBackend}
            />

            {/* PANEL 1: Audio.cpp (Local Qwen 3 TTS) */}
            {(isLocalStudioBackend ||
                (audioDramaSettings.pipelineTier !== undefined && audioDramaSettings.pipelineTier >= 2)) && (
                <SettingsAudioDramaAudioCppPanel
                    audioDramaSettings={audioDramaSettings}
                    updateAudioDramaSetting={updateAudioDramaSetting}
                    handleResetAllVoiceAndAudioCaches={handleResetAllVoiceAndAudioCaches}
                    showToast={showToast}
                />
            )}

            {/* PANEL 2: Gemini API (Google Voice Design & 30 Studio Presets) */}
            {currentBackend === 'gemini' && (
                <SettingsAudioDramaGeminiPanel
                    apiKey={apiKey}
                    audioDramaSettings={audioDramaSettings}
                    updateAudioDramaSetting={updateAudioDramaSetting}
                />
            )}

            {/* PANEL 3: OpenRouter (ElevenLabs v4 Multi-Voice) */}
            {currentBackend === 'openrouter' && (
                <SettingsAudioDramaOpenRouterPanel
                    openRouterKey={openRouterKey}
                    audioDramaSettings={audioDramaSettings}
                    updateAudioDramaSetting={updateAudioDramaSetting}
                />
            )}

            {/* PANEL 0: Lightweight System Voices */}
            {(currentBackend === 'system' || audioDramaSettings.pipelineTier === 0) && (
                <SettingsAudioDramaSystemPanel
                />
            )}

            {/* PANEL 4: Browser (Kokoro-82M Ensemble) */}
            {(currentBackend === 'kokoro' || currentBackend === 'browser' || audioDramaSettings.pipelineTier === 1) && (
                <SettingsAudioDramaBrowserPanel
                    ttsActiveDevice={ttsActiveDevice}
                />
            )}

            {/* Dramatic Cadence & Pause Timing */}
            <SettingsAudioDramaCadenceCard
                audioDramaSettings={audioDramaSettings}
                updateAudioDramaSetting={updateAudioDramaSetting}
            />

            <SettingsAudioDramaDirectionPassCard
                enableAudioDramaDirectionPass={enableAudioDramaDirectionPass}
                setEnableAudioDramaDirectionPass={setEnableAudioDramaDirectionPass}
            />

            <SettingsBackgroundMusic
                audioDramaSettings={audioDramaSettings}
                updateAudioDramaSetting={updateAudioDramaSetting}
            />

            {/* Cast Voice Roster & Automated Voice Profiles with Auditioning */}
            <SettingsAudioDramaCastRoster
                story={story}
                audioDramaSettings={audioDramaSettings}
                isAuditioningVoice={isAuditioningVoice}
                isAnyAudioPlaying={isAnyAudioPlaying}
                stopAllAudioPlayback={stopAllAudioPlayback}
                testAuditionCharacterVoice={testAuditionCharacterVoice}
                handleEditNarratorSeed={handleEditNarratorSeed}
                handleRerollNarratorSeed={handleRerollNarratorSeed}
                handleEditNarratorVoiceProfile={handleEditNarratorVoiceProfile}
                handleEditNarratorReferenceText={handleEditNarratorReferenceText}
                handleResetNarratorReferenceText={handleResetNarratorReferenceText}
                handleEditCharacterSeed={handleEditCharacterSeed}
                handleRerollCharacterSeed={handleRerollCharacterSeed}
                handleEditCharacterVoiceProfile={handleEditCharacterVoiceProfile}
                handleEditCharacterReferenceText={handleEditCharacterReferenceText}
                handleResetCharacterReferenceText={handleResetCharacterReferenceText}
                currentBackend={currentBackend}
                isLocalStudioBackend={isLocalStudioBackend}
            />
        </div>
    );
};
