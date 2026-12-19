/**
 * @module hooks/ttsTierResolution
 * Live TTS tier resolution extracted from useTtsPlayback: probe-cache-backed
 * device-capability tier selection with mobile and dtype constraints.
 */

import {
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    DEFAULT_SERVICE_URLS,
    STORAGE_KEYS,
    TTS_PIPELINE_TIERS
} from '@/config';
import { getDeviceCapabilityTier, isMobileDevice } from '@/services/browser';
import {
    type ResolvedLiveTtsTierInfo,
    type ResolveLiveTtsTierFn,
    type TtsPlaybackSharedState
} from './ttsPlaybackTypes';

export const createResolveLiveTtsTier = (shared: TtsPlaybackSharedState): ResolveLiveTtsTierFn => {
    const {
        audioDramaSettingsRef, sessionTtsTierCapRef, ttsProbeCacheRef,
    } = shared;
    const resolveLiveTtsTier = async (
        desiredTierOverride: number | null = null
    ): Promise<ResolvedLiveTtsTierInfo> => {
        const s = audioDramaSettingsRef.current || DEFAULT_AUDIO_DRAMA_SETTINGS;
        let tier =
            typeof desiredTierOverride === 'number'
                ? desiredTierOverride
                : typeof s.pipelineTier === 'number'
                  ? s.pipelineTier
                  : s.backend === 'system'
                    ? 0
                    : (s.backend as string) === 'kokoro' || (s.backend as string) === 'browser'
                      ? 1
                      : s.backend === 'breeze'
                        ? 2
                        : (s.backend as string) === 'drama3_lines' ||
                            (s.backend as string) === 'drama3'
                          ? 3
                          : 4;

        const TIER_NAMES: Record<number, string> = {
            4: 'Drama-3',
            3: 'Drama-3 Per-Line',
            2: 'Breeze 2',
            1: 'Kokoro',
            0: 'Device Voice'
        };
        const desiredTier = tier;
        let demotedFrom: number | null = null;
        let demotedFromLabel: string | null = null;

        if (
            typeof sessionTtsTierCapRef.current === 'number' &&
            sessionTtsTierCapRef.current < tier
        ) {
            demotedFrom = desiredTier;
            demotedFromLabel = TIER_NAMES[desiredTier] || 'Selected Engine';
            tier = sessionTtsTierCapRef.current;
        }

        if (tier >= 2) {
            const bridgeUrl = String(
                s.studioBridgeUrl || DEFAULT_SERVICE_URLS.audioStudioBridge
            ).replace(/\/+$/, '');
            const isLocalhost = /:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(
                bridgeUrl
            );

            if (isMobileDevice() && isLocalhost) {
                demotedFrom = demotedFrom ?? desiredTier;
                demotedFromLabel = demotedFromLabel || TIER_NAMES[desiredTier];
                tier = 1;
                sessionTtsTierCapRef.current = 1;
            } else {
                const now = Date.now();
                let probe = ttsProbeCacheRef.current;
                if (!probe || probe.url !== bridgeUrl || now - probe.ts > 15000) {
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => {
                        try {
                            ctrl.abort();
                        } catch {
                            // Ignore abort failure
                        }
                    }, 1200);
                    try {
                        const res = await fetch(`${bridgeUrl}/health`, {
                            method: 'GET',
                            signal: ctrl.signal
                        });
                        clearTimeout(timer);
                        if (res.ok) {
                            const data = (await res.json().catch(() => ({}))) as {
                                available_waves?: number[];
                            };
                            probe = {
                                url: bridgeUrl,
                                ts: Date.now(),
                                ok: true,
                                availableWaves: Array.isArray(data?.available_waves)
                                    ? data.available_waves
                                    : null
                            };
                        } else {
                            probe = {
                                url: bridgeUrl,
                                ts: Date.now(),
                                ok: false,
                                availableWaves: null
                            };
                        }
                    } catch {
                        clearTimeout(timer);
                        probe = {
                            url: bridgeUrl,
                            ts: Date.now(),
                            ok: false,
                            availableWaves: null
                        };
                    }
                    ttsProbeCacheRef.current = probe;
                }

                if (!probe.ok) {
                    demotedFrom = demotedFrom ?? desiredTier;
                    demotedFromLabel = demotedFromLabel || TIER_NAMES[desiredTier];
                    tier = 1;
                    sessionTtsTierCapRef.current = 1;
                } else if (Array.isArray(probe.availableWaves)) {
                    if (tier >= 3 && !probe.availableWaves.includes(2)) {
                        demotedFrom = demotedFrom ?? tier;
                        demotedFromLabel = demotedFromLabel || TIER_NAMES[tier] || 'Drama-3';
                        tier = probe.availableWaves.includes(1) ? 2 : 1;
                        sessionTtsTierCapRef.current = tier;
                    }
                    if (tier === 2 && !probe.availableWaves.includes(1)) {
                        demotedFrom = demotedFrom ?? 2;
                        demotedFromLabel = demotedFromLabel || 'Breeze 2';
                        tier = 1;
                        sessionTtsTierCapRef.current = 1;
                    }
                }
            }
        }

        if (tier === 1 && isMobileDevice() && getDeviceCapabilityTier() === 'mobile-constrained') {
            const hasOptedIn =
                typeof window !== 'undefined' &&
                window.localStorage &&
                window.localStorage.getItem(STORAGE_KEYS.kokoroOptIn) === 'true';
            if (!hasOptedIn) {
                demotedFrom = demotedFrom ?? desiredTier;
                demotedFromLabel = demotedFromLabel || TIER_NAMES[tier];
                tier = 0;
            }
        }

        const tierObj = TTS_PIPELINE_TIERS[tier]
            ? TTS_PIPELINE_TIERS[tier]
            : {
                  id:
                      tier === 0
                          ? 'system'
                          : tier === 1
                            ? 'kokoro'
                            : tier === 2
                              ? 'breeze'
                              : tier === 3
                                ? 'drama3_lines'
                                : 'hybrid'
              };

        return {
            tier,
            backend: tierObj.id,
            engineLabel: TIER_NAMES[tier] || 'Audio Engine',
            demotedFrom,
            demotedFromLabel
        };
    };

    return resolveLiveTtsTier;
};
