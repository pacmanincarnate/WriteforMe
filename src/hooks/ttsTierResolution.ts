/**
 * @module hooks/ttsTierResolution
 * Which voices read now: the chosen ones, or the next best if those cannot. A fallback holds for
 * the session, until the voices or the address are chosen again (`updateAudioDramaSetting`).
 */

import {
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    FIRST_AUDIO_CPP_TIER,
    TTS_PIPELINE_TIERS,
    tierOf,
    voicesName
} from '@/config';
import type { ResolveLiveTtsTierFn, TtsPlaybackSharedState } from './ttsPlaybackTypes';
import { askAudioCpp, audioStudioUrl, tierOnThisDevice, tierWithAudioCpp } from './voicesThatRead';

/** How long an answer of Audio.cpp counts, so that a line of a scene does not wait for it. */
const ANSWER_COUNTS_MS = 15000;
const WAIT_MS = 1200;

export const createResolveLiveTtsTier = ({
    audioDramaSettingsRef,
    sessionTtsTierCapRef,
    ttsProbeCacheRef
}: Pick<
    TtsPlaybackSharedState,
    'audioDramaSettingsRef' | 'sessionTtsTierCapRef' | 'ttsProbeCacheRef'
>): ResolveLiveTtsTierFn => {
    const audioCpp = async (url: string) => {
        const known = ttsProbeCacheRef.current;
        if (known?.url === url && Date.now() - known.ts <= ANSWER_COUNTS_MS) return known.health;
        const health = await askAudioCpp(url, WAIT_MS);
        ttsProbeCacheRef.current = { url, ts: Date.now(), health };
        return health;
    };

    return async (desiredTierOverride: number | null = null) => {
        const settings = audioDramaSettingsRef.current || DEFAULT_AUDIO_DRAMA_SETTINGS;
        const chosen = desiredTierOverride ?? settings.pipelineTier ?? tierOf(settings.backend);
        let tier = Math.min(chosen, sessionTtsTierCapRef.current ?? chosen);

        if (tier >= FIRST_AUDIO_CPP_TIER) {
            const there = tierWithAudioCpp(tier, await audioCpp(audioStudioUrl(settings.studioBridgeUrl)));
            if (there < tier) sessionTtsTierCapRef.current = there;
            tier = there;
        }
        tier = tierOnThisDevice(tier);

        return {
            tier,
            backend: TTS_PIPELINE_TIERS[tier].id,
            engineLabel: voicesName(tier),
            demotedFrom: tier < chosen ? chosen : null
        };
    };
};
