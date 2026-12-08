/**
 * @module services/llm/openRouterSmartRouting
 * OpenRouter endpoint metadata fetching, price-outlier culling, smart routing profiles,
 * sticky session provider pinning, and routing-state caches.
 */

import { CACHE_TTLS_MS, CLOUD_API_URLS } from '@/config';
import { fetchWithTimeout } from '@/services/http';
export interface OpenRouterEndpointInfo {
    tag?: string;
    provider_name?: string;
    status?: number;
    uptime_last_30m?: number | null;
    uptime_last_1d?: number | null;
    supports_implicit_caching?: boolean;
    service_tier?: string;
    pricing?: {
        prompt?: number | string;
        completion?: number | string;
    };
}

export interface OpenRouterSmartRoutingProfile {
    maxPrice: { prompt: number; completion: number } | null;
    preferredMinThroughput: number;
    eligibleSlugs: Set<string>;
    providerNameToSlug: Record<string, string>;
}
export interface StickyProviderPin {
    slug: string;
    providerName: string;
    misses: number;
    updatedAt: number;
}
interface CachedRoutingEntry {
    fetchedAt: number;
    profile: OpenRouterSmartRoutingProfile | null;
}
export const OPENROUTER_SMART_ROUTING_TTL_MS = CACHE_TTLS_MS.openRouterSmartRouting;
export const OPENROUTER_STICKY_PIN_TTL_MS = CACHE_TTLS_MS.openRouterStickyPin;
export const OPENROUTER_PREFERRED_MIN_THROUGHPUT = 35;

const openRouterSmartRoutingCache = new Map<string, CachedRoutingEntry>();
const openRouterEndpointFetchInflight = new Map<string, Promise<OpenRouterSmartRoutingProfile | null>>();
const openRouterStickyProviderMap = new Map<string, StickyProviderPin>();

export const getWindowHref = (): string =>
    typeof window !== 'undefined' && window.location ? String(window.location.href || '') : '';
export function hasExplicitOpenRouterRoutingSuffix(modelId = ''): boolean {
    const mid = String(modelId || '').trim().toLowerCase();
    return mid === 'openrouter/auto' || /:(floor|nitro|free|exacto|online)$/.test(mid);
}

export function extractOpenRouterProviderSlug(endpoint: OpenRouterEndpointInfo = {}): string {
    const tagSlug = String(endpoint?.tag || '').split('/')[0].trim().toLowerCase();
    if (tagSlug && /^[a-z0-9][a-z0-9._-]*$/.test(tagSlug)) return tagSlug;
    const nameSlug = String(endpoint?.provider_name || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-');
    return nameSlug && /^[a-z0-9][a-z0-9._-]*$/.test(nameSlug) ? nameSlug : '';
}

export function computeOpenRouterSmartRoutingProfile(
    endpoints: OpenRouterEndpointInfo[] = []
): OpenRouterSmartRoutingProfile {
    const list = Array.isArray(endpoints) ? endpoints : [];
    const paid = list.filter(
        (e) => Number(e?.pricing?.prompt) > 0 && Number(e?.pricing?.completion) > 0
    );
    const healthy = paid.filter(
        (e) =>
            (e.status === 0 || e.status === undefined) &&
            (e.uptime_last_30m == null || e.uptime_last_30m >= 95) &&
            (e.uptime_last_1d == null || e.uptime_last_1d >= 90)
    );
    const pool = healthy.length > 0 ? healthy : paid;

    const buildLookup = (
        items: OpenRouterEndpointInfo[]
    ): { eligibleSlugs: Set<string>; providerNameToSlug: Record<string, string> } => {
        const eligibleSlugs = new Set<string>();
        const providerNameToSlug: Record<string, string> = {};
        const implicitByName: Record<string, boolean> = {};
        for (const e of items) {
            const slug = extractOpenRouterProviderSlug(e);
            if (!slug) continue;
            eligibleSlugs.add(slug);
            const pName = String(e?.provider_name || '').trim().toLowerCase();
            if (pName) {
                const hasImplicit = e?.supports_implicit_caching !== false;
                if (!providerNameToSlug[pName] || (hasImplicit && !implicitByName[pName])) {
                    providerNameToSlug[pName] = slug;
                    implicitByName[pName] = hasImplicit;
                }
            }
        }
        return { eligibleSlugs, providerNameToSlug };
    };

    if (pool.length < 2) {
        const { eligibleSlugs, providerNameToSlug } = buildLookup(pool);
        return {
            maxPrice: null,
            preferredMinThroughput: OPENROUTER_PREFERRED_MIN_THROUGHPUT,
            eligibleSlugs,
            providerNameToSlug
        };
    }

    const isPremiumTier = (e: OpenRouterEndpointInfo): boolean =>
        /^(priority|ultrafast|fast)$/i.test(String(e?.service_tier || '')) ||
        /\/(fast|ultrafast|priority)$/i.test(String(e?.tag || ''));
    const isDiscountTier = (e: OpenRouterEndpointInfo): boolean =>
        /^(flex|spot|batch)$/i.test(String(e?.service_tier || '')) ||
        /\/(flex|spot|batch)$/i.test(String(e?.tag || ''));
    const standardOnly = pool.filter((e) => !isPremiumTier(e) && !isDiscountTier(e));
    const nonPremium = pool.filter((e) => !isPremiumTier(e));
    const basePool =
        standardOnly.length > 0 ? standardOnly : nonPremium.length > 0 ? nonPremium : pool;

    const allIn = pool.map((e) => Number(e.pricing?.prompt) * 1e6).sort((a, b) => a - b);
    const allOut = pool.map((e) => Number(e.pricing?.completion) * 1e6).sort((a, b) => a - b);
    const baseIn = basePool.map((e) => Number(e.pricing?.prompt) * 1e6).sort((a, b) => a - b);
    const baseOut = basePool.map((e) => Number(e.pricing?.completion) * 1e6).sort((a, b) => a - b);

    const p25 = (arr: number[]): number => arr[Math.floor((arr.length - 1) * 0.25)];
    const p50 = (arr: number[]): number => arr[Math.floor(arr.length / 2)];
    const medIn = p50(baseIn);
    const medOut = p50(baseOut);
    const hasOutliers =
        allIn[allIn.length - 1] > medIn * 1.35 || allOut[allOut.length - 1] > medOut * 1.35;

    if (hasOutliers) {
        const maxPrompt = Number(
            Math.min(medIn * 1.5, Math.max(p25(baseIn) * 3.0, medIn * 1.15)).toFixed(6)
        );
        const maxCompletion = Number(
            Math.min(medOut * 1.5, Math.max(p25(baseOut) * 3.0, medOut * 1.15)).toFixed(6)
        );
        const eligible = pool.filter(
            (e) =>
                Number(e.pricing?.prompt) * 1e6 <= maxPrompt * 1.001 &&
                Number(e.pricing?.completion) * 1e6 <= maxCompletion * 1.001
        );
        if (eligible.length > 0) {
            const { eligibleSlugs, providerNameToSlug } = buildLookup(eligible);
            return {
                maxPrice: { prompt: maxPrompt, completion: maxCompletion },
                preferredMinThroughput: OPENROUTER_PREFERRED_MIN_THROUGHPUT,
                eligibleSlugs,
                providerNameToSlug
            };
        }
    }

    const { eligibleSlugs, providerNameToSlug } = buildLookup(pool);
    return {
        maxPrice: null,
        preferredMinThroughput: OPENROUTER_PREFERRED_MIN_THROUGHPUT,
        eligibleSlugs,
        providerNameToSlug
    };
}

export async function getOpenRouterSmartRouting(
    modelId = ''
): Promise<OpenRouterSmartRoutingProfile | null> {
    const rawMid = String(modelId || '').trim().toLowerCase();
    if (!rawMid || !rawMid.includes('/') || hasExplicitOpenRouterRoutingSuffix(rawMid)) return null;
    const baseMid = rawMid.split(':')[0];
    const slashIdx = baseMid.indexOf('/');
    if (slashIdx <= 0) return null;
    const author = baseMid.slice(0, slashIdx);
    const slug = baseMid.slice(slashIdx + 1);
    if (!author || !slug) return null;

    const memCached = openRouterSmartRoutingCache.get(baseMid);
    if (memCached && Date.now() - memCached.fetchedAt < OPENROUTER_SMART_ROUTING_TTL_MS) {
        return memCached.profile;
    }

    const storageKey = `ellipsisprose_or_smart_route_v1:${baseMid}`;
    try {
        const rawStored =
            typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(storageKey) : null;
        if (rawStored) {
            const parsed = JSON.parse(rawStored) as {
                fetchedAt?: number;
                profile?: {
                    maxPrice: { prompt: number; completion: number } | null;
                    preferredMinThroughput: number;
                    eligibleSlugs?: string[];
                    providerNameToSlug: Record<string, string>;
                };
            };
            if (
                parsed &&
                parsed.fetchedAt &&
                Date.now() - parsed.fetchedAt < OPENROUTER_SMART_ROUTING_TTL_MS &&
                parsed.profile
            ) {
                const hydrated: OpenRouterSmartRoutingProfile = {
                    ...parsed.profile,
                    eligibleSlugs: new Set(
                        Array.isArray(parsed.profile.eligibleSlugs)
                            ? parsed.profile.eligibleSlugs
                            : []
                    )
                };
                openRouterSmartRoutingCache.set(baseMid, {
                    fetchedAt: parsed.fetchedAt,
                    profile: hydrated
                });
                return hydrated;
            }
        }
    } catch {
        // Ignore corrupt sessionStorage entries
    }

    const inflight = openRouterEndpointFetchInflight.get(baseMid);
    if (inflight) {
        return inflight;
    }

    const fetchPromise = (async (): Promise<OpenRouterSmartRoutingProfile | null> => {
        try {
            const url = `${CLOUD_API_URLS.openRouterModels}/${encodeURIComponent(
                author
            )}/${encodeURIComponent(slug)}/endpoints`;
            const res = await fetchWithTimeout(url, { method: 'GET' }, 4000);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = (await res.json()) as { data?: { endpoints?: OpenRouterEndpointInfo[] } };
            const profile = computeOpenRouterSmartRoutingProfile(json?.data?.endpoints || []);
            const now = Date.now();
            openRouterSmartRoutingCache.set(baseMid, { fetchedAt: now, profile });
            try {
                if (typeof sessionStorage !== 'undefined') {
                    sessionStorage.setItem(
                        storageKey,
                        JSON.stringify({
                            fetchedAt: now,
                            profile: {
                                ...profile,
                                eligibleSlugs: Array.from(profile.eligibleSlugs || [])
                            }
                        })
                    );
                }
            } catch {
                // Ignore sessionStorage quota failures
            }
            return profile;
        } catch (err) {
            console.warn(
                `[OpenRouter] Smart routing metadata unavailable for '${baseMid}':`,
                err instanceof Error ? err.message : err
            );
            openRouterSmartRoutingCache.set(baseMid, {
                fetchedAt: Date.now() - OPENROUTER_SMART_ROUTING_TTL_MS + 60000,
                profile: null
            });
            return null;
        } finally {
            openRouterEndpointFetchInflight.delete(baseMid);
        }
    })();

    openRouterEndpointFetchInflight.set(baseMid, fetchPromise);
    return fetchPromise;
}

export function clearOpenRouterRoutingState(): void {
    openRouterSmartRoutingCache.clear();
    openRouterEndpointFetchInflight.clear();
    openRouterStickyProviderMap.clear();
    try {
        if (typeof sessionStorage !== 'undefined') {
            for (let i = sessionStorage.length - 1; i >= 0; i--) {
                const k = sessionStorage.key(i);
                if (k && k.startsWith('ellipsisprose_or_smart_route_v1:')) {
                    sessionStorage.removeItem(k);
                }
            }
        }
    } catch {
        // Ignore sessionStorage access errors
    }
}

/** Clears the sticky upstream provider pin for a single session so retries can route elsewhere. */
export function invalidateOpenRouterStickyProvider(sessionId = ''): void {
    const normalized = String(sessionId || '').trim().slice(0, 256);
    if (normalized) {
        openRouterStickyProviderMap.delete(normalized);
    }
}

/**
 * Resolves the sticky provider pin for a session, dropping it when expired or when the
 * pinned slug fell out of the eligible set.
 */
export function resolveStickyProvider(
    sessionId: string,
    smartRouting: OpenRouterSmartRoutingProfile | null
): StickyProviderPin | null {
    const pinned = sessionId ? (openRouterStickyProviderMap.get(sessionId) ?? null) : null;
    if (pinned) {
        const pinExpired = Date.now() - pinned.updatedAt >= OPENROUTER_STICKY_PIN_TTL_MS;
        const pinExcluded = Boolean(
            smartRouting?.eligibleSlugs &&
                smartRouting.eligibleSlugs.size > 0 &&
                !smartRouting.eligibleSlugs.has(pinned.slug)
        );
        if (pinExpired || pinExcluded) {
            openRouterStickyProviderMap.delete(sessionId);
            return null;
        }
    }
    return pinned;
}

/** Records (or refreshes) the sticky pin after a response reports which provider served it. */
export function recordRoutedProviderPin(
    sessionId: string,
    routedProvider: string | null,
    smartRouting: OpenRouterSmartRoutingProfile | null,
    pinned: StickyProviderPin | null
): void {
    if (!sessionId || !routedProvider || !smartRouting?.providerNameToSlug) return;
    const resolvedSlug =
        smartRouting.providerNameToSlug[String(routedProvider).trim().toLowerCase()];
    if (
        !resolvedSlug ||
        (smartRouting.eligibleSlugs?.size && !smartRouting.eligibleSlugs.has(resolvedSlug))
    ) {
        return;
    }
    const now = Date.now();
    if (!pinned) {
        openRouterStickyProviderMap.set(sessionId, {
            slug: resolvedSlug,
            providerName: routedProvider,
            misses: 0,
            updatedAt: now
        });
    } else if (pinned.slug === resolvedSlug) {
        pinned.misses = 0;
        pinned.updatedAt = now;
    } else {
        pinned.misses = (pinned.misses || 0) + 1;
        pinned.updatedAt = now;
        if (pinned.misses >= 2) {
            openRouterStickyProviderMap.set(sessionId, {
                slug: resolvedSlug,
                providerName: routedProvider,
                misses: 0,
                updatedAt: now
            });
        }
    }
}

/** Drops cached routing constraints and the sticky pin so a retry can route without them. */
export function evictOpenRouterRoutingConstraints(modelId: string, sessionId: string): void {
    const cacheKey = String(modelId || '').trim().toLowerCase().split(':')[0];
    openRouterSmartRoutingCache.delete(cacheKey);
    try {
        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.removeItem(`ellipsisprose_or_smart_route_v1:${cacheKey}`);
        }
    } catch {
        // Ignore sessionStorage removal failure
    }
    if (sessionId) openRouterStickyProviderMap.delete(sessionId);
}
