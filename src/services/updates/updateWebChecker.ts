/**
 * @module services/updates/updateWebChecker
 * Update detection for Web (GitHub Pages / PWA) and Single-File environments:
 * version manifest fetch, GitHub release lookup, changelog fallback, and the
 * service-worker waiting-worker probe.
 */

import {
    APP_BUILD_ID,
    APP_VERSION,
    CLOUD_API_URLS,
    GITHUB_RELEASES_URL,
    GITHUB_REPO,
    PORTABLE_DOWNLOAD_URL,
    TIMEOUTS_MS
} from '@/config';
import { isNewerSemver, compareSemver } from './semver';
import type {
    CheckWebUpdateOptions,
    GitHubReleaseSummary,
    RemoteVersionManifest,
    UpdateEnvironment,
    WebUpdateCheckResult
} from './updateTypes';
/** Detects whether the app is running inside Electron Desktop, the portable single-file HTML, or a web host. */
export function detectUpdateEnvironment(): UpdateEnvironment {
    if (typeof window !== 'undefined' && window.ellipsisDesktopUpdater?.isDesktop) {
        return 'desktop';
    }
    if (
        import.meta.env?.VITE_SINGLEFILE ||
        (typeof window !== 'undefined' && window.location?.protocol === 'file:')
    ) {
        return 'singlefile';
    }
    return 'web';
}

function normalizeVersion(raw: string | null | undefined): string {
    return String(raw || '').trim().replace(/^v/i, '');
}

async function fetchWithAbort(
    url: string,
    init: RequestInit,
    timeoutMs: number,
    fetchImpl: typeof fetch
): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetchImpl(url, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Fetches `./version.json` with cache disabled. Returns `null` silently on 404, non-JSON,
 * dev-server fallback, or network failure.
 */
export async function fetchRemoteVersionManifest(
    fetchImpl: typeof fetch = fetch
): Promise<RemoteVersionManifest | null> {
    try {
        const res = await fetchWithAbort(
            `./version.json?_=${Date.now()}`,
            { cache: 'no-store' },
            TIMEOUTS_MS.updateManifest,
            fetchImpl
        );
        if (!res || !res.ok) return null;
        const contentType = res.headers?.get?.('content-type') || '';
        if (contentType && !contentType.toLowerCase().includes('json')) return null;
        const data = (await res.json()) as Partial<RemoteVersionManifest> | null;
        if (!data || typeof data.version !== 'string' || !data.version.trim()) return null;
        return {
            version: normalizeVersion(data.version),
            buildId: typeof data.buildId === 'string' ? data.buildId.trim() : undefined,
            builtAt: typeof data.builtAt === 'string' ? data.builtAt : undefined
        };
    } catch {
        return null;
    }
}

/**
 * Queries the public GitHub Releases API for the latest published release.
 * Returns `null` silently when offline, rate-limited, or when no release exists.
 */
export async function fetchLatestGitHubRelease(
    repo: string = GITHUB_REPO,
    fetchImpl: typeof fetch = fetch
): Promise<GitHubReleaseSummary | null> {
    try {
        const res = await fetchWithAbort(
            `${CLOUD_API_URLS.githubApiRepos}/${repo}/releases/latest`,
            {
                headers: { Accept: 'application/vnd.github+json' },
                cache: 'no-store'
            },
            TIMEOUTS_MS.updateGithub,
            fetchImpl
        );
        if (!res || !res.ok) return null;
        const data = (await res.json()) as {
            tag_name?: string;
            name?: string;
            body?: string;
            html_url?: string;
            published_at?: string;
        } | null;
        if (!data || typeof data.tag_name !== 'string') return null;
        const version = normalizeVersion(data.tag_name);
        if (!version) return null;
        return {
            tagName: data.tag_name,
            version,
            name: String(data.name || `EllipsisProse ${data.tag_name}`).trim(),
            body: typeof data.body === 'string' ? data.body : '',
            htmlUrl: typeof data.html_url === 'string' ? data.html_url : GITHUB_RELEASES_URL,
            publishedAt: typeof data.published_at === 'string' ? data.published_at : null
        };
    } catch {
        return null;
    }
}

function isHexSha(val: string | undefined): val is string {
    return Boolean(val && /^[0-9a-f]{7,40}$/i.test(val.trim()));
}

function areSameBuildId(a: string | undefined, b: string | undefined): boolean {
    const na = String(a || '').trim().toLowerCase();
    const nb = String(b || '').trim().toLowerCase();
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (isHexSha(na) && isHexSha(nb)) {
        return na.startsWith(nb) || nb.startsWith(na);
    }
    return false;
}

/**
 * Fallback changelog builder using GitHub compare or recent commits on `main` when a deployed
 * build differs without a matching release note body.
 */
export async function fetchRecentCommitsChangelog(
    repo: string = GITHUB_REPO,
    currentCommit?: string,
    remoteCommit?: string,
    fetchImpl: typeof fetch = fetch
): Promise<string> {
    try {
        if (
            isHexSha(currentCommit) &&
            isHexSha(remoteCommit) &&
            !areSameBuildId(currentCommit, remoteCommit)
        ) {
            const cmpRes = await fetchWithAbort(
                `${CLOUD_API_URLS.githubApiRepos}/${repo}/compare/${encodeURIComponent(currentCommit)}...${encodeURIComponent(remoteCommit)}`,
                { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' },
                TIMEOUTS_MS.updateGithub,
                fetchImpl
            );
            if (cmpRes && cmpRes.ok) {
                const cmpData = (await cmpRes.json()) as {
                    commits?: Array<{ sha?: string; commit?: { message?: string } }>;
                };
                const commits = Array.isArray(cmpData?.commits) ? cmpData.commits : [];
                if (commits.length > 0) {
                    const lines = commits
                        .slice(-15)
                        .reverse()
                        .map((c) => {
                            const headline = String(c.commit?.message || '')
                                .split('\n')[0]
                                .trim();
                            const shortSha = String(c.sha || '').slice(0, 7);
                            return headline
                                ? `* ${headline}${shortSha ? ` (\`${shortSha}\`)` : ''}`
                                : null;
                        })
                        .filter(Boolean);
                    if (lines.length > 0) {
                        return `## Recent Changes\n${lines.join('\n')}`;
                    }
                }
            }
        }

        const commitsRes = await fetchWithAbort(
            `${CLOUD_API_URLS.githubApiRepos}/${repo}/commits?sha=main&per_page=8`,
            { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' },
            TIMEOUTS_MS.updateGithub,
            fetchImpl
        );
        if (!commitsRes || !commitsRes.ok) return '';
        const list = (await commitsRes.json()) as Array<{
            sha?: string;
            commit?: { message?: string };
        }>;
        if (!Array.isArray(list) || list.length === 0) return '';
        const lines = list
            .map((c) => {
                const headline = String(c.commit?.message || '')
                    .split('\n')[0]
                    .trim();
                const shortSha = String(c.sha || '').slice(0, 7);
                return headline ? `* ${headline}${shortSha ? ` (\`${shortSha}\`)` : ''}` : null;
            })
            .filter(Boolean);
        return lines.length > 0 ? `## Recent Changes\n${lines.join('\n')}` : '';
    } catch {
        return '';
    }
}

async function checkServiceWorkerForUpdate(): Promise<{
    hasWaitingWorker: boolean;
    waitingWorker: ServiceWorker | null;
}> {
    if (
        typeof navigator === 'undefined' ||
        !('serviceWorker' in navigator) ||
        typeof navigator.serviceWorker.getRegistration !== 'function'
    ) {
        return { hasWaitingWorker: false, waitingWorker: null };
    }
    try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg) {
            return { hasWaitingWorker: false, waitingWorker: null };
        }
        try {
            await reg.update();
        } catch {
            // Non-fatal (e.g. offline or dev server)
        }
        const waitingWorker = reg.waiting || null;
        const hasWaitingWorker = Boolean(navigator.serviceWorker.controller && waitingWorker);
        return {
            hasWaitingWorker,
            waitingWorker: hasWaitingWorker ? waitingWorker : null
        };
    } catch {
        return { hasWaitingWorker: false, waitingWorker: null };
    }
}

/**
 * Checks whether a newer version/build of the Web or Single-File app is live, and resolves its
 * GitHub changelog when available.
 */
export async function checkForWebUpdate(
    opts: CheckWebUpdateOptions = {}
): Promise<WebUpdateCheckResult> {
    const manual = Boolean(opts.manual);
    const currentVersion = normalizeVersion(opts.currentVersion ?? APP_VERSION);
    const currentBuildId = String(opts.currentBuildId ?? APP_BUILD_ID ?? '').trim();
    const repo = opts.repo || GITHUB_REPO;
    const fetchImpl = opts.fetchImpl || fetch;
    const environment = opts.environment || detectUpdateEnvironment();

    if (typeof navigator !== 'undefined' && navigator.onLine === false && !manual) {
        return { status: 'offline', update: null };
    }

    if (environment === 'singlefile') {
        const release = await fetchLatestGitHubRelease(repo, fetchImpl);
        if (!release) {
            return manual
                ? {
                      status: 'error',
                      update: null,
                      error: 'Could not reach GitHub to check for updates.'
                  }
                : { status: 'up-to-date', update: null };
        }
        if (isNewerSemver(release.version, currentVersion)) {
            let changelog = release.body;
            if (!changelog) {
                changelog = await fetchRecentCommitsChangelog(repo, currentBuildId, undefined, fetchImpl);
            }
            return {
                status: 'available',
                update: {
                    environment: 'singlefile',
                    currentVersion,
                    latestVersion: release.version,
                    currentBuildId,
                    releaseName: release.name,
                    changelog,
                    releaseUrl: release.htmlUrl,
                    publishedAt: release.publishedAt,
                    updateKey: `${release.version}:singlefile`,
                    downloadUrl: PORTABLE_DOWNLOAD_URL
                }
            };
        }
        return { status: 'up-to-date', update: null };
    }

    // Web (GitHub Pages / local server / PWA)
    const [swState, remoteManifest] = await Promise.all([
        checkServiceWorkerForUpdate(),
        fetchRemoteVersionManifest(fetchImpl)
    ]);

    const versionComparison = remoteManifest
        ? compareSemver(remoteManifest.version, currentVersion)
        : null;
    const versionNewer = Boolean(
        remoteManifest && versionComparison !== null && versionComparison > 0
    );
    const buildChanged = Boolean(
        remoteManifest &&
            remoteManifest.buildId &&
            currentBuildId &&
            !areSameBuildId(remoteManifest.buildId, currentBuildId) &&
            versionComparison !== null &&
            versionComparison >= 0
    );
    // ./version.json is fetched with cache:'no-store' and excluded from SW precaching, so when
    // available it is the authoritative source of truth. Only fall back to a waiting SW when
    // ./version.json could not be fetched.
    const swUpdateFallback = !remoteManifest && swState.hasWaitingWorker;
    const actionable = versionNewer || buildChanged || swUpdateFallback;

    if (!actionable) {
        if (remoteManifest && swState.waitingWorker) {
            try {
                swState.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            } catch {
                // Ignore postMessage errors
            }
        }
        if (manual && !remoteManifest && typeof navigator !== 'undefined' && navigator.onLine === false) {
            return {
                status: 'offline',
                update: null,
                error: 'You appear to be offline. Connect to the internet to check for updates.'
            };
        }
        return { status: 'up-to-date', update: null };
    }

    const latestVersion = remoteManifest?.version || currentVersion;
    const latestBuildId = remoteManifest?.buildId || (swUpdateFallback ? 'sw-pending' : '');
    if (
        compareSemver(latestVersion, currentVersion) <= 0 &&
        latestBuildId &&
        currentBuildId &&
        areSameBuildId(latestBuildId, currentBuildId)
    ) {
        return { status: 'up-to-date', update: null };
    }
    const isSameVersionHotfix = !versionNewer && (buildChanged || swUpdateFallback);

    const release = await fetchLatestGitHubRelease(repo, fetchImpl);
    let changelog = '';
    let releaseName =
        versionNewer && remoteManifest
            ? `EllipsisProse v${remoteManifest.version}`
            : 'EllipsisProse Web Update';
    let releaseUrl = GITHUB_RELEASES_URL;
    let publishedAt: string | null = remoteManifest?.builtAt || null;

    if (release) {
        const releaseMatchesOrNewer = compareSemver(release.version, latestVersion) >= 0;
        if (!isSameVersionHotfix && releaseMatchesOrNewer) {
            releaseName = release.name;
            releaseUrl = release.htmlUrl;
            publishedAt = release.publishedAt || publishedAt;
            changelog = release.body;
        } else if (release.version === latestVersion && release.body) {
            releaseName = release.name;
            releaseUrl = release.htmlUrl;
            publishedAt = release.publishedAt || publishedAt;
            changelog = release.body;
        }
    }

    if (isSameVersionHotfix || !changelog) {
        const commitsNotes = await fetchRecentCommitsChangelog(
            repo,
            currentBuildId,
            remoteManifest?.buildId,
            fetchImpl
        );
        if (commitsNotes) {
            changelog = changelog ? `${commitsNotes}\n\n---\n\n${changelog}` : commitsNotes;
        }
    }

    const updateKey = `${latestVersion}:${latestBuildId}`;
    return {
        status: 'available',
        update: {
            environment: 'web',
            currentVersion,
            latestVersion,
            currentBuildId,
            latestBuildId,
            releaseName,
            changelog,
            releaseUrl,
            publishedAt,
            updateKey,
            isSameVersionHotfix
        }
    };
}
