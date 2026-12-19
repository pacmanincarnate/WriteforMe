/**
 * @module services/updates/updateTypes
 * Shared types for update detection, GitHub release summaries, and the Electron
 * Desktop updater bridge surface.
 */
export type UpdateEnvironment = 'desktop' | 'web' | 'singlefile';
export type DesktopInstallMode = 'nsis' | 'portable' | 'dev';

export interface UpdateDownloadProgress {
    phase: 'downloading' | 'verifying' | 'installing';
    file?: string;
    received: number;
    total: number | null;
    percent: number | null;
}

export interface UpdateInfo {
    environment: UpdateEnvironment;
    currentVersion: string;
    latestVersion: string;
    currentBuildId?: string;
    latestBuildId?: string;
    releaseName: string;
    changelog: string;
    releaseUrl: string;
    publishedAt: string | null;
    updateKey: string;
    installMode?: DesktopInstallMode;
    assetName?: string | null;
    assetSize?: number | null;
    downloadUrl?: string | null;
    isSameVersionHotfix?: boolean;
}

export type DesktopUpdaterStatus =
    | 'idle'
    | 'checking'
    | 'up-to-date'
    | 'available'
    | 'downloading'
    | 'verifying'
    | 'installing'
    | 'downloaded-manual'
    | 'error';

export interface DesktopUpdaterState {
    status: DesktopUpdaterStatus;
    manual: boolean;
    currentVersion: string;
    latestVersion: string | null;
    releaseName: string | null;
    changelog: string;
    releaseUrl: string | null;
    publishedAt: string | null;
    installMode: DesktopInstallMode;
    asset: {
        name: string;
        size: number | null;
        downloadUrl: string;
        sha256: string | null;
    } | null;
    progress: UpdateDownloadProgress | null;
    error: string | null;
    filePath: string | null;
    skippedVersion: string;
    isSkipped: boolean;
    checkedAt: string | null;
}

export interface DesktopUpdaterBridge {
    isDesktop: true;
    getState: () => Promise<{ ok: boolean; value?: DesktopUpdaterState; error?: string }>;
    checkForUpdates: (opts?: {
        manual?: boolean;
    }) => Promise<{ ok: boolean; value?: DesktopUpdaterState; error?: string }>;
    downloadAndInstall: () => Promise<{ ok: boolean; value?: unknown; error?: string }>;
    cancelDownload: () => Promise<{ ok: boolean; value?: unknown; error?: string }>;
    skipVersion: (version: string) => Promise<{ ok: boolean; value?: unknown; error?: string }>;
    openReleaseNotes: (url?: string) => Promise<{ ok: boolean; value?: unknown; error?: string }>;
    onStateChange: (cb: (state: DesktopUpdaterState) => void) => () => void;
}

export interface RemoteVersionManifest {
    version: string;
    buildId?: string;
    builtAt?: string;
}

export interface GitHubReleaseSummary {
    tagName: string;
    version: string;
    name: string;
    body: string;
    htmlUrl: string;
    publishedAt: string | null;
}

export interface WebUpdateCheckResult {
    status: 'available' | 'up-to-date' | 'offline' | 'error';
    update: UpdateInfo | null;
    error?: string;
}

export interface CheckWebUpdateOptions {
    manual?: boolean;
    currentVersion?: string;
    currentBuildId?: string;
    repo?: string;
    fetchImpl?: typeof fetch;
    environment?: UpdateEnvironment;
}
