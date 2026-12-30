/**
 * @module hooks/useVoicesThatRead
 * The voices that read right now, which can be others than the chosen ones while Audio.cpp is off.
 */

import { FIRST_AUDIO_CPP_TIER, tierOf, type AudioDramaSettings } from '@/config';
import { useAudioCppStatus, type UseAudioCppStatusResult } from './useAudioCppStatus';
import type { UseVoiceManagementResult } from './voiceManagementTypes';
import { tierOnThisDevice, tierWithAudioCpp } from './voicesThatRead';

export interface UseVoicesThatReadResult {
    /** The tier that reads. */
    reads: number;
    audioCpp: UseAudioCppStatusResult;
    needsAudioCpp: boolean;
}

export function useVoicesThatRead(
    settings: AudioDramaSettings,
    updateSetting: UseVoiceManagementResult['updateAudioDramaSetting'],
    /** Something else than the voices needs Audio.cpp, such as the music. */
    alsoNeeded = false
): UseVoicesThatReadResult {
    const url = settings.studioBridgeUrl;
    const tier = tierOf(settings.backend);
    const needsAudioCpp = tier >= FIRST_AUDIO_CPP_TIER || alsoNeeded;
    // Voices that did not answer are given up on until the address is set, so it is set anew.
    const audioCpp = useAudioCppStatus(url, needsAudioCpp, () => updateSetting('studioBridgeUrl', url));
    const reads = tierOnThisDevice(audioCpp.health ? tierWithAudioCpp(tier, audioCpp.health) : tier);
    return { reads, audioCpp, needsAudioCpp };
}
